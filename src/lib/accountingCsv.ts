import type { ApprovalRequest, Contractor, InvoiceRecord } from '../types/finops';

export type AccountingSource = 'quickbooks' | 'xero';
export type ImportTargetEntity = 'invoices' | 'contractors' | 'requests';

export interface FieldMappingSpec {
  key: string;
  label: string;
  required: boolean;
  qbColumn: string;
  xeroColumn: string;
  formatHint: string;
  aliases: string[];
}

export const ENTITY_FIELD_SPECS: Record<ImportTargetEntity, FieldMappingSpec[]> = {
  invoices: [
    {
      key: 'id',
      label: 'Invoice ID',
      required: true,
      qbColumn: 'InvoiceNo',
      xeroColumn: 'InvoiceNumber',
      formatHint: 'Alphanumeric + dashes (e.g. INV-2026-0210)',
      aliases: ['invoiceno', 'invoicenumber', 'invoice_id', 'invoice #', 'num', 'ref number', 'id'],
    },
    {
      key: 'clientName',
      label: 'Client / Customer Name',
      required: true,
      qbColumn: 'Customer',
      xeroColumn: 'ContactName',
      formatHint: 'Company or billing entity name',
      aliases: ['customer', 'contactname', 'client', 'clientname', 'customer full name', 'contact'],
    },
    {
      key: 'billingEmail',
      label: 'Billing Email',
      required: false,
      qbColumn: 'Email',
      xeroColumn: 'EmailAddress',
      formatHint: 'AP email (defaults to ap@client.com if blank)',
      aliases: ['email', 'emailaddress', 'billingemail', 'customer email', 'bill email'],
    },
    {
      key: 'amount',
      label: 'Invoice Amount (USD)',
      required: true,
      qbColumn: 'Total',
      xeroColumn: 'Total',
      formatHint: 'Numeric or currency string (e.g. $4,500.00)',
      aliases: ['total', 'amount', 'balance', 'amountdue', 'open balance', 'invoice amount'],
    },
    {
      key: 'dueDate',
      label: 'Due Date',
      required: false,
      qbColumn: 'DueDate',
      xeroColumn: 'DueDate',
      formatHint: 'Date string (e.g. Dec 25, 2026 or 2026-12-25)',
      aliases: ['duedate', 'due date', 'due_date', 'payment due'],
    },
    {
      key: 'status',
      label: 'Invoice Status',
      required: false,
      qbColumn: 'Status',
      xeroColumn: 'Status',
      formatHint: 'awaiting | verified | paid | overdue (auto-normalized)',
      aliases: ['status', 'invoice status', 'state'],
    },
    {
      key: 'projectId',
      label: 'Project Reference',
      required: false,
      qbColumn: 'Memo',
      xeroColumn: 'Reference',
      formatHint: 'Project ID (e.g. PRJ-2026-060)',
      aliases: ['reference', 'memo', 'projectid', 'project', 'memo/project', 'class'],
    },
  ],
  contractors: [
    {
      key: 'name',
      label: 'Contractor / Vendor Name',
      required: true,
      qbColumn: 'Vendor',
      xeroColumn: 'ContactName',
      formatHint: 'Full individual or business name',
      aliases: ['vendor', 'contactname', 'name', 'supplier', 'contractor', 'display name'],
    },
    {
      key: 'email',
      label: 'Contractor Email',
      required: true,
      qbColumn: 'Email',
      xeroColumn: 'EmailAddress',
      formatHint: 'Valid email address',
      aliases: ['email', 'emailaddress', 'vendor email', 'contact email'],
    },
    {
      key: 'classification',
      label: 'Tax Classification',
      required: false,
      qbColumn: '1099 Tracking',
      xeroColumn: 'Country',
      formatHint: 'US 1099 or Foreign Contractor',
      aliases: ['1099 tracking', 'classification', 'country', 'tax type', 'track 1099'],
    },
    {
      key: 'taxStatus',
      label: 'Tax Form Status',
      required: false,
      qbColumn: 'W-9 Status',
      xeroColumn: 'TaxStatus',
      formatHint: 'W-9 Missing | W-9 Verified | W-8BEN Verified',
      aliases: ['w-9 status', 'taxstatus', 'tax status', 'w9 status', 'compliance'],
    },
    {
      key: 'tinLast4',
      label: 'TIN / Tax ID Last 4',
      required: false,
      qbColumn: 'Tax ID',
      xeroColumn: 'TaxNumber',
      formatHint: 'Last 4 digits or regional ID (e.g. 4821)',
      aliases: ['tax id', 'taxnumber', 'tin', 'tinlast4', 'ein', 'ssn'],
    },
    {
      key: 'pendingPayout',
      label: 'Pending Payout (USD)',
      required: false,
      qbColumn: 'Open Balance',
      xeroColumn: 'BalancesDue',
      formatHint: 'Numeric or currency string (e.g. 2450.00)',
      aliases: ['open balance', 'balancesdue', 'pendingpayout', 'balance', 'amount due'],
    },
  ],
  requests: [
    {
      key: 'id',
      label: 'Project / Request ID',
      required: true,
      qbColumn: 'ProjectRef',
      xeroColumn: 'TrackingCode',
      formatHint: 'Alphanumeric + dashes (e.g. PRJ-2026-075)',
      aliases: ['projectref', 'trackingcode', 'id', 'project', 'ref', 'requestid'],
    },
    {
      key: 'clientName',
      label: 'Client Name',
      required: true,
      qbColumn: 'Customer',
      xeroColumn: 'ContactName',
      formatHint: 'Client company name',
      aliases: ['customer', 'contactname', 'clientname', 'client'],
    },
    {
      key: 'billingEmail',
      label: 'Client Billing Email',
      required: false,
      qbColumn: 'Email',
      xeroColumn: 'EmailAddress',
      formatHint: 'AP email address',
      aliases: ['email', 'emailaddress', 'billingemail'],
    },
    {
      key: 'description',
      label: 'Deliverable Description',
      required: true,
      qbColumn: 'Service Item',
      xeroColumn: 'Description',
      formatHint: 'Line item description for margin queue',
      aliases: ['service item', 'description', 'line description', 'item', 'memo'],
    },
    {
      key: 'clientAmount',
      label: 'Billable Amount (USD)',
      required: true,
      qbColumn: 'Amount',
      xeroColumn: 'LineAmount',
      formatHint: 'Client billable total',
      aliases: ['amount', 'lineamount', 'clientamount', 'billable', 'total'],
    },
    {
      key: 'costAmount',
      label: 'Contractor Cost (USD)',
      required: false,
      qbColumn: 'Cost',
      xeroColumn: 'UnitCost',
      formatHint: 'Defaults to 60% of billable if blank',
      aliases: ['cost', 'unitcost', 'costamount', 'cogs', 'payout'],
    },
    {
      key: 'completionDate',
      label: 'Completion Date',
      required: false,
      qbColumn: 'TxnDate',
      xeroColumn: 'Date',
      formatHint: 'YYYY-MM-DD (defaults to 2026-12-10)',
      aliases: ['txndate', 'date', 'completiondate', 'completion date'],
    },
  ],
};

