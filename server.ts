import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, type Content, type Part } from '@google/genai';
import {
  computeTargetReminderStage,
  generateInvoicePdfBuffer,
  sendResendEmail,
  syncCustomerAndInvoiceToFina,
  verifyBearerIdToken,
} from './server/finopsServices.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);

const ALLOWED_CHAT_MODELS = new Set([
  'gemini-4-carbon',
  'gemini-4-neon',
  'gemini-4-hydrogen',
  'gemini-3.5-flash-lite',
]);

type RolePreset =
  | 'margin-auditor'
  | 'collections-strategist'
  | 'compliance-advisor'
  | 'finops-copilot';

const ROLE_INSTRUCTIONS: Record<RolePreset, string> = {
  'margin-auditor':
    'You are the Senior FinOps Margin & Risk Auditor for ai Book Keeper on Claude (integrating Fina Money GL and Claude Pro categorization). Inspect gross margin percentages, COGS vs. billable rates, invoice approval readiness, and GL account mappings (4100-SVC, 5200-CON, AR-1200, AP-2100). Provide concise, audit-ready financial breakdowns with clear next steps.',
  'collections-strategist':
    'You are the Accounts Receivable & Collections Strategist for ai Book Keeper on Claude. Focus on the Sent-Proof Gate rule (automated reminders are locked until proof of send is verified), overdue invoices (+7d / +15d escalation), and drafting clear, polite, firm client collection follow-up emails.',
  'compliance-advisor':
    'You are the Contractor Tax & Payout Compliance Advisor for ai Book Keeper on Claude. Enforce US 1099 (W-9) and Foreign Contractor (W-8BEN) payout holds, highlight missing TIN/tax verification blockers before Fina Money ACH release, and draft compliance outreach.',
  'finops-copilot':
    'You are the ai Book Keeper on Claude Operations Copilot. Help Delivery Ops and Finance Ops leads navigate Work Completion Requests, Margin Approval Queues, Sent-Proof Invoice Gates, Contractor Tax Directories, Fina Money Sync Audit Logs, Google Workspace, and Gmail Mailroom workflows accurately and concisely.',
};

function escapeHtml(value: string): string {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeHttpUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // ignore invalid URL
  }
  return '';
}

function getGenAIClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i += 1) {
    const va = a[i];
    const vb = b[i];
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (denom === 0) return 0;
  return dot / denom;
}

interface CandidateInput {
  id: string;
  type: 'request' | 'invoice' | 'contractor' | 'audit';
  title: string;
  subtitle: string;
  text: string;
  routeTab: string;
  statusLabel?: string;
}

const embeddingCache = new Map<string, number[]>();

