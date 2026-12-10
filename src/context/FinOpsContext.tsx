import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import type {
  ApprovalRequest,
  AuditLogEntry,
  ClientInfo,
  Contractor,
  InvoiceRecord,
  PortalTab,
  SentProof,
  WorkCompletionDraft,
} from '../types/finops';

export const CLIENTS: ClientInfo[] = [
  { name: 'Northstar Logistics Inc.', billingEmail: 'ap@northstarlogistics.com' },
  { name: 'Vanguard Health Partners', billingEmail: 'billing@vanguardhealth.org' },
  { name: 'Meridian Cloud Systems', billingEmail: 'finance@meridiancloud.io' },
  { name: 'Apex BioLabs', billingEmail: 'payables@apexbiolabs.com' },
];

const INITIAL_CONTRACTORS: Contractor[] = [
  {
    id: 'marcus',
    name: 'Marcus Vance',
    email: 'marcus.vance@finops-contractors.com',
    classification: 'US 1099',
    taxStatus: 'W-9 Missing',
    lastVerified: '—',
    pendingPayout: 3870.0,
    tinLast4: 'Pending',
  },
  {
    id: 'priya',
    name: 'Priya Nair',
    email: 'priya.nair@ledgercraft.io',
    classification: 'US 1099',
    taxStatus: 'W-9 Verified',
    lastVerified: 'Jan 14, 2026',
    pendingPayout: 3100.0,
    tinLast4: '8492',
    taxFormFileName: 'W9_Priya_Nair_2026.pdf',
  },
  {
    id: 'lukas',
    name: 'Lukas Weber',
    email: 'lukas@weber-advisory.de',
    classification: 'Foreign Contractor',
    taxStatus: 'W-8BEN Verified',
    lastVerified: 'Mar 02, 2026',
    pendingPayout: 7480.0,
    tinLast4: 'DE-4419',
    taxFormFileName: 'W8BEN_Lukas_Weber_2026.pdf',
  },
  {
    id: 'devon',
    name: 'Devon Brooks',
    email: 'devon@brookscpa.com',
    classification: 'US 1099',
    taxStatus: 'W-9 Verified',
    lastVerified: 'Feb 19, 2026',
    pendingPayout: 0.0,
    tinLast4: '3317',
    taxFormFileName: 'W9_Devon_Brooks_2026.pdf',
  },
  {
    id: 'sofia',
    name: 'Sofia Alvarez',
    email: 'sofia@alvarezops.es',
    classification: 'Foreign Contractor',
    taxStatus: 'W-8BEN Verified',
    lastVerified: 'Apr 08, 2026',
    pendingPayout: 0.0,
    tinLast4: 'ES-9021',
    taxFormFileName: 'W8BEN_Sofia_Alvarez_2026.pdf',
  },
];