export function parseCsvText(rawText: string): {
  headers: string[];
  rows: Record<string, string>[];
} {
  const clean = rawText.replace(/^\uFEFF/, '');
  const matrix: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    const next = clean[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) {
        matrix.push(row);
      }
      row = [];
      field = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) {
        matrix.push(row);
      }
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    if (row.some((cell) => cell.length > 0)) {
      matrix.push(row);
    }
  }

  if (matrix.length === 0) {
    return { headers: [], rows: [] };
  }

  const headers = matrix[0].map((h, idx) => h || `Column_${idx + 1}`);
  const rows = matrix.slice(1).map((cells) => {
    const record: Record<string, string> = {};
    headers.forEach((header, idx) => {
      record[header] = cells[idx] ?? '';
    });
    return record;
  });

  return { headers, rows };
}

export function detectAccountingSource(headers: string[]): AccountingSource {
  const normalized = headers.map((h) => h.toLowerCase().trim());
  const xeroSignals = ['invoicenumber', 'contactname', 'emailaddress', 'amountdue', 'taxnumber', 'lineamount'];
  const qbSignals = ['invoiceno', 'customer', 'vendor', '1099 tracking', 'open balance', 'txndate'];

  const xeroScore = xeroSignals.filter((sig) => normalized.includes(sig)).length;
  const qbScore = qbSignals.filter((sig) => normalized.includes(sig)).length;

  return xeroScore > qbScore ? 'xero' : 'quickbooks';
}

