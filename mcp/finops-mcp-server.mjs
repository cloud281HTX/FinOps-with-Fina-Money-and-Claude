#!/usr/bin/env node
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { finaTools, allowWrites } from './fina-tools.mjs';

const execFileAsync = promisify(execFile);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

// Load FINA_* and other settings from the project .env (no dotenv dependency needed).
// Values already set in the environment (e.g. claude mcp add -e KEY=...) win.
(function loadDotEnv() {
  const file = path.join(ROOT_DIR, '.env');
  if (!fs.existsSync(file)) return;
  for (const raw of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = raw.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m || process.env[m[1]] !== undefined) continue;
    process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
})();

const SAFE_COMMANDS = {
  typecheck: ['npm', ['run', 'lint']],
  build: ['npm', ['run', 'build']],
  lint_rules: ['npx', ['eslint', 'firestore.rules']],
};

const TOOLS = [
  {
    name: 'get_project_overview',
    description:
      'Inspect FinOps Portal package.json, metadata.json, source file tree, and Stitch design references.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: 'inspect_firestore_schema',
    description:
      'Read firebase-blueprint.json and firestore.rules to understand data models, PII isolation, and security constraints.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: 'validate_csv_mapping',
    description:
      'Detect QuickBooks vs Xero CSV headers and verify auto-mapping against FinOps invoices, contractors, or approval requests.',
    inputSchema: {
      type: 'object',
      properties: {
        headers: {
          type: 'array',
          items: { type: 'string' },
          description: 'CSV header names from QuickBooks or Xero export',
        },
        target: {
          type: 'string',
          enum: ['invoices', 'contractors', 'requests'],
          description: 'Target FinOps entity',
        },
      },
      required: ['headers', 'target'],
      additionalProperties: false,
    },
  },
  {
    name: 'read_project_file',
    description:
      'Safely read a non-secret source file inside the FinOps Portal workspace by relative path.',
    inputSchema: {
      type: 'object',
      properties: {
        relativePath: {
          type: 'string',
          description: 'Relative path from workspace root (e.g. src/types/finops.ts)',
        },
      },
      required: ['relativePath'],
      additionalProperties: false,
    },
  },
  {
    name: 'run_project_check',
    description:
      'Run an allowlisted verification command (typecheck, build, or lint_rules) for debugging.',
    inputSchema: {
      type: 'object',
      properties: {
        check: {
          type: 'string',
          enum: ['typecheck', 'build', 'lint_rules'],
          description: 'Verification command to run',
        },
      },
      required: ['check'],
      additionalProperties: false,
    },
  },
];

for (const [name, t] of Object.entries(finaTools)) {
  TOOLS.push({ name: `fina_${name}`, description: t.description, inputSchema: t.inputSchema });
}

const RESOURCES = [
  {
    uri: 'finops://blueprint',
    name: 'Firestore Blueprint',
    mimeType: 'application/json',
    file: 'firebase-blueprint.json',
  },
  {
    uri: 'finops://rules',
    name: 'Firestore Security Rules',
    mimeType: 'text/plain',
    file: 'firestore.rules',
  },
  {
    uri: 'finops://types',
    name: 'FinOps TypeScript Types',
    mimeType: 'text/plain',
    file: 'src/types/finops.ts',
  },
  {
    uri: 'finops://claude-guide',
    name: 'Claude Code Handoff Guide',
    mimeType: 'text/markdown',
    file: 'CLAUDE.md',
  },
];

