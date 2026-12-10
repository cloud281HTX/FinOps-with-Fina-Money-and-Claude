import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import firebaseConfig from '../firebase-applet-config.json' with { type: 'json' };

const adminApp =
  getApps().length > 0
    ? getApps()[0]
    : initializeApp({
        projectId: firebaseConfig.projectId,
      });

export const adminAuth = getAuth(adminApp);

export async function verifyBearerIdToken(
  authHeader: string | undefined
): Promise<DecodedIdToken | null> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) return null;
  try {
    return await adminAuth.verifyIdToken(token);
  } catch (err) {
    console.error('Firebase ID token verification failed:', err);
    return null;
  }
}

export interface InvoicePdfInput {
  invoiceId: string;
  projectId: string;
  clientName: string;
  billingEmail: string;
  issueDate: string;
  dueDate: string;
  amount: number;
  lines: Array<{
    description: string;
    clientAmount: number;
  }>;
}

function toPdfSafeText(input: string, maxLen = 140): string {
  return String(input || '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2022/g, '*')
    .replace(/\u2192/g, '->')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export async function generateInvoicePdfBuffer(
  input: InvoicePdfInput
): Promise<{ buffer: Buffer; sizeKb: number }> {
  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([612, 792]);
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const navy = rgb(0.08, 0.14, 0.25);
  const ink = rgb(0.12, 0.14, 0.18);
  const muted = rgb(0.4, 0.45, 0.52);
  const border = rgb(0.84, 0.86, 0.9);

  const safeInvoiceId = toPdfSafeText(input.invoiceId, 64) || 'INV-0001';
  const safeProjectId = toPdfSafeText(input.projectId, 64) || 'PRJ-001';
  const safeClientName = toPdfSafeText(input.clientName, 80) || 'Client';
  const safeBillingEmail = toPdfSafeText(input.billingEmail, 80) || 'ap@example.com';
  const safeIssueDate = toPdfSafeText(input.issueDate, 40) || 'Dec 10, 2026';
  const safeDueDate = toPdfSafeText(input.dueDate, 40) || 'Dec 25, 2026';
  const safeAmount = Math.max(0, Number(input.amount) || 0);

  // Header band
  page.drawRectangle({ x: 0, y: 710, width: 612, height: 82, color: navy });
  page.drawText('AI BOOK KEEPER ON CLAUDE · TAX INVOICE', {
    x: 48,
    y: 750,
    size: 15,
    font: fontBold,
    color: rgb(1, 1, 1),
  });
  page.drawText(`Invoice # ${safeInvoiceId}`, {
    x: 48,
    y: 728,
    size: 11,
    font: fontRegular,
    color: rgb(0.82, 0.88, 0.96),
  });
  page.drawText(`Project: ${safeProjectId}`, {
    x: 410,
    y: 735,
    size: 10,
    font: fontRegular,
    color: rgb(0.82, 0.88, 0.96),
  });

  // Billing metadata
  page.drawText('BILL TO', { x: 48, y: 676, size: 9, font: fontBold, color: muted });
  page.drawText(safeClientName, { x: 48, y: 658, size: 12, font: fontBold, color: ink });
  page.drawText(safeBillingEmail, { x: 48, y: 642, size: 10, font: fontRegular, color: muted });

  page.drawText('ISSUE DATE', { x: 360, y: 676, size: 9, font: fontBold, color: muted });
  page.drawText(safeIssueDate, { x: 360, y: 658, size: 11, font: fontRegular, color: ink });
  page.drawText('DUE DATE', { x: 475, y: 676, size: 9, font: fontBold, color: muted });
  page.drawText(safeDueDate, { x: 475, y: 658, size: 11, font: fontBold, color: ink });

  // Line items table header
  let y = 596;
  page.drawLine({ start: { x: 48, y: y + 14 }, end: { x: 564, y: y + 14 }, thickness: 1, color: border });
  page.drawText('DELIVERABLE DESCRIPTION', { x: 48, y, size: 9, font: fontBold, color: muted });
  page.drawText('AMOUNT (USD)', { x: 470, y, size: 9, font: fontBold, color: muted });
  page.drawLine({ start: { x: 48, y: y - 8 }, end: { x: 564, y: y - 8 }, thickness: 1, color: border });

  y -= 28;
  const items = input.lines.length > 0 ? input.lines : [{ description: 'Professional Services', clientAmount: safeAmount }];
  for (const item of items.slice(0, 18)) {
    const desc = toPdfSafeText(item.description || 'Deliverable', 68) || 'Deliverable';
    const amtText = `$${Math.max(0, Number(item.clientAmount) || 0).toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
    page.drawText(desc, { x: 48, y, size: 10.5, font: fontRegular, color: ink });
    page.drawText(amtText, { x: 470, y, size: 10.5, font: fontBold, color: ink });
    y -= 24;
  }

  y -= 10;
  page.drawLine({ start: { x: 48, y }, end: { x: 564, y }, thickness: 1.5, color: navy });
  y -= 24;
  const totalFormatted = `$${safeAmount.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
  page.drawText('TOTAL DUE (USD)', { x: 340, y, size: 11, font: fontBold, color: ink });
  page.drawText(totalFormatted, { x: 470, y, size: 13, font: fontBold, color: navy });

  page.drawText(
    'Please remit payment by the due date listed above. Generated by ai Book Keeper on Claude.',
    { x: 48, y: 72, size: 9, font: fontRegular, color: muted }
  );

  const bytes = await pdfDoc.save();
  const buffer = Buffer.from(bytes);
  return {
    buffer,
    sizeKb: Math.max(1, Math.ceil(buffer.length / 1024)),
  };
}

function toUnixTimestamp(dateStr: string): number {
  const parsed = Date.parse(dateStr);
  if (Number.isNaN(parsed)) {
    return Math.floor(Date.now() / 1000);
  }
  return Math.floor(parsed / 1000);
}

export async function syncCustomerAndInvoiceToFina(params: {
  invoiceId: string;
  projectId: string;
  clientName: string;
  billingEmail: string;
  issueDate: string;
  dueDate: string;
  amount: number;
  alreadySynced?: boolean;
}): Promise<{
  finaSyncStatus: 'pending' | 'synced' | 'failed';
  errorLog?: string;
  skippedDuplicate?: boolean;
}> {
  if (params.alreadySynced) {
    return { finaSyncStatus: 'synced', skippedDuplicate: true };
  }

  const finaApiKey = (process.env.FINA_API_KEY || '').trim();
  const profileId = (process.env.FINA_PROFILE_ID || 'default').trim();

  if (!finaApiKey) {
    return {
      finaSyncStatus: 'pending',
      errorLog: 'FINA_API_KEY is not set in server environment secrets.',
    };
  }

  const headers = {
    'Content-Type': 'application/json',
    'x-api-key': finaApiKey,
  };

  try {
    const custRes = await fetch(
      `https://app.fina.money/api/resource/customers/add/${encodeURIComponent(profileId)}`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          id: params.billingEmail.toLowerCase(),
          name: params.clientName,
          email: params.billingEmail,
        }),
      }
    );

    if (!custRes.ok) {
      const custText = await custRes.text().catch(() => custRes.statusText);
      return {
        finaSyncStatus: 'failed',
        errorLog: `Fina customer sync failed (${custRes.status}): ${custText.slice(0, 300)}`,
      };
    }

    const invRes = await fetch(
      `https://app.fina.money/api/resource/invoices/add/${encodeURIComponent(profileId)}`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          id: params.invoiceId,
          invoice_number: params.invoiceId,
          customer_name: params.clientName,
          customer_email: params.billingEmail,
          project_ref: params.projectId,
          amount: params.amount,
          issue_date: toUnixTimestamp(params.issueDate),
          due_date: toUnixTimestamp(params.dueDate),
        }),
      }
    );

    if (!invRes.ok) {
      const invText = await invRes.text().catch(() => invRes.statusText);
      return {
        finaSyncStatus: 'failed',
        errorLog: `Fina invoice sync failed (${invRes.status}): ${invText.slice(0, 300)}`,
      };
    }

    return { finaSyncStatus: 'synced' };
  } catch (err) {
    return {
      finaSyncStatus: 'failed',
      errorLog: err instanceof Error ? err.message : 'Fina API network error',
    };
  }
}

