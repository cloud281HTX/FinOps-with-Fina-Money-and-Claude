import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth } from '../lib/firebase';
import {
  ensureUserWorkspaceSeeded,
  loadWorkspaceFromFirestore,
  persistApproveAndSync,
  persistBulkAccountingImport,
  persistConfirmInvoiceSent,
  persistInvoiceFinaSyncUpdate,
  persistInvoiceReminderUpdates,
  persistMarkInvoicePaid,
  persistRejectRequest,
  persistSubmitWorkCompletion,
  persistUploadContractorTaxForm,
  persistWorkDraft,
  resetWorkspaceInFirestore,
} from '../lib/finopsFirestore';
import type {
  ApprovalRequest,
  AuditLogEntry,
  ClientInfo,
  Contractor,
  FinaSyncState,
  InvoiceRecord,
  PortalRole,
  PortalTab,
  ReminderStageType,
  SentProof,
  WorkCompletionDraft,
} from '../types/finops';

export const CLIENTS: ClientInfo[] = [
  { name: 'Northstar Logistics Inc.', billingEmail: 'ap@northstarlogistics.com', paymentTermsDays: 15 },
  { name: 'Vanguard Health Partners', billingEmail: 'billing@vanguardhealth.org', paymentTermsDays: 15 },
  { name: 'Meridian Cloud Systems', billingEmail: 'finance@meridiancloud.io', paymentTermsDays: 30 },
  { name: 'Apex BioLabs', billingEmail: 'payables@apexbiolabs.com', paymentTermsDays: 30 },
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
    requesterEmail: 'elena.rostova@finops.internal',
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
        pricingModel: 'fixed_price',
        quantity: 1,
        clientUnitRate: 3800.0,
        contractorUnitCost: 2400.0,
        clientAmount: 3800.0,
        costAmount: 2400.0,
      },
      {
        id: 'l-048-2',
        description: 'Claude Pro Categorization Audit (14h)',
        pricingModel: 'per_unit',
        quantity: 14,
        clientUnitRate: 180.0,
        contractorUnitCost: 105.0,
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
    requesterEmail: 'daniel.cho@finops.internal',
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
        pricingModel: 'fixed_price',
        quantity: 1,
        clientUnitRate: 5400.0,
        contractorUnitCost: 2970.0,
        clientAmount: 5400.0,
        costAmount: 2970.0,
      },
      {
        id: 'l-049-2',
        description: 'Fina Money Chart of Accounts Mapping',
        pricingModel: 'fixed_price',
        quantity: 1,
        clientUnitRate: 3000.0,
        contractorUnitCost: 1650.0,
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
    requesterEmail: 'maya.lin@finops.internal',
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
        pricingModel: 'fixed_price',
        quantity: 1,
        clientUnitRate: 4950.0,
        contractorUnitCost: 3100.0,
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
    requesterEmail: 'elena.rostova@finops.internal',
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
        pricingModel: 'fixed_price',
        quantity: 1,
        clientUnitRate: 5200.0,
        contractorUnitCost: 2860.0,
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
    contractorPayoutTotal: 3870.0,
    status: 'awaiting',
    collectionStage: 'Reminders locked until proof',
    pdfFileName: 'INV-2026-0194.pdf',
    pdfStoragePath: 'invoices/seed/INV-2026-0194.pdf',
    pdfSizeKb: 248,
    finaSyncStatus: 'synced',
    sentVerified: false,
    reminderStage: 'none',
  },
  {
    id: 'INV-2026-0191',
    projectId: 'PRJ-2026-044',
    clientName: 'Vanguard Health Partners',
    billingEmail: 'billing@vanguardhealth.org',
    dueDate: 'Dec 13, 2026',
    amount: 8400.0,
    contractorPayoutTotal: 4620.0,
    status: 'verified',
    collectionStage: 'T-3d Active',
    pdfFileName: 'INV-2026-0191.pdf',
    pdfStoragePath: 'invoices/seed/INV-2026-0191.pdf',
    pdfSizeKb: 262,
    finaSyncStatus: 'synced',
    sentConfirmedAt: '2026-12-08T16:22:00Z',
    sentScreenshotPath: 'screenshots/seed/INV-2026-0191/sent_proof_inv_0191.png',
    sentVerified: true,
    reminderStage: 'upcoming_3d',
    lastReminderSentAt: '2026-12-10T08:00:00Z',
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
    contractorPayoutTotal: 3100.0,
    status: 'overdue',
    collectionStage: 'Overdue +15d',
    pdfFileName: 'INV-2026-0182.pdf',
    pdfStoragePath: 'invoices/seed/INV-2026-0182.pdf',
    pdfSizeKb: 214,
    finaSyncStatus: 'synced',
    sentConfirmedAt: '2026-11-10T09:14:00Z',
    sentScreenshotPath: 'screenshots/seed/INV-2026-0182/sent_proof_inv_0182.png',
    sentVerified: true,
    reminderStage: 'overdue_15d',
    lastReminderSentAt: '2026-12-10T07:00:00Z',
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
    contractorPayoutTotal: 2860.0,
    status: 'overdue',
    collectionStage: 'Overdue +7d',
    pdfFileName: 'INV-2026-0186.pdf',
    pdfStoragePath: 'invoices/seed/INV-2026-0186.pdf',
    pdfSizeKb: 230,
    finaSyncStatus: 'synced',
    sentConfirmedAt: '2026-11-19T14:05:00Z',
    sentScreenshotPath: 'screenshots/seed/INV-2026-0186/sent_proof_inv_0186.png',
    sentVerified: true,
    reminderStage: 'overdue_7d',
    lastReminderSentAt: '2026-12-10T07:00:00Z',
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
    contractorPayoutTotal: 4100.0,
    status: 'paid',
    collectionStage: 'Settled in Fina Money',
    pdfFileName: 'INV-2026-0179.pdf',
    pdfStoragePath: 'invoices/seed/INV-2026-0179.pdf',
    pdfSizeKb: 256,
    finaSyncStatus: 'synced',
    sentConfirmedAt: '2026-11-03T10:30:00Z',
    sentScreenshotPath: 'screenshots/seed/INV-2026-0179/sent_proof_inv_0179.png',
    sentVerified: true,
    reminderStage: 'none',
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
      contractorUnitCost: 2400.0,
    },
    {
      id: 'wcl-2',
      description: 'Claude Pro Automated Categorization Audit (Hours)',
      pricingType: 'unit',
      qty: 14,
      rate: 180.0,
      contractorUnitCost: 105.0,
    },
  ],
};