const INITIAL_REQUESTS: ApprovalRequest[] = [
  {
    id: 'PRJ-2026-048',
    clientName: 'Northstar Logistics Inc.',
    billingEmail: 'ap@northstarlogistics.com',
    requesterName: 'Elena Rostova',
    contractorId: 'marcus',
    completionDate: '2026-12-10',
    proofUrl: 'https://linear.app/finops-team/issue/PRJ-048',
    deliverableFileName: 'Q4_Reconciliation_Deliverables.zip',
    notes:
      'Completed Q4 ledger reconciliation in Fina Money and ran Claude Pro categorization verification across 1,420 transactions. Client controller signed off via Slack.',
    status: 'pending_approval',
    finaSyncStatus: 'Pending Sync',
    lines: [
      {
        id: 'l-048-1',
        description: 'Q4 Bookkeeping Reconciliation',
        clientAmount: 3800.0,
        costAmount: 2400.0,
      },
      {
        id: 'l-048-2',
        description: 'Claude Pro Categorization Audit (14h)',
        clientAmount: 2520.0,
        costAmount: 1470.0,
      },
    ],
  },
  {
    id: 'PRJ-2026-049',
    clientName: 'Vanguard Health Partners',
    billingEmail: 'billing@vanguardhealth.org',
    requesterName: 'Daniel Cho',
    contractorId: 'lukas',
    completionDate: '2026-12-09',
    proofUrl: 'https://linear.app/finops-team/issue/PRJ-049',
    deliverableFileName: 'Vanguard_AP_Automation_Package.zip',
    notes: 'Delivered monthly close workflow & Fina Money COA mapping.',
    status: 'pending_approval',
    finaSyncStatus: 'Pending Sync',
    lines: [
      {
        id: 'l-049-1',
        description: 'Monthly Close & AP Automation Setup',
        clientAmount: 5400.0,
        costAmount: 2970.0,
      },
      {
        id: 'l-049-2',
        description: 'Fina Money Chart of Accounts Mapping',
        clientAmount: 3000.0,
        costAmount: 1650.0,
      },
    ],
  },
  {
    id: 'PRJ-2026-051',
    clientName: 'Meridian Cloud Systems',
    billingEmail: 'finance@meridiancloud.io',
    requesterName: 'Maya Lin',
    contractorId: 'priya',
    completionDate: '2026-12-09',
    proofUrl: 'https://linear.app/finops-team/issue/PRJ-051',
    deliverableFileName: 'Meridian_ASC606_Schedule.xlsx',
    notes: 'ASC 606 revenue recognition schedule verified against Fina Money GL.',
    status: 'pending_approval',
    finaSyncStatus: 'Pending Sync',
    lines: [
      {
        id: 'l-051-1',
        description: 'SaaS Revenue Recognition Schedule',
        clientAmount: 4950.0,
        costAmount: 3100.0,
      },
    ],
  },
  {
    id: 'PRJ-2026-052',
    clientName: 'Apex BioLabs',
    billingEmail: 'payables@apexbiolabs.com',
    requesterName: 'Elena Rostova',
    contractorId: 'lukas',
    completionDate: '2026-12-10',
    proofUrl: 'https://linear.app/finops-team/issue/PRJ-052',
    deliverableFileName: 'Apex_Grant_Audit_Report.pdf',
    notes: 'Grant expense classification and NIH compliance workbook finalized.',
    status: 'pending_approval',
    finaSyncStatus: 'Pending Sync',
    lines: [
      {
        id: 'l-052-1',
        description: 'Grant Expense Audit & Reporting',
        clientAmount: 5200.0,
        costAmount: 2860.0,
      },
    ],
  },
];

const INITIAL_INVOICES: InvoiceRecord[] = [
  {
    id: 'INV-2026-0194',
    projectId: 'PRJ-2026-048',
    clientName: 'Northstar Logistics Inc.',
    billingEmail: 'ap@northstarlogistics.com',
    dueDate: 'Dec 25, 2026',
    amount: 6320.0,
    status: 'awaiting',
    collectionStage: 'Reminders locked until proof',
    pdfFileName: 'INV-2026-0194.pdf',
    pdfSizeKb: 248,
  },
  {
    id: 'INV-2026-0191',
    projectId: 'PRJ-2026-044',
    clientName: 'Vanguard Health Partners',
    billingEmail: 'billing@vanguardhealth.org',
    dueDate: 'Dec 13, 2026',
    amount: 8400.0,
    status: 'verified',
    collectionStage: 'T-3d Active',
    pdfFileName: 'INV-2026-0191.pdf',
    pdfSizeKb: 262,
    sentProof: {
      fileName: 'sent_proof_inv_0191.png',
      recipient: 'billing@vanguardhealth.org',
      timestamp: 'Dec 08, 16:22',
      attachment: 'INV-2026-0191.pdf',
      verified: true,
    },
  },
  {
    id: 'INV-2026-0182',
    projectId: 'PRJ-2026-039',
    clientName: 'Meridian Cloud Systems',
    billingEmail: 'finance@meridiancloud.io',
    dueDate: 'Nov 25, 2026',
    amount: 4950.0,
    status: 'overdue',
    collectionStage: 'Overdue +15d',
    pdfFileName: 'INV-2026-0182.pdf',
    pdfSizeKb: 214,
    sentProof: {
      fileName: 'sent_proof_inv_0182.png',
      recipient: 'finance@meridiancloud.io',
      timestamp: 'Nov 10, 09:14',
      attachment: 'INV-2026-0182.pdf',
      verified: true,
    },
  },
  {
    id: 'INV-2026-0186',
    projectId: 'PRJ-2026-041',
    clientName: 'Apex BioLabs',
    billingEmail: 'payables@apexbiolabs.com',
    dueDate: 'Dec 03, 2026',
    amount: 5200.0,
    status: 'overdue',
    collectionStage: 'Overdue +7d',
    pdfFileName: 'INV-2026-0186.pdf',
    pdfSizeKb: 230,
    sentProof: {
      fileName: 'sent_proof_inv_0186.png',
      recipient: 'payables@apexbiolabs.com',
      timestamp: 'Nov 19, 14:05',
      attachment: 'INV-2026-0186.pdf',
      verified: true,
    },
  },
  {
    id: 'INV-2026-0179',
    projectId: 'PRJ-2026-035',
    clientName: 'Northstar Logistics Inc.',
    billingEmail: 'ap@northstarlogistics.com',
    dueDate: 'Nov 18, 2026',
    amount: 7150.0,
    status: 'paid',
    collectionStage: 'Settled in Fina Money',
    pdfFileName: 'INV-2026-0179.pdf',
    pdfSizeKb: 256,
    paidAt: 'Dec 06, 2026',
    sentProof: {
      fileName: 'sent_proof_inv_0179.png',
      recipient: 'ap@northstarlogistics.com',
      timestamp: 'Nov 03, 10:30',
      attachment: 'INV-2026-0179.pdf',
      verified: true,
    },
  },
];