function makeCacheKey(id: string, text: string): string {
  return `${id}::${text}`;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '16mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/api/chat', async (req, res) => {
    try {
      const body = req.body as {
        model?: string;
        rolePreset?: RolePreset;
        messages?: Array<{ role: 'user' | 'model'; text: string }>;
        message?: string;
        finopsContext?: string;
      };

      const requestedModel = body.model || 'gemini-4-hydrogen';
      if (!ALLOWED_CHAT_MODELS.has(requestedModel)) {
        res.status(400).json({ error: `Unsupported model: ${requestedModel}` });
        return;
      }

      const userMessage = (body.message || '').trim();
      if (!userMessage) {
        res.status(400).json({ error: 'Message text is required.' });
        return;
      }

      const roleKey: RolePreset =
        body.rolePreset && body.rolePreset in ROLE_INSTRUCTIONS
          ? body.rolePreset
          : 'finops-copilot';

      const systemParts = [
        ROLE_INSTRUCTIONS[roleKey],
        'Respond in clear, structured markdown suitable for a finance operations dashboard. Reference exact entity IDs (e.g. PRJ-2026-048, INV-2026-0194) when relevant and never fabricate ledger balances not present in context.',
      ];
      if (body.finopsContext && typeof body.finopsContext === 'string') {
        systemParts.push(
          `Current Workspace Snapshot:\n${body.finopsContext.slice(0, 6000)}`
        );
      }

      const history: Content[] = Array.isArray(body.messages)
        ? body.messages
            .filter(
              (m) =>
                m &&
                (m.role === 'user' || m.role === 'model') &&
                typeof m.text === 'string' &&
                m.text.trim().length > 0
            )
            .slice(-24)
            .map((m) => ({
              role: m.role,
              parts: [{ text: m.text.slice(0, 8000) }],
            }))
        : [];

      const ai = getGenAIClient();
      const chat = ai.chats.create({
        model: requestedModel,
        history,
        config: {
          systemInstruction: systemParts.join('\n\n'),
        },
      });

      const response = await chat.sendMessage({ message: userMessage });
      const replyText = response.text || 'No response generated.';

      res.json({
        text: replyText,
        model: requestedModel,
      });
    } catch (error) {
      console.error('Error in /api/chat:', error);
      const message =
        error instanceof Error ? error.message : 'Failed to generate chat response.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/embeddings/match', async (req, res) => {
    try {
      const body = req.body as {
        queryText?: string;
        queryMedia?: { data: string; mimeType: string };
        candidates?: CandidateInput[];
      };

      const queryText = (body.queryText || '').trim();
      const hasMedia = Boolean(
        body.queryMedia &&
          typeof body.queryMedia.data === 'string' &&
          body.queryMedia.data.length > 0 &&
          typeof body.queryMedia.mimeType === 'string'
      );

      if (!queryText && !hasMedia) {
        res
          .status(400)
          .json({ error: 'Provide a search query or attach an image/audio file.' });
        return;
      }

      const candidates = Array.isArray(body.candidates) ? body.candidates.slice(0, 80) : [];
      if (candidates.length === 0) {
        res.json({ matches: [] });
        return;
      }

      const ai = getGenAIClient();

      // 1. Build multimodal query embedding using gemini-embedding-2
      const queryParts: Part[] = [];
      if (queryText) {
        queryParts.push({ text: queryText.slice(0, 4000) });
      }
      if (hasMedia && body.queryMedia) {
        queryParts.push({
          inlineData: {
            data: body.queryMedia.data,
            mimeType: body.queryMedia.mimeType,
          },
        });
      }

      const queryEmbedRes = await ai.models.embedContent({
        model: 'gemini-embedding-2',
        contents: [{ role: 'user', parts: queryParts }],
      });
      const queryVector = queryEmbedRes.embeddings?.[0]?.values;
      if (!queryVector || queryVector.length === 0) {
        throw new Error('Failed to generate query embedding vector.');
      }

      // 2. Embed any uncached candidates
      const missing: Array<{ index: number; key: string; text: string }> = [];
      const vectors: Array<number[] | null> = candidates.map((cand, index) => {
        const key = makeCacheKey(cand.id, cand.text);
        const cached = embeddingCache.get(key);
        if (cached) return cached;
        missing.push({ index, key, text: cand.text.slice(0, 4000) });
        return null;
      });

      const BATCH_SIZE = 16;
      for (let start = 0; start < missing.length; start += BATCH_SIZE) {
        const slice = missing.slice(start, start + BATCH_SIZE);
        const batchRes = await ai.models.embedContent({
          model: 'gemini-embedding-2',
          contents: slice.map((item) => ({
            role: 'user',
            parts: [{ text: item.text }],
          })),
        });
        const returned = batchRes.embeddings || [];
        slice.forEach((item, idx) => {
          const vec = returned[idx]?.values;
          if (vec && vec.length > 0) {
            if (embeddingCache.size > 500) {
              embeddingCache.clear();
            }
            embeddingCache.set(item.key, vec);
            vectors[item.index] = vec;
          }
        });
      }

      // 3. Rank by cosine similarity server-side
      const scored = candidates
        .map((cand, index) => {
          const vec = vectors[index];
          const score = vec ? cosineSimilarity(queryVector, vec) : 0;
          return {
            ...cand,
            score,
          };
        })
        .sort((a, b) => b.score - a.score);

      res.json({
        model: 'gemini-embedding-2',
        matches: scored,
      });
    } catch (error) {
      console.error('Error in /api/embeddings/match:', error);
      const message =
        error instanceof Error ? error.message : 'Failed to compute semantic embeddings.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/invoices/pdf', async (req, res) => {
    try {
      const body = req.body as {
        invoiceId?: string;
        projectId?: string;
        clientName?: string;
        billingEmail?: string;
        issueDate?: string;
        dueDate?: string;
        amount?: number;
        lines?: Array<{ description: string; clientAmount: number }>;
      };

      const invoiceId = String(body.invoiceId || 'INV-2026-0001').slice(0, 64);
      const { buffer } = await generateInvoicePdfBuffer({
        invoiceId,
        projectId: String(body.projectId || 'PRJ-2026-001').slice(0, 64),
        clientName: String(body.clientName || 'Client').slice(0, 140),
        billingEmail: String(body.billingEmail || 'ap@example.com').slice(0, 254),
        issueDate: String(body.issueDate || 'Dec 10, 2026').slice(0, 40),
        dueDate: String(body.dueDate || 'Dec 25, 2026').slice(0, 40),
        amount: Math.max(0, Number(body.amount) || 0),
        lines: Array.isArray(body.lines) ? body.lines : [],
      });

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${invoiceId.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf"`);
      res.send(buffer);
    } catch (error) {
      console.error('Error generating invoice PDF:', error);
      res.status(500).json({ error: 'Failed to generate invoice PDF.' });
    }
  });

  app.post('/api/invoices/approve-sync', async (req, res) => {
    try {
      const decoded = await verifyBearerIdToken(req.headers.authorization);
      if (!decoded) {
        res.status(401).json({ error: 'Authentication required for server-side approval sync.' });
        return;
      }

      const body = req.body as {
        invoiceId?: string;
        projectId?: string;
        clientName?: string;
        billingEmail?: string;
        requesterEmail?: string;
        issueDate?: string;
        dueDate?: string;
        amount?: number;
        alreadySynced?: boolean;
        lines?: Array<{ description: string; clientAmount: number }>;
      };

      const invoiceId = String(body.invoiceId || '').trim();
      const clientName = String(body.clientName || '').trim();
      const billingEmail = String(body.billingEmail || '').trim();
      if (!invoiceId || !clientName || !billingEmail) {
        res.status(400).json({ error: 'invoiceId, clientName, and billingEmail are required.' });
        return;
      }

      const issueDate = String(body.issueDate || 'Dec 10, 2026');
      const dueDate = String(body.dueDate || 'Dec 25, 2026');
      const amount = Math.max(0, Number(body.amount) || 0);

      const { buffer, sizeKb } = await generateInvoicePdfBuffer({
        invoiceId,
        projectId: String(body.projectId || ''),
        clientName,
        billingEmail,
        issueDate,
        dueDate,
        amount,
        lines: Array.isArray(body.lines) ? body.lines : [],
      });

      const finaResult = await syncCustomerAndInvoiceToFina({
        invoiceId,
        projectId: String(body.projectId || ''),
        clientName,
        billingEmail,
        issueDate,
        dueDate,
        amount,
        alreadySynced: Boolean(body.alreadySynced),
      });

      const safePortalUrl = safeHttpUrl(process.env.APP_URL || '');
      const targetEmail = (body.requesterEmail || decoded.email || billingEmail).trim();
      const resendResult = await sendResendEmail({
        to: targetEmail,
        subject: `Invoice ${invoiceId} Approved — Ready to Send to ${clientName}`,
        html: `<p>Invoice <strong>${escapeHtml(invoiceId)}</strong> for <strong>${escapeHtml(
          clientName
        )}</strong> ($${amount.toFixed(
          2
        )}) has been approved.</p><p>The PDF invoice is attached. After emailing it to ${escapeHtml(
          billingEmail
        )}, open ai Book Keeper on Claude${
          safePortalUrl
            ? ` (<a href="${escapeHtml(safePortalUrl)}">${escapeHtml(safePortalUrl)}</a>)`
            : ''
        } and upload the sent screenshot to unlock automated payment reminders.</p>`,
        attachments: [
          {
            filename: `${invoiceId}.pdf`,
            contentBase64: buffer.toString('base64'),
          },
        ],
      });

      res.json({
        invoiceId,
        pdfStoragePath: `invoices/${decoded.uid}/${invoiceId}.pdf`,
        pdfSizeKb: sizeKb,
        finaSyncStatus: finaResult.finaSyncStatus,
        finaErrorLog: finaResult.errorLog,
        skippedDuplicateFina: Boolean(finaResult.skippedDuplicate),
        requesterEmailSent: resendResult.sent,
        requesterEmailReason: resendResult.reason,
      });
    } catch (error) {
      console.error('Error in /api/invoices/approve-sync:', error);
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Approval sync failed.',
      });
    }
  });

  const handleCronCollections = async (req: express.Request, res: express.Response) => {
    try {
      const cronSecret = (process.env.CRON_SECRET || '').trim();
      const authHeader = req.headers.authorization || '';
      const matchesCronSecret = Boolean(cronSecret && authHeader === `Bearer ${cronSecret}`);
      const decoded = matchesCronSecret ? null : await verifyBearerIdToken(authHeader);

      if (!matchesCronSecret && !decoded) {
        res.status(401).json({ error: 'Unauthorized: valid CRON_SECRET or Firebase Bearer token required.' });
        return;
      }

      const body = (req.body || {}) as {
        invoices?: Array<{
          id: string;
          clientName: string;
          billingEmail: string;
          dueDate: string;
          amount: number;
          status: string;
          sentVerified?: boolean;
          sentConfirmedAt?: string;
          reminderStage?: string;
        }>;
      };

      const candidateInvoices = Array.isArray(body.invoices) ? body.invoices : [];
      const now = new Date();
      const nowIso = now.toISOString();

      let blockedAwaitingSend = 0;
      let skippedDuplicateStage = 0;
      let sent = 0;
      const updates: Array<{
        invoiceId: string;
        targetStage: string;
        emailDispatched: boolean;
        reason?: string;
      }> = [];

      for (const inv of candidateInvoices) {
        if (inv.status === 'paid') continue;

        const isGateVerified = Boolean(inv.sentVerified && (inv.status === 'verified' || inv.status === 'overdue'));
        if (!isGateVerified) {
          blockedAwaitingSend += 1;
          continue;
        }

        const targetStage = computeTargetReminderStage(inv.dueDate, now);
        if (targetStage === 'none') continue;

        if (inv.reminderStage === targetStage) {
          skippedDuplicateStage += 1;
          continue;
        }

        const mailRes = await sendResendEmail({
          to: inv.billingEmail,
          subject: `Payment Reminder (${targetStage.replace('_', ' ').toUpperCase()}): Invoice ${inv.id}`,
          html: `<p>Hello ${escapeHtml(inv.clientName)},</p><p>This is a friendly automated reminder regarding Invoice <strong>${escapeHtml(
            inv.id
          )}</strong> for <strong>$${Math.max(0, Number(inv.amount) || 0).toFixed(
            2
          )}</strong> due on <strong>${escapeHtml(inv.dueDate)}</strong>.</p>`,
        });

        if (mailRes.sent) sent += 1;
        updates.push({
          invoiceId: inv.id,
          targetStage,
          emailDispatched: mailRes.sent,
          reason: mailRes.reason,
        });
      }

      res.json({
        evaluated: candidateInvoices.length,
        blockedAwaitingSend,
        skippedDuplicateStage,
        dueForReminder: updates.length,
        sent,
        evaluatedAt: nowIso,
        updates,
      });
    } catch (error) {
      console.error('Error in /api/cron/collections:', error);
      res.status(500).json({ error: 'Collection cron execution failed.' });
    }
  };

  app.get('/api/cron/collections', handleCronCollections);
  app.post('/api/cron/collections', handleCronCollections);

  app.post('/api/mcp', async (req, res) => {
    const rpcReq = req.body as {
      jsonrpc?: string;
      id?: string | number | null;
      method?: string;
      params?: {
        name?: string;
        arguments?: Record<string, unknown>;
        uri?: string;
      };
    };

    const id = rpcReq?.id ?? null;
    const method = rpcReq?.method;
    const params = rpcReq?.params || {};

    const mcpTools = [
      {
        name: 'get_project_overview',
        description: 'Return package.json, metadata.json, and source/design file listings.',
        inputSchema: { type: 'object', properties: {} },
      },
      {
        name: 'inspect_firestore_schema',
        description: 'Return firebase-blueprint.json and firestore.rules.',
        inputSchema: { type: 'object', properties: {} },
      },
      {
        name: 'validate_csv_mapping',
        description: 'Validate QuickBooks or Xero CSV headers against FinOps target schemas.',
        inputSchema: {
          type: 'object',
          properties: {
            headers: { type: 'array', items: { type: 'string' } },
            target: { type: 'string', enum: ['invoices', 'contractors', 'requests'] },
          },
          required: ['headers', 'target'],
        },
      },
      {
        name: 'get_server_diagnostics',
        description: 'Report live runtime health, Node version, and configured Gemini/Firebase integrations.',
        inputSchema: { type: 'object', properties: {} },
      },
    ];

    const mcpResources = [
      { uri: 'finops://blueprint', name: 'Firestore Blueprint', mimeType: 'application/json', file: 'firebase-blueprint.json' },
      { uri: 'finops://rules', name: 'Firestore Rules', mimeType: 'text/plain', file: 'firestore.rules' },
      { uri: 'finops://types', name: 'FinOps Types', mimeType: 'text/plain', file: 'src/types/finops.ts' },
      { uri: 'finops://claude-guide', name: 'CLAUDE.md', mimeType: 'text/markdown', file: 'CLAUDE.md' },
    ];

    const readSafe = (rel: string) => {
      const target = path.resolve(__dirname, rel);
      if (!target.startsWith(__dirname + path.sep) || rel.includes('..') || rel.startsWith('.env')) {
        throw new Error('Restricted path');
      }
      return fs.readFileSync(target, 'utf8');
    };

    try {
      if (method === 'initialize') {
        res.json({
          jsonrpc: '2.0',
          id,
          result: {
            protocolVersion: '2024-11-05',
            capabilities: { tools: {}, resources: {} },
            serverInfo: { name: 'finops-portal-http-mcp', version: '1.0.0' },
          },
        });
        return;
      }

      if (method === 'tools/list') {
        res.json({ jsonrpc: '2.0', id, result: { tools: mcpTools } });
        return;
      }

      if (method === 'resources/list') {
        res.json({
          jsonrpc: '2.0',
          id,
          result: {
            resources: mcpResources.map(({ uri, name, mimeType }) => ({ uri, name, mimeType })),
          },
        });
        return;
      }

      if (method === 'resources/read') {
        const found = mcpResources.find((r) => r.uri === params.uri);
        if (!found) {
          res.json({ jsonrpc: '2.0', id, error: { code: -32602, message: 'Resource not found' } });
          return;
        }
        res.json({
          jsonrpc: '2.0',
          id,
          result: {
            contents: [{ uri: found.uri, mimeType: found.mimeType, text: readSafe(found.file) }],
          },
        });
        return;
      }

      if (method === 'tools/call') {
        const toolName = params.name;
        const args = params.arguments || {};

        if (toolName === 'get_project_overview') {
          const pkg = JSON.parse(readSafe('package.json'));
          const meta = JSON.parse(readSafe('metadata.json'));
          const srcDir = path.resolve(__dirname, 'src');
          const listSrc = (dir: string, prefix = 'src'): string[] =>
            fs.existsSync(dir)
              ? fs.readdirSync(dir, { withFileTypes: true }).flatMap((ent) =>
                  ent.isDirectory()
                    ? listSrc(path.join(dir, ent.name), `${prefix}/${ent.name}`)
                    : [`${prefix}/${ent.name}`]
                )
              : [];
          res.json({
            jsonrpc: '2.0',
            id,
            result: {
              content: [
                {
                  type: 'text',
                  text: JSON.stringify({ packageName: pkg.name, scripts: pkg.scripts, metadata: meta, srcFiles: listSrc(srcDir) }, null, 2),
                },
              ],
            },
          });
          return;
        }

        if (toolName === 'inspect_firestore_schema') {
          res.json({
            jsonrpc: '2.0',
            id,
            result: {
              content: [
                {
                  type: 'text',
                  text: `=== firebase-blueprint.json ===\n${readSafe('firebase-blueprint.json')}\n\n=== firestore.rules ===\n${readSafe('firestore.rules')}`,
                },
              ],
            },
          });
          return;
        }

        if (toolName === 'validate_csv_mapping') {
          const headers = Array.isArray(args.headers) ? args.headers.map(String) : [];
          const target = String(args.target || 'invoices');
          const norm = headers.map((h) => h.toLowerCase().trim());
          const xeroSignals = ['invoicenumber', 'contactname', 'emailaddress', 'amountdue', 'taxnumber'];
          const qbSignals = ['invoiceno', 'customer', 'vendor', '1099 tracking', 'open balance'];
          const source =
            xeroSignals.filter((s) => norm.includes(s)).length >
            qbSignals.filter((s) => norm.includes(s)).length
              ? 'xero'
              : 'quickbooks';
          res.json({
            jsonrpc: '2.0',
            id,
            result: {
              content: [
                {
                  type: 'text',
                  text: JSON.stringify({ detectedSource: source, target, receivedHeaders: headers }, null, 2),
                },
              ],
            },
          });
          return;
        }

        if (toolName === 'get_server_diagnostics') {
          res.json({
            jsonrpc: '2.0',
            id,
            result: {
              content: [
                {
                  type: 'text',
                  text: JSON.stringify(
                    {
                      appName: 'ai Book Keeper on Claude',
                      status: 'healthy',
                      nodeVersion: process.version,
                      port: PORT,
                      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
                      firebaseProject: JSON.parse(readSafe('firebase-applet-config.json')).projectId,
                      mcpTransport: 'http-jsonrpc-2.0',
                    },
                    null,
                    2
                  ),
                },
              ],
            },
          });
          return;
        }

        res.json({ jsonrpc: '2.0', id, error: { code: -32601, message: `Unknown tool: ${toolName}` } });
        return;
      }

      res.json({ jsonrpc: '2.0', id, error: { code: -32601, message: `Unsupported method: ${method}` } });
    } catch (err) {
      res.status(500).json({
        jsonrpc: '2.0',
        id,
        error: { code: -32000, message: err instanceof Error ? err.message : 'MCP execution error' },
      });
    }
  });

  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: { server: httpServer } },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`ai Book Keeper on Claude server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