const STORAGE_KEY = 'finops_portal_state_v1';
const ROLE_STORAGE_KEY = 'finops_portal_role_v1';

interface PersistedState {
  contractors: Contractor[];
  requests: ApprovalRequest[];
  invoices: InvoiceRecord[];
  auditLogs: AuditLogEntry[];
  draft: WorkCompletionDraft;
}

function getInitialSeed(): PersistedState {
  return {
    contractors: INITIAL_CONTRACTORS,
    requests: INITIAL_REQUESTS,
    invoices: INITIAL_INVOICES,
    auditLogs: INITIAL_AUDIT_LOGS,
    draft: INITIAL_DRAFT,
  };
}

function loadLocalFallbackState(): PersistedState {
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
  return getInitialSeed();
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

function computeDueDateLabel(days: number): string {
  const target = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  return target.toLocaleDateString('en-US', {
    month: 'short',
    day: '2-digit',
    year: 'numeric',
  });
}

function stageLabelFromEnum(stage: ReminderStageType): string {
  switch (stage) {
    case 'upcoming_3d':
      return 'Upcoming (T-3d)';
    case 'due_today':
      return 'Due Today';
    case 'overdue_7d':
      return 'Overdue +7d';
    case 'overdue_15d':
      return 'Overdue +15d';
    default:
      return 'T-3d Active';
  }
}

export type DbSyncStatus = 'local' | 'syncing' | 'synced' | 'error';

export interface ApproveSyncResult {
  invoiceId: string;
  payoutHeld: boolean;
  finaSyncStatus: FinaSyncState;
  finaErrorLog?: string;
  requesterEmailSent: boolean;
  requesterEmailReason?: string;
}

export interface CollectionsCronSummary {
  evaluated: number;
  blockedAwaitingSend: number;
  skippedDuplicateStage: number;
  dueForReminder: number;
  sent: number;
  evaluatedAt: string;
}

interface FinOpsContextValue {
  portalRole: PortalRole;
  setPortalRole: (role: PortalRole) => void;
  activeTab: PortalTab;
  setActiveTab: (tab: PortalTab) => void;
  firebaseUser: User | null;
  authReady: boolean;
  dbStatus: DbSyncStatus;
  dbError: string | null;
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
  approveAndSyncRequest: (requestId: string) => Promise<ApproveSyncResult | null>;
  retryFinaSync: (invoiceId: string) => Promise<{
    finaSyncStatus: FinaSyncState;
    finaErrorLog?: string;
  }>;
  getInvoicePdfBlob: (invoice: InvoiceRecord) => Promise<Blob>;
  downloadInvoicePdf: (invoice: InvoiceRecord) => Promise<void>;
  runCollectionsCronCheck: () => Promise<CollectionsCronSummary>;
  rejectRequest: (requestId: string, reason: string) => void;
  confirmInvoiceSent: (invoiceId: string, proof: SentProof, billingEmail: string) => void;
  markInvoicePaid: (invoiceId: string) => void;
  uploadContractorTaxForm: (contractorId: string, fileName?: string) => void;
  importAccountingRecords: (params: {
    source: 'quickbooks' | 'xero';
    invoices?: InvoiceRecord[];
    contractors?: Contractor[];
    requests?: ApprovalRequest[];
  }) => { importedCount: number; skippedDuplicates: number };
  resetDemoState: () => void;
}

const FinOpsContext = createContext<FinOpsContextValue | null>(null);

const ADMIN_ONLY_TABS = new Set<PortalTab>(['approval-queue', 'contractors', 'audit-log']);

export const FinOpsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [portalRole, setPortalRoleState] = useState<PortalRole>(() => {
    try {
      const saved = localStorage.getItem(ROLE_STORAGE_KEY);
      return saved === 'requester' ? 'requester' : 'admin';
    } catch {
      return 'admin';
    }
  });
  const [activeTab, setActiveTab] = useState<PortalTab>('work-completion');
  const [state, setState] = useState<PersistedState>(() => loadLocalFallbackState());
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [dbStatus, setDbStatus] = useState<DbSyncStatus>('local');
  const [dbError, setDbError] = useState<string | null>(null);
  const activeUidRef = useRef<string | null>(null);

  const setPortalRole = (role: PortalRole) => {
    setPortalRoleState(role);
    try {
      localStorage.setItem(ROLE_STORAGE_KEY, role);
    } catch {
      // Ignore storage error
    }
    if (role === 'requester' && ADMIN_ONLY_TABS.has(activeTab)) {
      setActiveTab('work-completion');
    }
  };

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setAuthReady(true);

      if (!user) {
        activeUidRef.current = null;
        setDbStatus('local');
        setDbError(null);
        setState(loadLocalFallbackState());
        return;
      }

      activeUidRef.current = user.uid;
      setDbStatus('syncing');
      setDbError(null);
      try {
        await ensureUserWorkspaceSeeded(user, getInitialSeed());
        const remote = await loadWorkspaceFromFirestore(user.uid);
        if (activeUidRef.current !== user.uid) return;
        setState((prev) => ({
          contractors: remote.contractors.length > 0 ? remote.contractors : prev.contractors,
          requests: remote.requests.length > 0 ? remote.requests : prev.requests,
          invoices: remote.invoices.length > 0 ? remote.invoices : prev.invoices,
          auditLogs: remote.auditLogs.length > 0 ? remote.auditLogs : prev.auditLogs,
          draft: remote.draft || prev.draft,
        }));
        setDbStatus('synced');
      } catch (err) {
        if (activeUidRef.current !== user.uid) return;
        setDbStatus('error');
        setDbError(err instanceof Error ? err.message : 'Failed to sync with Firestore.');
      }
    });

    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!firebaseUser) {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      } catch {
        // Ignore storage quota issues
      }
    }
  }, [state, firebaseUser]);

  const runFirestoreMutation = (op: () => Promise<void>) => {
    if (!firebaseUser) return;
    setDbStatus('syncing');
    op()
      .then(() => {
        setDbStatus('synced');
        setDbError(null);
      })
      .catch((err) => {
        setDbStatus('error');
        setDbError(err instanceof Error ? err.message : 'Firestore write failed.');
      });
  };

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
    if (firebaseUser) {
      const uid = firebaseUser.uid;
      runFirestoreMutation(() => persistWorkDraft(uid, draft));
    }
  };

  const submitWorkCompletion = (draftToSubmit: WorkCompletionDraft) => {
    const client = CLIENTS.find((c) => c.name === draftToSubmit.clientName) || CLIENTS[0];
    const cleanRef = draftToSubmit.projectRef.trim() || `PRJ-2026-0${53 + state.requests.length}`;
    const exists = state.requests.some((r) => r.id === cleanRef);
    const projectId = exists ? `${cleanRef}-R${state.requests.length + 1}` : cleanRef;

    const approvalLines = draftToSubmit.lines.map((line) => {
      const qty = line.pricingType === 'fixed' ? 1 : Number(line.qty) || 1;
      const clientUnitRate = Number(line.rate) || 0;
      const clientAmount = line.pricingType === 'fixed' ? clientUnitRate : qty * clientUnitRate;
      const hasExplicitUnitCost =
        typeof line.contractorUnitCost === 'number' && !Number.isNaN(line.contractorUnitCost);
      const contractorUnitCost = hasExplicitUnitCost
        ? Math.max(0, Number(line.contractorUnitCost) || 0)
        : Math.round((clientUnitRate * 0.6) * 100) / 100;
      const costAmount =
        line.pricingType === 'fixed' ? contractorUnitCost : Math.round(qty * contractorUnitCost * 100) / 100;

      return {
        id: line.id,
        description:
          line.pricingType === 'unit'
            ? `${line.description} (${qty}u)`
            : line.description || 'Deliverable Milestone',
        pricingModel: (line.pricingType === 'fixed' ? 'fixed_price' : 'per_unit') as
          | 'fixed_price'
          | 'per_unit',
        quantity: qty,
        clientUnitRate,
        contractorUnitCost,
        clientAmount,
        costAmount,
      };
    });

    const newReq: ApprovalRequest = {
      id: projectId,
      clientName: client.name,
      billingEmail: client.billingEmail,
      requesterName: firebaseUser?.displayName || 'Elena Rostova',
      requesterEmail: firebaseUser?.email || 'elena.rostova@finops.internal',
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

    if (firebaseUser) {
      const uid = firebaseUser.uid;
      runFirestoreMutation(() => persistSubmitWorkCompletion(uid, draftToSubmit, newReq, newLog));
    }

    return { projectId };
  };

  const approveAndSyncRequest = async (requestId: string): Promise<ApproveSyncResult | null> => {
    const req = state.requests.find((r) => r.id === requestId);
    if (!req) return null;

    const contractor = state.contractors.find((c) => c.id === req.contractorId);
    const payoutHeld = contractor?.taxStatus === 'W-9 Missing';

    const billableTotal = req.lines.reduce((s, l) => s + l.clientAmount, 0);
    const costTotal = req.lines.reduce((s, l) => s + l.costAmount, 0);
    const marginPct =
      billableTotal > 0 ? (((billableTotal - costTotal) / billableTotal) * 100).toFixed(1) : '0.0';

    const clientMeta = CLIENTS.find((c) => c.name === req.clientName);
    const dueDate = computeDueDateLabel(clientMeta?.paymentTermsDays ?? 15);
    const issueDate = new Date().toLocaleDateString('en-US', {
      month: 'short',
      day: '2-digit',
      year: 'numeric',
    });

    const nextInvNum = 195 + state.invoices.length;
    const existingInv = state.invoices.find((i) => i.projectId === req.id);
    const invoiceId = existingInv ? existingInv.id : `INV-2026-0${nextInvNum}`;
    const pdfStoragePath = `invoices/${firebaseUser?.uid || 'local'}/${invoiceId}.pdf`;

    const newInvoice: InvoiceRecord = {
      id: invoiceId,
      projectId: req.id,
      clientName: req.clientName,
      billingEmail: req.billingEmail,
      dueDate,
      amount: billableTotal,
      contractorPayoutTotal: costTotal,
      status: 'awaiting',
      collectionStage: 'Reminders locked until proof',
      pdfFileName: `${invoiceId}.pdf`,
      pdfStoragePath,
      pdfSizeKb: 248,
      finaSyncStatus: existingInv?.finaSyncStatus || 'pending',
      sentVerified: false,
      reminderStage: 'none',
    };

    const ts = formatNowTimestamp();
    const baseTs = Date.now();
    const initialLogs: AuditLogEntry[] = [
      {
        id: `log-inv-${baseTs}`,
        timestamp: ts,
        eventId: `approve_${invoiceId.toLowerCase().replace(/[^a-z0-9]/g, '_')}`,
        entity: invoiceId,
        pipelineStep: `Approved Invoice Created (${formatCurrency(billableTotal)})`,
        glLedger: 'AR-1200',
        statusLabel: 'Awaiting Send',
        statusTone: 'info',
        kind: 'invoice',
        payloadSummary: `Created ${invoiceId}.pdf (Due ${dueDate}) for ${req.clientName}`,
      },
      {
        id: `log-claude-${baseTs + 1}`,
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
        id: `log-pay-${baseTs + 2}`,
        timestamp: ts,
        eventId: `payout_${req.contractorId}_${req.id.toLowerCase().replace(/[^a-z0-9]/g, '_')}`,
        entity: req.id,
        pipelineStep: `Contractor Payout (${formatCurrency(costTotal)})`,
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
      auditLogs: [...initialLogs, ...prev.auditLogs],
    }));

    if (!firebaseUser) {
      return {
        invoiceId,
        payoutHeld,
        finaSyncStatus: 'pending',
        finaErrorLog: 'Sign in with Google to run server-side Fina Money API & Resend dispatch.',
        requesterEmailSent: false,
        requesterEmailReason: 'Local preview mode.',
      };
    }

    const uid = firebaseUser.uid;
    try {
      setDbStatus('syncing');
      await persistApproveAndSync(uid, requestId, existingInv ? null : newInvoice, initialLogs);

      const idToken = await firebaseUser.getIdToken();
      const apiRes = await fetch('/api/invoices/approve-sync', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          invoiceId,
          projectId: req.id,
          clientName: req.clientName,
          billingEmail: req.billingEmail,
          requesterEmail: req.requesterEmail || firebaseUser.email,
          issueDate,
          dueDate,
          amount: billableTotal,
          alreadySynced: existingInv?.finaSyncStatus === 'synced',
          lines: req.lines.map((l) => ({
            description: l.description,
            clientAmount: l.clientAmount,
          })),
        }),
      });

      const apiData = (await apiRes.json()) as {
        finaSyncStatus?: FinaSyncState;
        finaErrorLog?: string;
        pdfStoragePath?: string;
        pdfSizeKb?: number;
        requesterEmailSent?: boolean;
        requesterEmailReason?: string;
        error?: string;
      };

      const resolvedFinaStatus: FinaSyncState = apiData.finaSyncStatus || (apiRes.ok ? 'pending' : 'failed');
      const resolvedErrorLog = apiData.finaErrorLog || apiData.error || '';

      const syncLog: AuditLogEntry = {
        id: `log-fina-${Date.now()}`,
        timestamp: formatNowTimestamp(),
        eventId: `fina_api_${invoiceId.toLowerCase().replace(/[^a-z0-9]/g, '_')}`,
        entity: invoiceId,
        pipelineStep: `Fina REST /customers & /invoices`,
        glLedger: 'AR-1200',
        statusLabel:
          resolvedFinaStatus === 'synced'
            ? 'Synced'
            : resolvedFinaStatus === 'failed'
            ? 'Fina Failed'
            : 'Pending Secret',
        statusTone:
          resolvedFinaStatus === 'synced'
            ? 'success'
            : resolvedFinaStatus === 'failed'
            ? 'error'
            : 'warning',
        kind: 'invoice',
        payloadSummary:
          resolvedErrorLog ||
          (apiData.requesterEmailSent
            ? `Synced to Fina Money & emailed PDF to ${req.requesterEmail || firebaseUser.email} via Resend`
            : `Synced to Fina Money`),
      };

      setState((prev) => ({
        ...prev,
        invoices: prev.invoices.map((inv) =>
          inv.id === invoiceId
            ? {
                ...inv,
                finaSyncStatus: resolvedFinaStatus,
                finaErrorLog: resolvedErrorLog || undefined,
                pdfStoragePath: apiData.pdfStoragePath || inv.pdfStoragePath,
                pdfSizeKb: apiData.pdfSizeKb || inv.pdfSizeKb,
              }
            : inv
        ),
        auditLogs: [syncLog, ...prev.auditLogs],
      }));

      await persistInvoiceFinaSyncUpdate(
        uid,
        invoiceId,
        {
          finaSyncStatus: resolvedFinaStatus,
          finaErrorLog: resolvedErrorLog,
        },
        syncLog
      );
      setDbStatus('synced');

      return {
        invoiceId,
        payoutHeld,
        finaSyncStatus: resolvedFinaStatus,
        finaErrorLog: resolvedErrorLog || undefined,
        requesterEmailSent: Boolean(apiData.requesterEmailSent),
        requesterEmailReason: apiData.requesterEmailReason,
      };
    } catch (err) {
      setDbStatus('error');
      const msg = err instanceof Error ? err.message : 'Approval server sync failed.';
      setDbError(msg);
      return {
        invoiceId,
        payoutHeld,
        finaSyncStatus: 'failed',
        finaErrorLog: msg,
        requesterEmailSent: false,
        requesterEmailReason: msg,
      };
    }
  };

  const retryFinaSync = async (invoiceId: string) => {
    const inv = state.invoices.find((i) => i.id === invoiceId);
    if (!inv) {
      return { finaSyncStatus: 'failed' as FinaSyncState, finaErrorLog: 'Invoice not found.' };
    }
    if (inv.finaSyncStatus === 'synced') {
      return { finaSyncStatus: 'synced' as FinaSyncState };
    }
    if (!firebaseUser) {
      return {
        finaSyncStatus: 'failed' as FinaSyncState,
        finaErrorLog: 'Sign in with Google to call server-side Fina Money sync.',
      };
    }

    const req = state.requests.find((r) => r.id === inv.projectId);
    const idToken = await firebaseUser.getIdToken();
    const res = await fetch('/api/invoices/approve-sync', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        invoiceId: inv.id,
        projectId: inv.projectId,
        clientName: inv.clientName,
        billingEmail: inv.billingEmail,
        requesterEmail: req?.requesterEmail || firebaseUser.email,
        issueDate: new Date().toLocaleDateString('en-US', {
          month: 'short',
          day: '2-digit',
          year: 'numeric',
        }),
        dueDate: inv.dueDate,
        amount: inv.amount,
        alreadySynced: false,
        lines: req?.lines.map((l) => ({ description: l.description, clientAmount: l.clientAmount })) || [],
      }),
    });

    const data = (await res.json()) as {
      finaSyncStatus?: FinaSyncState;
      finaErrorLog?: string;
      error?: string;
    };
    const nextStatus: FinaSyncState = data.finaSyncStatus || (res.ok ? 'pending' : 'failed');
    const nextLogText = data.finaErrorLog || data.error || '';

    const retryLog: AuditLogEntry = {
      id: `log-retry-${Date.now()}`,
      timestamp: formatNowTimestamp(),
      eventId: `fina_retry_${inv.id.toLowerCase().replace(/[^a-z0-9]/g, '_')}`,
      entity: inv.id,
      pipelineStep: `Fina Money Sync Retry`,
      glLedger: 'AR-1200',
      statusLabel: nextStatus === 'synced' ? 'Synced' : nextStatus === 'failed' ? 'Failed' : 'Pending',
      statusTone: nextStatus === 'synced' ? 'success' : nextStatus === 'failed' ? 'error' : 'warning',
      kind: 'invoice',
      payloadSummary: nextLogText || 'Idempotent retry succeeded in Fina Money',
    };

    setState((prev) => ({
      ...prev,
      invoices: prev.invoices.map((item) =>
        item.id === invoiceId
          ? {
              ...item,
              finaSyncStatus: nextStatus,
              finaErrorLog: nextLogText || undefined,
            }
          : item
      ),
      auditLogs: [retryLog, ...prev.auditLogs],
    }));

    const uid = firebaseUser.uid;
    runFirestoreMutation(() =>
      persistInvoiceFinaSyncUpdate(
        uid,
        invoiceId,
        { finaSyncStatus: nextStatus, finaErrorLog: nextLogText },
        retryLog
      )
    );

    return { finaSyncStatus: nextStatus, finaErrorLog: nextLogText || undefined };
  };

  const getInvoicePdfBlob = async (inv: InvoiceRecord): Promise<Blob> => {
    const req = state.requests.find((r) => r.id === inv.projectId);
    const res = await fetch('/api/invoices/pdf', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        invoiceId: inv.id,
        projectId: inv.projectId,
        clientName: inv.clientName,
        billingEmail: inv.billingEmail,
        issueDate: new Date().toLocaleDateString('en-US', {
          month: 'short',
          day: '2-digit',
          year: 'numeric',
        }),
        dueDate: inv.dueDate,
        amount: inv.amount,
        lines:
          req?.lines.map((l) => ({
            description: l.description,
            clientAmount: l.clientAmount,
          })) || [],
      }),
    });

    if (!res.ok) {
      throw new Error('Failed to generate invoice PDF.');
    }

    return await res.blob();
  };

  const downloadInvoicePdf = async (inv: InvoiceRecord) => {
    const blob = await getInvoicePdfBlob(inv);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = inv.pdfFileName || `${inv.id}.pdf`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const runCollectionsCronCheck = async (): Promise<CollectionsCronSummary> => {
    if (!firebaseUser) {
      throw new Error('Sign in with Google to authorize /api/cron/collections execution.');
    }
    const idToken = await firebaseUser.getIdToken();
    const res = await fetch('/api/cron/collections', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        invoices: state.invoices.map((inv) => ({
          id: inv.id,
          clientName: inv.clientName,
          billingEmail: inv.billingEmail,
          dueDate: inv.dueDate,
          amount: inv.amount,
          status: inv.status,
          sentVerified: Boolean(inv.sentVerified || inv.sentProof?.verified),
          sentConfirmedAt: inv.sentConfirmedAt,
          reminderStage: inv.reminderStage || 'none',
        })),
      }),
    });

    if (!res.ok) {
      const errBody = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errBody.error || 'Collections cron failed.');
    }

    const data = (await res.json()) as {
      evaluated: number;
      blockedAwaitingSend: number;
      skippedDuplicateStage: number;
      dueForReminder: number;
      sent: number;
      evaluatedAt: string;
      updates: Array<{
        invoiceId: string;
        targetStage: ReminderStageType;
        emailDispatched: boolean;
        reason?: string;
      }>;
    };

    const persistenceUpdates = data.updates.map((u) => {
      const isOverdue = u.targetStage === 'overdue_7d' || u.targetStage === 'overdue_15d';
      return {
        invoiceId: u.invoiceId,
        reminderStage: u.targetStage,
        lastReminderSentAt: data.evaluatedAt,
        collectionStage: stageLabelFromEnum(u.targetStage),
        status: (isOverdue ? 'overdue' : 'verified') as 'verified' | 'overdue',
      };
    });

    const cronLog: AuditLogEntry = {
      id: `log-cron-${Date.now()}`,
      timestamp: formatNowTimestamp(),
      eventId: `cron_collections_${Date.now()}`,
      entity: 'AR-COLLECTIONS',
      pipelineStep: `/api/cron/collections (${data.evaluated} evaluated)`,
      glLedger: 'AR-1200',
      statusLabel: `${data.sent} Sent`,
      statusTone: data.blockedAwaitingSend > 0 ? 'warning' : 'success',
      kind: 'invoice',
      payloadSummary: `Blocked ${data.blockedAwaitingSend} awaiting proof; skipped ${data.skippedDuplicateStage} duplicate stage(s); ${data.dueForReminder} stage transition(s).`,
    };

    if (persistenceUpdates.length > 0) {
      const updateMap = new Map(persistenceUpdates.map((u) => [u.invoiceId, u]));
      setState((prev) => ({
        ...prev,
        invoices: prev.invoices.map((inv) => {
          const u = updateMap.get(inv.id);
          return u
            ? {
                ...inv,
                reminderStage: u.reminderStage,
                lastReminderSentAt: u.lastReminderSentAt,
                collectionStage: u.collectionStage,
                status: u.status,
              }
            : inv;
        }),
        auditLogs: [cronLog, ...prev.auditLogs],
      }));
    } else {
      setState((prev) => ({
        ...prev,
        auditLogs: [cronLog, ...prev.auditLogs],
      }));
    }

    const uid = firebaseUser.uid;
    runFirestoreMutation(() =>
      persistInvoiceReminderUpdates(uid, persistenceUpdates, cronLog)
    );

    return {
      evaluated: data.evaluated,
      blockedAwaitingSend: data.blockedAwaitingSend,
      skippedDuplicateStage: data.skippedDuplicateStage,
      dueForReminder: data.dueForReminder,
      sent: data.sent,
      evaluatedAt: data.evaluatedAt,
    };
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

    if (firebaseUser) {
      const uid = firebaseUser.uid;
      runFirestoreMutation(() => persistRejectRequest(uid, requestId, cleanReason, newLog));
    }
  };

  const confirmInvoiceSent = (invoiceId: string, proof: SentProof, billingEmail: string) => {
    const inv = state.invoices.find((i) => i.id === invoiceId);
    const shouldUpdateInvoice = Boolean(inv && inv.status !== 'paid');
    const sentConfirmedAt = new Date().toISOString();
    const sentScreenshotPath = `screenshots/${firebaseUser?.uid || 'local'}/${invoiceId}/${proof.fileName}`;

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
              sentConfirmedAt,
              sentScreenshotPath,
              sentVerified: true,
              sentProof: { ...proof, verified: true },
            }
          : item
      ),
      auditLogs: [newLog, ...prev.auditLogs],
    }));

    if (firebaseUser) {
      const uid = firebaseUser.uid;
      runFirestoreMutation(() =>
        persistConfirmInvoiceSent(uid, invoiceId, billingEmail, proof, shouldUpdateInvoice, newLog, {
          sentConfirmedAt,
          sentScreenshotPath,
        })
      );
    }
  };

  const markInvoicePaid = (invoiceId: string) => {
    const inv = state.invoices.find((i) => i.id === invoiceId);
    if (!inv) return;

    const paidAt = 'Dec 10, 2026';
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
              paidAt,
            }
          : item
      ),
      auditLogs: [newLog, ...prev.auditLogs],
    }));

    if (firebaseUser) {
      const uid = firebaseUser.uid;
      runFirestoreMutation(() => persistMarkInvoicePaid(uid, invoiceId, paidAt, newLog));
    }
  };

  const uploadContractorTaxForm = (contractorId: string, fileName?: string) => {
    const contractor = state.contractors.find((c) => c.id === contractorId);
    if (!contractor) return;

    const heldAmount = contractor.pendingPayout;
    const resolvedFileName =
      fileName || `W9_${contractor.name.replace(/\s+/g, '_')}_2026.pdf`;
    const newTaxStatus =
      contractor.classification === 'US 1099' ? 'W-9 Verified' : 'W-8BEN Verified';
    const lastVerified = 'Dec 10, 2026';
    const tinLast4 = contractor.tinLast4 === 'Pending' ? '6104' : contractor.tinLast4;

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
      payloadSummary: `${resolvedFileName} verified in Fina Money`,
    };

    setState((prev) => ({
      ...prev,
      contractors: prev.contractors.map((c) =>
        c.id === contractorId
          ? {
              ...c,
              taxStatus: newTaxStatus,
              lastVerified,
              tinLast4,
              taxFormFileName: resolvedFileName,
            }
          : c
      ),
      auditLogs: [newLog, ...prev.auditLogs],
    }));

    if (firebaseUser) {
      const uid = firebaseUser.uid;
      runFirestoreMutation(() =>
        persistUploadContractorTaxForm(
          uid,
          contractorId,
          {
            taxStatus: newTaxStatus,
            lastVerified,
            tinLast4,
            taxFormFileName: resolvedFileName,
          },
          newLog
        )
      );
    }
  };

  const importAccountingRecords = (params: {
    source: 'quickbooks' | 'xero';
    invoices?: InvoiceRecord[];
    contractors?: Contractor[];
    requests?: ApprovalRequest[];
  }) => {
    const existingInvIds = new Set(state.invoices.map((i) => i.id));
    const existingConIds = new Set(state.contractors.map((c) => c.id));
    const existingReqIds = new Set(state.requests.map((r) => r.id));

    const newInvoices = (params.invoices || []).filter((i) => !existingInvIds.has(i.id));
    const newContractors = (params.contractors || []).filter((c) => !existingConIds.has(c.id));
    const newRequests = (params.requests || []).filter((r) => !existingReqIds.has(r.id));

    const totalRequested =
      (params.invoices?.length || 0) +
      (params.contractors?.length || 0) +
      (params.requests?.length || 0);
    const importedCount = newInvoices.length + newContractors.length + newRequests.length;
    const skippedDuplicates = totalRequested - importedCount;

    if (importedCount === 0) {
      return { importedCount: 0, skippedDuplicates };
    }

    const sourceLabel = params.source === 'xero' ? 'Xero' : 'QuickBooks';
    const newLog: AuditLogEntry = {
      id: `log-csv-${Date.now()}`,
      timestamp: formatNowTimestamp(),
      eventId: `${params.source}_csv_import_${Date.now()}`,
      entity: `${sourceLabel} CSV (${importedCount})`,
      pipelineStep: `Imported ${importedCount} record(s) from ${sourceLabel} CSV`,
      glLedger: newInvoices.length > 0 ? 'AR-1200' : newContractors.length > 0 ? 'AP-2100' : '4100-SVC',
      statusLabel: 'Imported',
      statusTone: 'success',
      kind: newContractors.length > 0 ? 'payout' : 'invoice',
      payloadSummary: `${newInvoices.length} invoice(s), ${newContractors.length} contractor(s), ${newRequests.length} approval request(s)`,
    };

    setState((prev) => ({
      ...prev,
      invoices: [...newInvoices, ...prev.invoices],
      contractors: [...newContractors, ...prev.contractors],
      requests: [...newRequests, ...prev.requests],
      auditLogs: [newLog, ...prev.auditLogs],
    }));

    if (firebaseUser) {
      const uid = firebaseUser.uid;
      runFirestoreMutation(() =>
        persistBulkAccountingImport(uid, {
          invoices: newInvoices,
          contractors: newContractors,
          requests: newRequests,
          auditLog: newLog,
        })
      );
    }

    return { importedCount, skippedDuplicates };
  };

  const resetDemoState = () => {
    const fresh = getInitialSeed();
    setState(fresh);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(fresh));
    } catch {
      // Ignore
    }
    if (firebaseUser) {
      const currentUser = firebaseUser;
      runFirestoreMutation(() => resetWorkspaceInFirestore(currentUser, fresh));
    }
  };

  return (
    <FinOpsContext.Provider
      value={{
        portalRole,
        setPortalRole,
        activeTab,
        setActiveTab,
        firebaseUser,
        authReady,
        dbStatus,
        dbError,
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
        retryFinaSync,
        getInvoicePdfBlob,
        downloadInvoicePdf,
        runCollectionsCronCheck,
        rejectRequest,
        confirmInvoiceSent,
        markInvoicePaid,
        uploadContractorTaxForm,
        importAccountingRecords,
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