export function autoMapColumns(
  headers: string[],
  target: ImportTargetEntity
): Record<string, string> {
  const specs = ENTITY_FIELD_SPECS[target];
  const normalizedMap = new Map<string, string>();
  headers.forEach((h) => {
    normalizedMap.set(h.toLowerCase().replace(/[^a-z0-9]/g, ''), h);
    normalizedMap.set(h.toLowerCase().trim(), h);
  });

  const mapping: Record<string, string> = {};
  specs.forEach((spec) => {
    const directQb = normalizedMap.get(spec.qbColumn.toLowerCase().replace(/[^a-z0-9]/g, ''));
    const directXero = normalizedMap.get(spec.xeroColumn.toLowerCase().replace(/[^a-z0-9]/g, ''));
    if (directQb) {
      mapping[spec.key] = directQb;
      return;
    }
    if (directXero) {
      mapping[spec.key] = directXero;
      return;
    }
    for (const alias of spec.aliases) {
      const compact = alias.replace(/[^a-z0-9]/g, '');
      const match = normalizedMap.get(alias) || normalizedMap.get(compact);
      if (match) {
        mapping[spec.key] = match;
        return;
      }
    }
    mapping[spec.key] = '';
  });

  return mapping;
}

export function getCsvTemplate(
  source: AccountingSource,
  target: ImportTargetEntity
): { fileName: string; content: string } {
  if (target === 'invoices') {
    if (source === 'quickbooks') {
      return {
        fileName: 'quickbooks_invoices_template.csv',
        content: [
          'InvoiceNo,Customer,Email,DueDate,Total,Status,Memo',
          'INV-2026-0201,"Northstar Logistics Inc.",ap@northstarlogistics.com,"Dec 28, 2026","$4,250.00",Open,PRJ-2026-061',
          'INV-2026-0202,"Apex BioLabs",payables@apexbiolabs.com,"Dec 01, 2026","$3,180.00",Overdue,PRJ-2026-062',
          'INV-2026-0203,"Meridian Cloud Systems",finance@meridiancloud.io,"Nov 20, 2026","$5,900.00",Paid,PRJ-2026-063',
        ].join('\n'),
      };
    }
    return {
      fileName: 'xero_invoices_template.csv',
      content: [
        'InvoiceNumber,ContactName,EmailAddress,DueDate,Total,Status,Reference',
        'INV-2026-0301,"Vanguard Health Partners",billing@vanguardhealth.org,"2026-12-30",6400.00,AUTHORISED,PRJ-2026-071',
        'INV-2026-0302,"Northstar Logistics Inc.",ap@northstarlogistics.com,"2026-12-02",2950.00,OVERDUE,PRJ-2026-072',
        'INV-2026-0303,"Apex BioLabs",payables@apexbiolabs.com,"2026-11-18",4800.00,PAID,PRJ-2026-073',
      ].join('\n'),
    };
  }

  if (target === 'contractors') {
    if (source === 'quickbooks') {
      return {
        fileName: 'quickbooks_vendors_1099_template.csv',
        content: [
          'Vendor,Email,1099 Tracking,W-9 Status,Tax ID,Open Balance',
          '"Elena Vance",elena.vance@auditops.io,Yes,W-9 Missing,Pending,"$1,850.00"',
          '"Mateo Silva",mateo@silvaledger.com,Yes,W-9 Verified,4920,"$2,400.00"',
          '"Hannah Lindqvist",hannah@nordicfin.se,No,W-8BEN Verified,SE-7741,"$0.00"',
        ].join('\n'),
      };
    }
    return {
      fileName: 'xero_contacts_template.csv',
      content: [
        'ContactName,EmailAddress,Country,TaxStatus,TaxNumber,BalancesDue',
        '"Clara Chen",clara@chencpa.com,United States,W-9 Verified,8123,1950.00',
        '"Julian Becker",julian@beckerops.de,Germany,W-8BEN Verified,DE-9102,3200.00',
        '"Noah Patel",noah@patelbookkeeping.com,United States,W-9 Missing,Pending,1400.00',
      ].join('\n'),
    };
  }

  if (source === 'quickbooks') {
    return {
      fileName: 'quickbooks_work_items_template.csv',
      content: [
        'ProjectRef,Customer,Email,Service Item,Amount,Cost,TxnDate',
        'PRJ-2026-081,"Northstar Logistics Inc.",ap@northstarlogistics.com,"Monthly Close & Bank Rec","$3,600.00","$2,100.00",2026-12-10',
        'PRJ-2026-082,"Vanguard Health Partners",billing@vanguardhealth.org,"Q4 HIPAA AP Audit","$4,800.00","$2,750.00",2026-12-09',
      ].join('\n'),
    };
  }

  return {
    fileName: 'xero_tracking_work_template.csv',
    content: [
      'TrackingCode,ContactName,EmailAddress,Description,LineAmount,UnitCost,Date',
      'PRJ-2026-091,"Meridian Cloud Systems",finance@meridiancloud.io,"SaaS Deferred Revenue Schedule",5100.00,3000.00,2026-12-10',
      'PRJ-2026-092,"Apex BioLabs",payables@apexbiolabs.com,"NIH Grant Ledger Categorization",4400.00,2500.00,2026-12-09',
    ].join('\n'),
  };
}

