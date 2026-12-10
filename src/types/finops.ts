export type PortalTab =
  | 'work-completion'
  | 'approval-queue'
  | 'invoices'
  | 'contractors'
  | 'audit-log';

export interface ClientInfo {
  name: string;
  billingEmail: string;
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
  clientAmount: number;
  costAmount: number;
}

export type ApprovalStatus = 'pending_approval' | 'approved' | 'rejected';

export interface ApprovalRequest {
  id: string;
  clientName: string;
  billingEmail: string;
  requesterName: string;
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
  status: InvoiceStatus;
  collectionStage: string;
  pdfFileName: string;
  pdfSizeKb: number;
  sentProof?: SentProof;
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