const INITIAL_AUDIT_LOGS: AuditLogEntry[] = [
  {
    id: 'log-1',
    timestamp: 'Dec 10, 07:42:18',
    eventId: 'sync_req_2026_114_v1',
    entity: 'INV-2026-0194',
    pipelineStep: 'Fina POST /invoices ($6,320.00)',
    glLedger: 'AR-1200',
    statusLabel: 'Synced',
    statusTone: 'success',
    kind: 'invoice',
    payloadSummary: 'Created receivable for Northstar Logistics Inc. (Net-15)',
  },
  {
    id: 'log-2',
    timestamp: 'Dec 10, 07:42:19',
    eventId: 'claude_gl_2026_114',
    entity: 'PRJ-2026-048',
    pipelineStep: 'Claude Pro Categorization & Margin Audit',
    glLedger: '4100-SVC / 5200-CON',
    statusLabel: 'Reconciled',
    statusTone: 'info',
    kind: 'claude',
    payloadSummary: 'Classified $6,320.00 revenue / $3,870.00 COGS (38.8% gross margin)',
  },
  {
    id: 'log-3',
    timestamp: 'Dec 10, 07:42:20',
    eventId: 'payout_hold_marcus_048',
    entity: 'PRJ-2026-048',
    pipelineStep: 'Fina POST /payouts/ledger ($3,870.00)',
    glLedger: 'AP-2100',
    statusLabel: 'On Hold (W-9)',
    statusTone: 'warning',
    kind: 'payout',
    payloadSummary: 'Automatic compliance hold: Marcus Vance missing signed W-9',
  },
  {
    id: 'log-4',
    timestamp: 'Dec 08, 16:15:04',
    eventId: 'sync_req_2026_109_v1',
    entity: 'INV-2026-0191',
    pipelineStep: 'Fina POST /invoices ($8,400.00)',
    glLedger: 'AR-1200',
    statusLabel: 'Synced',
    statusTone: 'success',
    kind: 'invoice',
    payloadSummary: 'Created receivable for Vanguard Health Partners',
  },
  {
    id: 'log-5',
    timestamp: 'Dec 06, 11:04:51',
    eventId: 'wh_payment_settled_179',
    entity: 'INV-2026-0179',
    pipelineStep: 'Fina Webhook payment.settled ($7,150.00)',
    glLedger: 'CASH-1010',
    statusLabel: 'Paid',
    statusTone: 'success',
    kind: 'settled',
    payloadSummary: 'ACH settlement matched; automated collection reminders cancelled',
  },
];