function listFilesRecursive(dir, base = '') {
  if (!fs.existsSync(dir)) return [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const results = [];
  for (const entry of entries) {
    if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === '.git') continue;
    const rel = base ? `${base}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      results.push(...listFilesRecursive(path.join(dir, entry.name), rel));
    } else {
      results.push(rel);
    }
  }
  return results;
}

function safeReadWorkspaceFile(relativePath) {
  const cleaned = String(relativePath || '').replace(/^\/+/, '');
  if (!cleaned || cleaned.includes('..') || cleaned.startsWith('.env')) {
    throw new Error('Access denied: invalid or restricted file path.');
  }
  const abs = path.resolve(ROOT_DIR, cleaned);
  if (!abs.startsWith(ROOT_DIR + path.sep) && abs !== ROOT_DIR) {
    throw new Error('Access denied: path outside project root.');
  }
  if (!fs.existsSync(abs)) {
    throw new Error(`File not found: ${cleaned}`);
  }
  return fs.readFileSync(abs, 'utf8');
}

function computeCsvMapping(headers, target) {
  const norm = headers.map((h) => String(h).toLowerCase().trim());
  const xeroSignals = ['invoicenumber', 'contactname', 'emailaddress', 'amountdue', 'taxnumber'];
  const qbSignals = ['invoiceno', 'customer', 'vendor', '1099 tracking', 'open balance'];
  const xeroScore = xeroSignals.filter((s) => norm.includes(s)).length;
  const qbScore = qbSignals.filter((s) => norm.includes(s)).length;
  const detectedSource = xeroScore > qbScore ? 'xero' : 'quickbooks';

  const requiredMap = {
    invoices: {
      id: ['invoiceno', 'invoicenumber', 'invoice_id', 'num'],
      clientName: ['customer', 'contactname', 'client', 'clientname'],
      amount: ['total', 'amount', 'balance', 'amountdue'],
    },
    contractors: {
      name: ['vendor', 'contactname', 'name', 'supplier'],
      email: ['email', 'emailaddress', 'vendor email'],
    },
    requests: {
      id: ['projectref', 'trackingcode', 'id', 'project'],
      clientName: ['customer', 'contactname', 'clientname'],
      description: ['service item', 'description', 'item', 'memo'],
      clientAmount: ['amount', 'lineamount', 'clientamount', 'total'],
    },
  };

  const targetReq = requiredMap[target] || requiredMap.invoices;
  const matched = {};
  const missingRequired = [];

  for (const [field, aliases] of Object.entries(targetReq)) {
    const found = headers.find((h) =>
      aliases.includes(String(h).toLowerCase().trim())
    );
    if (found) {
      matched[field] = found;
    } else {
      missingRequired.push(field);
    }
  }

  return { detectedSource, target, matched, missingRequired };
}

async function handleToolCall(name, args = {}) {
  if (name && name.startsWith('fina_') && finaTools[name.slice(5)]) {
    const t = finaTools[name.slice(5)];
    if (t.write && !allowWrites()) {
      return { isError: true, content: [{ type: 'text', text: 'Fina write tools are off. Set FINA_ALLOW_WRITES=1 in .env to enable them.' }] };
    }
    try {
      const out = await t.run(args || {});
      return { content: [{ type: 'text', text: typeof out === 'string' ? out : JSON.stringify(out, null, 2) }] };
    } catch (err) {
      return { isError: true, content: [{ type: 'text', text: err instanceof Error ? err.message : String(err) }] };
    }
  }

  if (name === 'get_project_overview') {
    const pkg = safeReadWorkspaceFile('package.json');
    const meta = safeReadWorkspaceFile('metadata.json');
    const srcFiles = listFilesRecursive(path.join(ROOT_DIR, 'src'), 'src');
    const designFiles = listFilesRecursive(path.join(ROOT_DIR, 'design'), 'design');
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              package: JSON.parse(pkg),
              metadata: JSON.parse(meta),
              srcFiles,
              designFiles,
            },
            null,
            2
          ),
        },
      ],
    };
  }

  if (name === 'inspect_firestore_schema') {
    const blueprint = safeReadWorkspaceFile('firebase-blueprint.json');
    const rules = safeReadWorkspaceFile('firestore.rules');
    return {
      content: [
        {
          type: 'text',
          text: `=== firebase-blueprint.json ===\n${blueprint}\n\n=== firestore.rules ===\n${rules}`,
        },
      ],
    };
  }

  if (name === 'validate_csv_mapping') {
    const result = computeCsvMapping(args.headers || [], args.target || 'invoices');
    return {
      content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
    };
  }

  if (name === 'read_project_file') {
    const content = safeReadWorkspaceFile(args.relativePath);
    return {
      content: [{ type: 'text', text: content }],
    };
  }

  if (name === 'run_project_check') {
    const spec = SAFE_COMMANDS[args.check];
    if (!spec) {
      throw new Error(`Unsupported check: ${args.check}`);
    }
    const [cmd, cmdArgs] = spec;
    const { stdout, stderr } = await execFileAsync(cmd, cmdArgs, {
      cwd: ROOT_DIR,
      timeout: 60000,
    });
    return {
      content: [
        {
          type: 'text',
          text: `Check '${args.check}' succeeded.\n${stdout}${stderr ? `\n${stderr}` : ''}`,
        },
      ],
    };
  }

  throw new Error(`Unknown tool: ${name}`);
}

function sendResponse(id, result) {
  process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id, result })}\n`);
}

function sendError(id, code, message) {
  process.stdout.write(
    `${JSON.stringify({ jsonrpc: '2.0', id, error: { code, message } })}\n`
  );
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });

rl.on('line', async (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;

  let req;
  try {
    req = JSON.parse(trimmed);
  } catch {
    return;
  }

  const { id, method, params } = req;

  if (method === 'notifications/initialized') {
    return;
  }

  try {
    if (method === 'initialize') {
      sendResponse(id, {
        protocolVersion: '2024-11-05',
        capabilities: {
          tools: {},
          resources: {},
        },
        serverInfo: {
          name: 'finops-portal-mcp',
          version: '1.1.0',
        },
      });
    } else if (method === 'ping') {
      sendResponse(id, {});
    } else if (method === 'tools/list') {
      sendResponse(id, { tools: TOOLS });
    } else if (method === 'tools/call') {
      const result = await handleToolCall(params?.name, params?.arguments);
      sendResponse(id, result);
    } else if (method === 'resources/list') {
      sendResponse(id, {
        resources: RESOURCES.map(({ uri, name, mimeType }) => ({ uri, name, mimeType })),
      });
    } else if (method === 'resources/read') {
      const resDef = RESOURCES.find((r) => r.uri === params?.uri);
      if (!resDef) {
        sendError(id, -32602, `Resource not found: ${params?.uri}`);
        return;
      }
      const text = safeReadWorkspaceFile(resDef.file);
      sendResponse(id, {
        contents: [{ uri: resDef.uri, mimeType: resDef.mimeType, text }],
      });
    } else {
      if (id !== undefined) {
        sendError(id, -32601, `Method not found: ${method}`);
      }
    }
  } catch (err) {
    if (id !== undefined) {
      sendError(id, -32000, err instanceof Error ? err.message : String(err));
    }
  }
});