function sanitizeFirestoreId(raw: string, fallbackPrefix: string, index: number): string {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '-').replace(/-+/g, '-').slice(0, 100);
  return cleaned.length > 0 ? cleaned : `${fallbackPrefix}-${Date.now()}-${index}`;
}

function parseMoney(raw: string): number {
  const num = Number((raw || '').replace(/[^0-9.-]/g, ''));
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.min(Math.round(num * 100) / 100, 10000000);
}

function normalizeInvoiceStatus(raw: string): InvoiceRecord['status'] {
  const val = raw.toLowerCase().trim();
  if (val.includes('paid') || val.includes('settled')) return 'paid';
  if (val.includes('overdue') || val.includes('late') || val.includes('past')) return 'overdue';
  if (val.includes('verified') || val.includes('sent') || val.includes('authorised')) return 'verified';
  return 'awaiting';
}

function normalizeClassification(raw: string): Contractor['classification'] {
  const val = raw.toLowerCase().trim();
  if (
    val === 'no' ||
    val === 'false' ||
    val.includes('foreign') ||
    val.includes('w-8') ||
    val.includes('w8') ||
    (val.length > 0 &&
      !val.includes('us') &&
      !val.includes('united states') &&
      !val.includes('1099') &&
      !val.includes('yes') &&
      !val.includes('true'))
  ) {
    return 'Foreign Contractor';
  }
  return 'US 1099';
}

function normalizeTaxStatus(
  raw: string,
  classification: Contractor['classification']
): Contractor['taxStatus'] {
  const val = raw.toLowerCase().trim();
  if (val.includes('w-8') || val.includes('w8')) return 'W-8BEN Verified';
  if (val.includes('verified') || val.includes('complete') || val.includes('signed')) {
    return classification === 'Foreign Contractor' ? 'W-8BEN Verified' : 'W-9 Verified';
  }
  return 'W-9 Missing';
}

export interface TransformedImportResult {
  invoices: InvoiceRecord[];
  contractors: Contractor[];
  requests: ApprovalRequest[];
  warnings: string[];
}