const INITIAL_DRAFT: WorkCompletionDraft = {
  requestId: 'REQ-2026-114',
  clientName: 'Northstar Logistics Inc.',
  projectRef: 'PRJ-2026-048',
  completionDate: '2026-12-10',
  contractorId: 'marcus',
  proofUrl: 'https://linear.app/finops-team/issue/PRJ-048',
  deliverableFileName: 'Q4_Reconciliation_Deliverables.zip',
  deliverableFileMeta: '4.2 MB · Uploaded Dec 10, 2026',
  notes:
    'Completed Q4 ledger reconciliation in Fina Money and ran Claude Pro categorization verification across 1,420 transactions. Client controller signed off via Slack.',
  lines: [
    {
      id: 'wcl-1',
      description: 'Q4 Bookkeeping & Fina Money Reconciliation',
      pricingType: 'fixed',
      qty: 1,
      rate: 3800.0,
    },
    {
      id: 'wcl-2',
      description: 'Claude Pro Automated Categorization Audit (Hours)',
      pricingType: 'unit',
      qty: 14,
      rate: 180.0,
    },
  ],
};

const STORAGE_KEY = 'finops_portal_state_v1';

interface PersistedState {
  contractors: Contractor[];
  requests: ApprovalRequest[];
  invoices: InvoiceRecord[];
  auditLogs: AuditLogEntry[];
  draft: WorkCompletionDraft;
}

function loadInitialState(): PersistedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedState>;
      if (
        Array.isArray(parsed.contractors) &&
        Array.isArray(parsed.requests) &&
        Array.isArray(parsed.invoices) &&
        Array.isArray(parsed.auditLogs) &&
        parsed.draft
      ) {
        return {
          contractors: parsed.contractors,
          requests: parsed.requests,
          invoices: parsed.invoices,
          auditLogs: parsed.auditLogs,
          draft: parsed.draft,
        };
      }
    }
  } catch {
    // Fallback to initial seed data
  }
  return {
    contractors: INITIAL_CONTRACTORS,
    requests: INITIAL_REQUESTS,
    invoices: INITIAL_INVOICES,
    auditLogs: INITIAL_AUDIT_LOGS,
    draft: INITIAL_DRAFT,
  };
}

function formatNowTimestamp(): string {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');
  return `Dec 10, ${hh}:${mm}:${ss}`;
}

export function formatCurrency(val: number): string {
  return (
    '$' +
    Number(val || 0).toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })
  );
}

interface FinOpsContextValue {
  activeTab: PortalTab;
  setActiveTab: (tab: PortalTab) => void;
  contractors: Contractor[];
  requests: ApprovalRequest[];
  invoices: InvoiceRecord[];
  auditLogs: AuditLogEntry[];
  draft: WorkCompletionDraft;
  setDraft: React.Dispatch<React.SetStateAction<WorkCompletionDraft>>;
  pendingApprovalCount: number;
  invoiceAttentionCount: number;
  missingTaxCount: number;
  submitWorkCompletion: (draft: WorkCompletionDraft) => { projectId: string };
  saveWorkCompletionDraft: (draft: WorkCompletionDraft) => void;
  approveAndSyncRequest: (requestId: string) => { invoiceId: string; payoutHeld: boolean } | null;
  rejectRequest: (requestId: string, reason: string) => void;
  confirmInvoiceSent: (invoiceId: string, proof: SentProof, billingEmail: string) => void;
  markInvoicePaid: (invoiceId: string) => void;
  uploadContractorTaxForm: (contractorId: string, fileName?: string) => void;
  resetDemoState: () => void;
}

const FinOpsContext = createContext<FinOpsContextValue | null>(null);

