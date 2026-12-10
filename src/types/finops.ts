export type PortalRole = 'admin' | 'requester';

export type PortalTab =
  | 'work-completion'
  | 'approval-queue'
  | 'invoices'
  | 'contractors'
  | 'audit-log'
  | 'gmail'
  | 'workspace'
  | 'assistant'
  | 'smart-match'
  | 'csv-import'
  | 'mcp-handoff';

export type GeminiChatModel =
  | 'gemini-4-carbon'
  | 'gemini-4-neon'
  | 'gemini-4-hydrogen'
  | 'gemini-3.5-flash-lite';

export type FinOpsChatRole =
  | 'margin-auditor'
  | 'collections-strategist'
  | 'compliance-advisor'
  | 'finops-copilot';

export interface ChatSessionMeta {
  id: string;
  title: string;
  model: GeminiChatModel;
  rolePreset: FinOpsChatRole;
  updatedLabel?: string;
}

export interface ChatMessageItem {
  id: string;
  sessionId: string;
  role: 'user' | 'model';
  text: string;
  model: GeminiChatModel;
  timestampLabel: string;
}

export interface ClientInfo {
  name: string;
  billingEmail: string;
  paymentTermsDays?: number;
}

export type ContractorClassification = 'US 1099' | 'Foreign Contractor';
export type TaxFormStatus = 'W-9 Missing' | 'W-9 Verified' | 'W-8BEN Verified';

export interface Contractor {
  id: string;
  name: string;
  email: string;
  classification: ContractorClassification;
  taxStatus: TaxFormStatus;
  lastVerified: string;
  pendingPayout: number;
  tinLast4: string;
  taxFormFileName?: string;
}

export interface ApprovalLineItem {
  id: string;
  description: string;
  pricingModel?: 'fixed_price' | 'per_unit';
  quantity?: number;
  clientUnitRate?: number;
  contractorUnitCost?: number;
  clientAmount: number;
  costAmount: number;
}

export type ApprovalStatus = 'pending_approval' | 'approved' | 'rejected';

export interface ApprovalRequest {
  id: string;
  clientName: string;
  billingEmail: string;
  requesterName: string;
  requesterEmail?: string;
  contractorId: string;
  completionDate: string;
  proofUrl: string;
  deliverableFileName: string;
  notes: string;
  status: ApprovalStatus;
  finaSyncStatus: 'Pending Sync' | 'Synced to Fina' | 'Rejected';
  rejectionReason?: string;
  lines: ApprovalLineItem[];
}

export type InvoiceStatus = 'awaiting' | 'verified' | 'paid' | 'overdue';
export type FinaSyncState = 'pending' | 'synced' | 'failed';
export type ReminderStageType =
  | 'none'
  | 'upcoming_3d'
  | 'due_today'
  | 'overdue_7d'
  | 'overdue_15d';

export interface SentProof {
  fileName: string;
  recipient: string;
  timestamp: string;
  attachment: string;
  verified: boolean;
  previewDataUrl?: string;
}

export interface InvoiceRecord {
  id: string;
  projectId: string;
  clientName: string;
  billingEmail: string;
  dueDate: string;
  amount: number;
  contractorPayoutTotal?: number;
  status: InvoiceStatus;
  collectionStage: string;
  pdfFileName: string;
  pdfStoragePath?: string;
  pdfSizeKb: number;
  finaSyncStatus?: FinaSyncState;
  finaErrorLog?: string;
  sentProof?: SentProof;
  sentConfirmedAt?: string;
  sentScreenshotPath?: string;
  sentVerified?: boolean;
  reminderStage?: ReminderStageType;
  lastReminderSentAt?: string;
  paidAt?: string;
}

export type AuditLogKind = 'invoice' | 'claude' | 'payout' | 'settled';

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  eventId: string;
  entity: string;
  pipelineStep: string;
  glLedger: string;
  statusLabel: string;
  statusTone: 'success' | 'info' | 'warning' | 'error';
  kind: AuditLogKind;
  payloadSummary?: string;
}

export interface WorkCompletionLineItem {
  id: string;
  description: string;
  pricingType: 'fixed' | 'unit';
  qty: number;
  rate: number;
  contractorUnitCost?: number;
}

export interface WorkCompletionDraft {
  requestId: string;
  clientName: string;
  projectRef: string;
  completionDate: string;
  contractorId: string;
  proofUrl: string;
  deliverableFileName: string;
  deliverableFileMeta: string;
  notes: string;
  lines: WorkCompletionLineItem[];
}