export function transformMappedRows(params: {
  rows: Record<string, string>[];
  mapping: Record<string, string>;
  target: ImportTargetEntity;
  source: AccountingSource;
  defaultContractorId: string;
}): TransformedImportResult {
  const { rows, mapping, target, source, defaultContractorId } = params;
  const warnings: string[] = [];
  const invoices: InvoiceRecord[] = [];
  const contractors: Contractor[] = [];
  const requests: ApprovalRequest[] = [];

  const limitedRows = rows.slice(0, 50);
  if (rows.length > 50) {
    warnings.push(`Imported first 50 rows out of ${rows.length} to preserve batch limits.`);
  }

  limitedRows.forEach((row, index) => {
    const getVal = (fieldKey: string) => {
      const col = mapping[fieldKey];
      return col ? (row[col] ?? '').trim() : '';
    };

    if (target === 'invoices') {
      const rawId = getVal('id');
      const clientName = getVal('clientName');
      const amount = parseMoney(getVal('amount'));
      if (!clientName) {
        warnings.push(`Row ${index + 2}: Skipped (missing Client / Customer Name).`);
        return;
      }
      const id = sanitizeFirestoreId(rawId, source === 'xero' ? 'XERO-INV' : 'QB-INV', index);
      const status = normalizeInvoiceStatus(getVal('status'));
      const rawProj = getVal('projectId');
      const projectId = sanitizeFirestoreId(rawProj || `PRJ-${id}`, 'PRJ', index);
      const billingEmail =
        getVal('billingEmail') ||
        `ap@${clientName.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 18) || 'client'}.com`;
      const dueDate = getVal('dueDate') || 'Dec 25, 2026';

      const collectionStage =
        status === 'paid'
          ? 'Settled in Fina Money'
          : status === 'overdue'
          ? 'Overdue +7d'
          : status === 'verified'
          ? 'T-3d Active'
          : 'Reminders locked until proof';

      invoices.push({
        id,
        projectId,
        clientName: clientName.slice(0, 140),
        billingEmail: billingEmail.slice(0, 254),
        dueDate: dueDate.slice(0, 40),
        amount,
        status,
        collectionStage,
        pdfFileName: `${id}.pdf`.slice(0, 180),
        pdfSizeKb: 224,
        ...(status === 'paid' ? { paidAt: 'Dec 10, 2026' } : {}),
        ...(status === 'verified' || status === 'overdue' || status === 'paid'
          ? {
              sentProof: {
                fileName: `${source}_sync_${id}.pdf`.slice(0, 200),
                recipient: billingEmail.slice(0, 254),
                timestamp: 'Dec 10, 09:00',
                attachment: `${id}.pdf`.slice(0, 200),
                verified: true,
              },
            }
          : {}),
      });
    } else if (target === 'contractors') {
      const name = getVal('name');
      const email = getVal('email');
      if (!name || !email) {
        warnings.push(`Row ${index + 2}: Skipped (missing Contractor Name or Email).`);
        return;
      }
      const classification = normalizeClassification(getVal('classification'));
      const taxStatus = normalizeTaxStatus(getVal('taxStatus'), classification);
      const rawTin = getVal('tinLast4') || 'Pending';
      const tinLast4 = rawTin.length > 4 && !rawTin.includes('-') && rawTin !== 'Pending'
        ? rawTin.slice(-4)
        : rawTin.slice(0, 24);
      const id = sanitizeFirestoreId(
        name.toLowerCase().replace(/\s+/g, '_'),
        'contractor',
        index
      );

      contractors.push({
        id,
        name: name.slice(0, 120),
        email: email.slice(0, 254),
        classification,
        taxStatus,
        lastVerified: taxStatus === 'W-9 Missing' ? '—' : 'Dec 10, 2026',
        pendingPayout: parseMoney(getVal('pendingPayout')),
        tinLast4,
        ...(taxStatus !== 'W-9 Missing'
          ? { taxFormFileName: `${source}_${id}_tax.pdf`.slice(0, 180) }
          : {}),
      });
    } else if (target === 'requests') {
      const rawId = getVal('id');
      const clientName = getVal('clientName');
      const description = getVal('description') || 'Imported Accounting Deliverable';
      const clientAmount = parseMoney(getVal('clientAmount'));
      if (!clientName) {
        warnings.push(`Row ${index + 2}: Skipped (missing Client Name).`);
        return;
      }
      const id = sanitizeFirestoreId(rawId, source === 'xero' ? 'XERO-PRJ' : 'QB-PRJ', index);
      const parsedCost = parseMoney(getVal('costAmount'));
      const costAmount = parsedCost > 0 ? parsedCost : Math.round(clientAmount * 0.6 * 100) / 100;
      const billingEmail =
        getVal('billingEmail') ||
        `ap@${clientName.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 18) || 'client'}.com`;

      requests.push({
        id,
        clientName: clientName.slice(0, 140),
        billingEmail: billingEmail.slice(0, 254),
        requesterName: `${source === 'xero' ? 'Xero' : 'QuickBooks'} CSV Import`,
        contractorId: defaultContractorId,
        completionDate: (getVal('completionDate') || '2026-12-10').slice(0, 32),
        proofUrl: `https://app.finops-portal.local/imports/${id}`,
        deliverableFileName: `${source}_import_${id}.csv`.slice(0, 200),
        notes: `Imported from ${source === 'xero' ? 'Xero' : 'QuickBooks Online'} CSV export.`,
        status: 'pending_approval',
        finaSyncStatus: 'Pending Sync',
        lines: [
          {
            id: `line-${index + 1}`,
            description: description.slice(0, 200),
            clientAmount,
            costAmount,
          },
        ],
      });
    }
  });

  return { invoices, contractors, requests, warnings };
}