export const FinOpsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [activeTab, setActiveTab] = useState<PortalTab>('work-completion');
  const [state, setState] = useState<PersistedState>(() => loadInitialState());

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota issues
    }
  }, [state]);

  const pendingApprovalCount = useMemo(
    () => state.requests.filter((r) => r.status === 'pending_approval').length,
    [state.requests]
  );

  const invoiceAttentionCount = useMemo(
    () =>
      state.invoices.filter((inv) => inv.status === 'awaiting' || inv.status === 'overdue').length,
    [state.invoices]
  );

  const missingTaxCount = useMemo(
    () => state.contractors.filter((c) => c.taxStatus === 'W-9 Missing').length,
    [state.contractors]
  );

  const setDraft: React.Dispatch<React.SetStateAction<WorkCompletionDraft>> = (updater) => {
    setState((prev) => ({
      ...prev,
      draft: typeof updater === 'function' ? updater(prev.draft) : updater,
    }));
  };

  const saveWorkCompletionDraft = (draft: WorkCompletionDraft) => {
    setState((prev) => ({
      ...prev,
      draft,
    }));
  };

  const submitWorkCompletion = (draftToSubmit: WorkCompletionDraft) => {
    const client = CLIENTS.find((c) => c.name === draftToSubmit.clientName) || CLIENTS[0];
    const cleanRef = draftToSubmit.projectRef.trim() || `PRJ-2026-0${53 + state.requests.length}`;
    const exists = state.requests.some((r) => r.id === cleanRef);
    const projectId = exists ? `${cleanRef}-R${state.requests.length + 1}` : cleanRef;

    const approvalLines = draftToSubmit.lines.map((line) => {
      const clientAmount =
        line.pricingType === 'fixed' ? Number(line.rate) || 0 : (Number(line.qty) || 0) * (Number(line.rate) || 0);
      const costAmount = Math.round(clientAmount * 0.6 * 100) / 100;
      return {
        id: line.id,
        description:
          line.pricingType === 'unit'
            ? `${line.description} (${line.qty}u)`
            : line.description || 'Deliverable Milestone',
        clientAmount,
        costAmount,
      };
    });

    const newReq: ApprovalRequest = {
      id: projectId,
      clientName: client.name,
      billingEmail: client.billingEmail,
      requesterName: 'Elena Rostova',
      contractorId: draftToSubmit.contractorId,
      completionDate: draftToSubmit.completionDate,
      proofUrl: draftToSubmit.proofUrl,
      deliverableFileName: draftToSubmit.deliverableFileName,
      notes: draftToSubmit.notes,
      status: 'pending_approval',
      finaSyncStatus: 'Pending Sync',
      lines: approvalLines,
    };

    const totalBillable = approvalLines.reduce((sum, l) => sum + l.clientAmount, 0);
    const newLog: AuditLogEntry = {
      id: `log-${Date.now()}`,
      timestamp: formatNowTimestamp(),
      eventId: `wcr_submit_${projectId.toLowerCase().replace(/[^a-z0-9]/g, '_')}`,
      entity: projectId,
      pipelineStep: `Work Completion Submitted (${formatCurrency(totalBillable)})`,
      glLedger: '4100-SVC (Pending)',
      statusLabel: 'Queued',
      statusTone: 'info',
      kind: 'claude',
      payloadSummary: `Routed ${approvalLines.length} deliverable(s) to Admin Margin Approval Queue`,
    };

    setState((prev) => ({
      ...prev,
      draft: draftToSubmit,
      requests: [newReq, ...prev.requests],
      auditLogs: [newLog, ...prev.auditLogs],
    }));

    return { projectId };
  };

  const approveAndSyncRequest = (requestId: string) => {
    const req = state.requests.find((r) => r.id === requestId);
    if (!req) return null;

    const contractor = state.contractors.find((c) => c.id === req.contractorId);
    const payoutHeld = contractor?.taxStatus === 'W-9 Missing';

    const billableTotal = req.lines.reduce((s, l) => s + l.clientAmount, 0);
    const costTotal = req.lines.reduce((s, l) => s + l.costAmount, 0);
    const marginPct = billableTotal > 0 ? (((billableTotal - costTotal) / billableTotal) * 100).toFixed(1) : '0.0';

    const nextInvNum = 195 + state.invoices.length;
    const existingInv = state.invoices.find((i) => i.projectId === req.id);
    const invoiceId = existingInv ? existingInv.id : `INV-2026-0${nextInvNum}`;

    const newInvoice: InvoiceRecord = {
      id: invoiceId,
      projectId: req.id,
      clientName: req.clientName,
      billingEmail: req.billingEmail,
      dueDate: 'Dec 25, 2026',
      amount: billableTotal,
      status: 'awaiting',
      collectionStage: 'Reminders locked until proof',
      pdfFileName: `${invoiceId}.pdf`,
      pdfSizeKb: 248,
    };

    const ts = formatNowTimestamp();
    const newLogs: AuditLogEntry[] = [
      {
        id: `log-inv-${Date.now()}`,
        timestamp: ts,
        eventId: `sync_${invoiceId.toLowerCase().replace(/[^a-z0-9]/g, '_')}`,
        entity: invoiceId,
        pipelineStep: `Fina POST /invoices (${formatCurrency(billableTotal)})`,
        glLedger: 'AR-1200',
        statusLabel: 'Synced',
        statusTone: 'success',
        kind: 'invoice',
        payloadSummary: `Generated ${invoiceId}.pdf and synced AR entry for ${req.clientName}`,
      },
      {
        id: `log-claude-${Date.now() + 1}`,
        timestamp: ts,
        eventId: `claude_gl_${req.id.toLowerCase().replace(/[^a-z0-9]/g, '_')}`,
        entity: req.id,
        pipelineStep: 'Claude Pro Categorization & Margin Audit',
        glLedger: '4100-SVC / 5200-CON',
        statusLabel: 'Reconciled',
        statusTone: 'info',
        kind: 'claude',
        payloadSummary: `Gross Margin ${formatCurrency(billableTotal - costTotal)} (${marginPct}%)`,
      },
      {
        id: `log-pay-${Date.now() + 2}`,
        timestamp: ts,
        eventId: `payout_${req.contractorId}_${req.id.toLowerCase().replace(/[^a-z0-9]/g, '_')}`,
        entity: req.id,
        pipelineStep: `Fina POST /payouts/ledger (${formatCurrency(costTotal)})`,
        glLedger: 'AP-2100',
        statusLabel: payoutHeld ? 'On Hold (W-9)' : 'Scheduled',
        statusTone: payoutHeld ? 'warning' : 'success',
        kind: 'payout',
        payloadSummary: payoutHeld
          ? `Held pending W-9 upload for ${contractor?.name}`
          : `Cleared for Fina Money ACH payout to ${contractor?.name}`,
      },
    ];

    setState((prev) => ({
      ...prev,
      requests: prev.requests.map((r) =>
        r.id === requestId ? { ...r, status: 'approved', finaSyncStatus: 'Synced to Fina' } : r
      ),
      invoices: existingInv ? prev.invoices : [newInvoice, ...prev.invoices],
      auditLogs: [...newLogs, ...prev.auditLogs],
    }));

    return { invoiceId, payoutHeld };
  };

  const rejectRequest = (requestId: string, reason: string) => {
    const cleanReason = reason.trim() || 'Missing proof of work or rate discrepancy.';
    const newLog: AuditLogEntry = {
      id: `log-rej-${Date.now()}`,
      timestamp: formatNowTimestamp(),
      eventId: `rej_${requestId.toLowerCase().replace(/[^a-z0-9]/g, '_')}`,
      entity: requestId,
      pipelineStep: `Approval Rejected: ${cleanReason}`,
      glLedger: 'N/A',
      statusLabel: 'Rejected',
      statusTone: 'error',
      kind: 'claude',
      payloadSummary: cleanReason,
    };

    setState((prev) => ({
      ...prev,
      requests: prev.requests.map((r) =>
        r.id === requestId
          ? { ...r, status: 'rejected', finaSyncStatus: 'Rejected', rejectionReason: cleanReason }
          : r
      ),
      auditLogs: [newLog, ...prev.auditLogs],
    }));
  };

  const confirmInvoiceSent = (invoiceId: string, proof: SentProof, billingEmail: string) => {
    const inv = state.invoices.find((i) => i.id === invoiceId);
    const newLog: AuditLogEntry = {
      id: `log-sent-${Date.now()}`,
      timestamp: formatNowTimestamp(),
      eventId: `sent_proof_${invoiceId.toLowerCase().replace(/[^a-z0-9]/g, '_')}`,
      entity: invoiceId,
      pipelineStep: `Sent-Proof Gate Verified (${billingEmail})`,
      glLedger: 'AR-1200',
      statusLabel: 'Reminders Active',
      statusTone: 'info',
      kind: 'invoice',
      payloadSummary: `Proof ${proof.fileName} verified. Unlocked T-3d, Due Today, +7d, +15d cadence.`,
    };

    setState((prev) => ({
      ...prev,
      invoices: prev.invoices.map((item) =>
        item.id === invoiceId
          ? {
              ...item,
              billingEmail,
              status: item.status === 'paid' ? 'paid' : 'verified',
              collectionStage: item.status === 'paid' ? item.collectionStage : 'T-3d Active',
              sentProof: { ...proof, verified: true },
            }
          : item
      ),
      auditLogs: [newLog, ...prev.auditLogs],
    }));
    void inv;
  };

  const markInvoicePaid = (invoiceId: string) => {
    const inv = state.invoices.find((i) => i.id === invoiceId);
    if (!inv) return;

    const newLog: AuditLogEntry = {
      id: `log-paid-${Date.now()}`,
      timestamp: formatNowTimestamp(),
      eventId: `wh_payment_settled_${invoiceId.slice(-3)}`,
      entity: invoiceId,
      pipelineStep: `Fina Webhook payment.settled (${formatCurrency(inv.amount)})`,
      glLedger: 'CASH-1010',
      statusLabel: 'Paid',
      statusTone: 'success',
      kind: 'settled',
      payloadSummary: `Payment settled for ${inv.clientName}; automated collection reminders cancelled.`,
    };

    setState((prev) => ({
      ...prev,
      invoices: prev.invoices.map((item) =>
        item.id === invoiceId
          ? {
              ...item,
              status: 'paid',
              collectionStage: 'Settled in Fina Money',
              paidAt: 'Dec 10, 2026',
            }
          : item
      ),
      auditLogs: [newLog, ...prev.auditLogs],
    }));
  };

  const uploadContractorTaxForm = (contractorId: string, fileName?: string) => {
    const contractor = state.contractors.find((c) => c.id === contractorId);
    if (!contractor) return;

    const heldAmount = contractor.pendingPayout;
    const newLog: AuditLogEntry = {
      id: `log-w9-${Date.now()}`,
      timestamp: formatNowTimestamp(),
      eventId: `w9_verified_${contractor.id}`,
      entity: contractor.name,
      pipelineStep: `Tax Form Uploaded & Payout Released (${formatCurrency(heldAmount)})`,
      glLedger: 'AP-2100',
      statusLabel: 'Released',
      statusTone: 'success',
      kind: 'payout',
      payloadSummary: `${fileName || `W9_${contractor.name.replace(/\s+/g, '_')}_2026.pdf`} verified in Fina Money`,
    };

    setState((prev) => ({
      ...prev,
      contractors: prev.contractors.map((c) =>
        c.id === contractorId
          ? {
              ...c,
              taxStatus: c.classification === 'US 1099' ? 'W-9 Verified' : 'W-8BEN Verified',
              lastVerified: 'Dec 10, 2026',
              tinLast4: c.tinLast4 === 'Pending' ? '6104' : c.tinLast4,
              taxFormFileName: fileName || `W9_${c.name.replace(/\s+/g, '_')}_2026.pdf`,
            }
          : c
      ),
      auditLogs: [newLog, ...prev.auditLogs],
    }));
  };

  const resetDemoState = () => {
    const fresh: PersistedState = {
      contractors: INITIAL_CONTRACTORS,
      requests: INITIAL_REQUESTS,
      invoices: INITIAL_INVOICES,
      auditLogs: INITIAL_AUDIT_LOGS,
      draft: INITIAL_DRAFT,
    };
    setState(fresh);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(fresh));
    } catch {
      // Ignore
    }
  };

  return (
    <FinOpsContext.Provider
      value={{
        activeTab,
        setActiveTab,
        contractors: state.contractors,
        requests: state.requests,
        invoices: state.invoices,
        auditLogs: state.auditLogs,
        draft: state.draft,
        setDraft,
        pendingApprovalCount,
        invoiceAttentionCount,
        missingTaxCount,
        submitWorkCompletion,
        saveWorkCompletionDraft,
        approveAndSyncRequest,
        rejectRequest,
        confirmInvoiceSent,
        markInvoicePaid,
        uploadContractorTaxForm,
        resetDemoState,
      }}
    >
      {children}
    </FinOpsContext.Provider>
  );
};

export function useFinOps(): FinOpsContextValue {
  const ctx = useContext(FinOpsContext);
  if (!ctx) throw new Error('useFinOps must be used within FinOpsProvider');
  return ctx;
}