export async function sendResendEmail(params: {
  to: string;
  subject: string;
  html: string;
  attachments?: Array<{ filename: string; contentBase64: string }>;
}): Promise<{ sent: boolean; id?: string; reason?: string }> {
  const resendKey = (process.env.RESEND_API_KEY || '').trim();
  const fromEmail = (
    process.env.RESEND_FROM_EMAIL || 'ai Book Keeper on Claude <onboarding@resend.dev>'
  ).trim();

  if (!resendKey) {
    return {
      sent: false,
      reason: 'RESEND_API_KEY is not set in server environment secrets.',
    };
  }

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${resendKey}`,
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [params.to],
        subject: params.subject,
        html: params.html,
        ...(params.attachments && params.attachments.length > 0
          ? {
              attachments: params.attachments.map((att) => ({
                filename: att.filename,
                content: att.contentBase64,
              })),
            }
          : {}),
      }),
    });

    if (!res.ok) {
      const text = await res.text().catch(() => res.statusText);
      return { sent: false, reason: `Resend error (${res.status}): ${text.slice(0, 240)}` };
    }

    const data = (await res.json()) as { id?: string };
    return { sent: true, id: data.id };
  } catch (err) {
    return {
      sent: false,
      reason: err instanceof Error ? err.message : 'Resend network error',
    };
  }
}

export type ReminderStage =
  | 'none'
  | 'upcoming_3d'
  | 'due_today'
  | 'overdue_7d'
  | 'overdue_15d';

export function computeTargetReminderStage(
  dueDateStr: string,
  nowDate: Date = new Date()
): ReminderStage {
  const dueMs = Date.parse(dueDateStr);
  if (Number.isNaN(dueMs)) return 'none';

  const startOfToday = new Date(
    nowDate.getFullYear(),
    nowDate.getMonth(),
    nowDate.getDate()
  ).getTime();
  const dueDay = new Date(dueMs);
  const startOfDue = new Date(
    dueDay.getFullYear(),
    dueDay.getMonth(),
    dueDay.getDate()
  ).getTime();

  const diffDays = Math.round((startOfDue - startOfToday) / (1000 * 60 * 60 * 24));

  if (diffDays <= -15) return 'overdue_15d';
  if (diffDays <= -7) return 'overdue_7d';
  if (diffDays === 0) return 'due_today';
  if (diffDays > 0 && diffDays <= 3) return 'upcoming_3d';
  return 'none';
}
