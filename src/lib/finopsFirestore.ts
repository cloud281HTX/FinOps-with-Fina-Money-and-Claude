import type { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type {
  ApprovalRequest,
  AuditLogEntry,
  ChatMessageItem,
  ChatSessionMeta,
  Contractor,
  FinOpsChatRole,
  GeminiChatModel,
  InvoiceRecord,
  SentProof,
  WorkCompletionDraft,
} from '../types/finops';
import { db, handleFirestoreError, OperationType } from './firebase';

function safeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return cleaned.length > 0 ? cleaned : `id_${Date.now()}`;
}

function clamp(val: string | undefined, maxLen: number, fallback = ''): string {
  const str = typeof val === 'string' ? val : fallback;
  return str.slice(0, maxLen);
}

function clampNonEmpty(val: string | undefined, maxLen: number, fallback: string): string {
  const trimmed = (typeof val === 'string' ? val : '').trim();
  if (!trimmed) return fallback.slice(0, maxLen);
  return trimmed.slice(0, maxLen);
}

function toContractorDoc(ownerId: string, c: Contractor) {
  const id = safeId(c.id);
  const payload: Record<string, unknown> = {
    ownerId,
    id,
    name: clampNonEmpty(c.name, 120, 'Contractor'),
    email: clampNonEmpty(c.email, 254, 'contractor@example.com'),
    classification:
      c.classification === 'Foreign Contractor' ? 'Foreign Contractor' : 'US 1099',
    taxStatus:
      c.taxStatus === 'W-9 Verified' || c.taxStatus === 'W-8BEN Verified'
        ? c.taxStatus
        : 'W-9 Missing',
    lastVerified: clampNonEmpty(c.lastVerified, 40, '—'),
    pendingPayout: Math.min(Math.max(Number(c.pendingPayout) || 0, 0), 10000000),
    tinLast4: clampNonEmpty(c.tinLast4, 24, 'Pending'),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (c.taxFormFileName && c.taxFormFileName.trim()) {
    payload.taxFormFileName = clamp(c.taxFormFileName.trim(), 180);
  }
  return payload;
}

function toApprovalRequestDoc(ownerId: string, req: ApprovalRequest) {
  const id = safeId(req.id);
  const lines = (req.lines.length > 0 ? req.lines : [
    { id: 'line-1', description: 'Deliverable Milestone', clientAmount: 0, costAmount: 0 },
  ])
    .slice(0, 20)
    .map((l) => {
      const entry: Record<string, unknown> = {
        id: safeId(l.id || 'line'),
        description: clampNonEmpty(l.description, 200, 'Deliverable Milestone'),
        clientAmount: Math.min(Math.max(Number(l.clientAmount) || 0, 0), 10000000),
        costAmount: Math.min(Math.max(Number(l.costAmount) || 0, 0), 10000000),
      };
      if (l.pricingModel) entry.pricingModel = l.pricingModel === 'fixed_price' ? 'fixed_price' : 'per_unit';
      if (typeof l.quantity === 'number') entry.quantity = Math.min(Math.max(l.quantity, 0), 100000);
      if (typeof l.clientUnitRate === 'number') entry.clientUnitRate = Math.min(Math.max(l.clientUnitRate, 0), 10000000);
      if (typeof l.contractorUnitCost === 'number') entry.contractorUnitCost = Math.min(Math.max(l.contractorUnitCost, 0), 10000000);
      return entry;
    });

  const payload: Record<string, unknown> = {
    ownerId,
    id,
    clientName: clampNonEmpty(req.clientName, 140, 'Client'),
    billingEmail: clampNonEmpty(req.billingEmail, 254, 'ap@example.com'),
    requesterName: clampNonEmpty(req.requesterName, 120, 'Delivery Ops'),
    contractorId: safeId(req.contractorId),
    completionDate: clampNonEmpty(req.completionDate, 32, '2026-12-10'),
    proofUrl: clamp(req.proofUrl, 500),
    deliverableFileName: clamp(req.deliverableFileName, 200),
    notes: clamp(req.notes, 2000),
    status:
      req.status === 'approved' || req.status === 'rejected'
        ? req.status
        : 'pending_approval',
    finaSyncStatus:
      req.finaSyncStatus === 'Synced to Fina' || req.finaSyncStatus === 'Rejected'
        ? req.finaSyncStatus
        : 'Pending Sync',
    lines,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (req.requesterEmail && req.requesterEmail.trim()) {
    payload.requesterEmail = clamp(req.requesterEmail.trim(), 254);
  }
  if (req.rejectionReason && req.rejectionReason.trim()) {
    payload.rejectionReason = clamp(req.rejectionReason.trim(), 500);
  }
  return payload;
}

function toSentProofMap(proof: SentProof) {
  return {
    fileName: clampNonEmpty(proof.fileName, 200, 'sent_proof.png'),
    recipient: clampNonEmpty(proof.recipient, 254, 'ap@example.com'),
    timestamp: clampNonEmpty(proof.timestamp, 60, 'Dec 10'),
    attachment: clampNonEmpty(proof.attachment, 200, 'invoice.pdf'),
    verified: Boolean(proof.verified),
  };
}

function toInvoiceDoc(ownerId: string, inv: InvoiceRecord) {
  const id = safeId(inv.id);
  const payload: Record<string, unknown> = {
    ownerId,
    id,
    projectId: safeId(inv.projectId),
    clientName: clampNonEmpty(inv.clientName, 140, 'Client'),
    billingEmail: clampNonEmpty(inv.billingEmail, 254, 'ap@example.com'),
    dueDate: clampNonEmpty(inv.dueDate, 40, 'Dec 25, 2026'),
    amount: Math.min(Math.max(Number(inv.amount) || 0, 0), 10000000),
    status:
      inv.status === 'verified' || inv.status === 'paid' || inv.status === 'overdue'
        ? inv.status
        : 'awaiting',
    collectionStage: clampNonEmpty(inv.collectionStage, 80, 'Reminders locked until proof'),
    pdfFileName: clampNonEmpty(inv.pdfFileName, 180, `${id}.pdf`),
    pdfSizeKb: Math.min(Math.max(Number(inv.pdfSizeKb) || 1, 1), 50000),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (typeof inv.contractorPayoutTotal === 'number') {
    payload.contractorPayoutTotal = Math.min(Math.max(inv.contractorPayoutTotal, 0), 10000000);
  }
  if (inv.pdfStoragePath && inv.pdfStoragePath.trim()) {
    payload.pdfStoragePath = clamp(inv.pdfStoragePath.trim(), 250);
  }
  if (
    inv.finaSyncStatus === 'pending' ||
    inv.finaSyncStatus === 'synced' ||
    inv.finaSyncStatus === 'failed'
  ) {
    payload.finaSyncStatus = inv.finaSyncStatus;
  }
  if (typeof inv.finaErrorLog === 'string') {
    payload.finaErrorLog = clamp(inv.finaErrorLog, 1000);
  }
  if (inv.sentProof) {
    payload.sentProof = toSentProofMap(inv.sentProof);
  }
  if (inv.sentConfirmedAt && inv.sentConfirmedAt.trim()) {
    payload.sentConfirmedAt = clamp(inv.sentConfirmedAt.trim(), 60);
  }
  if (inv.sentScreenshotPath && inv.sentScreenshotPath.trim()) {
    payload.sentScreenshotPath = clamp(inv.sentScreenshotPath.trim(), 250);
  }
  if (typeof inv.sentVerified === 'boolean') {
    payload.sentVerified = inv.sentVerified;
  }
  if (
    inv.reminderStage === 'none' ||
    inv.reminderStage === 'upcoming_3d' ||
    inv.reminderStage === 'due_today' ||
    inv.reminderStage === 'overdue_7d' ||
    inv.reminderStage === 'overdue_15d'
  ) {
    payload.reminderStage = inv.reminderStage;
  }
  if (inv.lastReminderSentAt && inv.lastReminderSentAt.trim()) {
    payload.lastReminderSentAt = clamp(inv.lastReminderSentAt.trim(), 60);
  }
  if (inv.paidAt && inv.paidAt.trim()) {
    payload.paidAt = clamp(inv.paidAt.trim(), 40);
  }
  return payload;
}

function toAuditLogDoc(ownerId: string, log: AuditLogEntry) {
  const id = safeId(log.id);
  const payload: Record<string, unknown> = {
    ownerId,
    id,
    timestamp: clampNonEmpty(log.timestamp, 40, 'Dec 10'),
    eventId: clampNonEmpty(log.eventId, 140, id),
    entity: clampNonEmpty(log.entity, 140, 'FINOPS'),
    pipelineStep: clampNonEmpty(log.pipelineStep, 280, 'Sync event'),
    glLedger: clampNonEmpty(log.glLedger, 60, 'AR-1200'),
    statusLabel: clampNonEmpty(log.statusLabel, 60, 'Synced'),
    statusTone:
      log.statusTone === 'success' ||
      log.statusTone === 'warning' ||
      log.statusTone === 'error'
        ? log.statusTone
        : 'info',
    kind:
      log.kind === 'invoice' ||
      log.kind === 'payout' ||
      log.kind === 'settled'
        ? log.kind
        : 'claude',
    createdAt: serverTimestamp(),
  };
  if (log.payloadSummary && log.payloadSummary.trim()) {
    payload.payloadSummary = clamp(log.payloadSummary.trim(), 400);
  }
  return payload;
}

function toWorkDraftDoc(ownerId: string, draft: WorkCompletionDraft) {
  return {
    ownerId,
    requestId: clamp(draft.requestId, 128),
    clientName: clamp(draft.clientName, 140),
    projectRef: clamp(draft.projectRef, 128),
    completionDate: clamp(draft.completionDate, 32),
    contractorId: clamp(draft.contractorId, 128),
    proofUrl: clamp(draft.proofUrl, 500),
    deliverableFileName: clamp(draft.deliverableFileName, 200),
    deliverableFileMeta: clamp(draft.deliverableFileMeta, 120),
    notes: clamp(draft.notes, 2000),
    lines: draft.lines.slice(0, 20).map((l) => {
      const lineDoc: Record<string, unknown> = {
        id: safeId(l.id || 'wcl'),
        description: clamp(l.description, 200),
        pricingType: l.pricingType === 'unit' ? 'unit' : 'fixed',
        qty: Math.min(Math.max(Number(l.qty) || 0, 0), 100000),
        rate: Math.min(Math.max(Number(l.rate) || 0, 0), 10000000),
      };
      if (typeof l.contractorUnitCost === 'number') {
        lineDoc.contractorUnitCost = Math.min(Math.max(Number(l.contractorUnitCost) || 0, 0), 10000000);
      }
      return lineDoc;
    }),
    updatedAt: serverTimestamp(),
  };
}

export async function ensureUserWorkspaceSeeded(
  user: User,
  seedData: {
    contractors: Contractor[];
    requests: ApprovalRequest[];
    invoices: InvoiceRecord[];
    auditLogs: AuditLogEntry[];
    draft: WorkCompletionDraft;
  }
): Promise<boolean> {
  const uid = user.uid;
  const initPath = `users/${uid}/workspaceMeta/init`;
  const initRef = doc(db, 'users', uid, 'workspaceMeta', 'init');

  try {
    const existingInit = await getDoc(initRef);
    if (existingInit.exists()) {
      return false;
    }

    const batch = writeBatch(db);
    const displayName = clampNonEmpty(
      user.displayName || user.email?.split('@')[0] || 'Finance Ops Lead',
      120,
      'Finance Ops Lead'
    );
    const email = clampNonEmpty(user.email || 'user@example.com', 254, 'user@example.com');

    batch.set(doc(db, 'users', uid), {
      ownerId: uid,
      displayName,
      role: 'Finance Ops Lead',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'users', uid, 'private', 'profile'), {
      ownerId: uid,
      email,
      displayName,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(initRef, {
      ownerId: uid,
      seeded: true,
      version: 1,
      createdAt: serverTimestamp(),
    });

    seedData.contractors.forEach((c) => {
      const id = safeId(c.id);
      batch.set(doc(db, 'users', uid, 'contractors', id), toContractorDoc(uid, c));
    });

    seedData.requests.forEach((r) => {
      const id = safeId(r.id);
      batch.set(doc(db, 'users', uid, 'requests', id), toApprovalRequestDoc(uid, r));
    });

    seedData.invoices.forEach((inv) => {
      const id = safeId(inv.id);
      batch.set(doc(db, 'users', uid, 'invoices', id), toInvoiceDoc(uid, inv));
    });

    seedData.auditLogs.forEach((log) => {
      const id = safeId(log.id);
      batch.set(doc(db, 'users', uid, 'auditLogs', id), toAuditLogDoc(uid, log));
    });

    batch.set(
      doc(db, 'users', uid, 'workDrafts', 'current'),
      toWorkDraftDoc(uid, seedData.draft)
    );

    await batch.commit();
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, initPath);
  }
}

export async function loadWorkspaceFromFirestore(uid: string): Promise<{
  contractors: Contractor[];
  requests: ApprovalRequest[];
  invoices: InvoiceRecord[];
  auditLogs: AuditLogEntry[];
  draft: WorkCompletionDraft | null;
}> {
  const basePath = `users/${uid}`;
  try {
    const [contractorsSnap, requestsSnap, invoicesSnap, logsSnap, draftSnap] =
      await Promise.all([
        getDocs(
          query(
            collection(db, 'users', uid, 'contractors'),
            where('ownerId', '==', uid),
            limit(50)
          )
        ),
        getDocs(
          query(
            collection(db, 'users', uid, 'requests'),
            where('ownerId', '==', uid),
            orderBy('createdAt', 'desc'),
            limit(50)
          )
        ),
        getDocs(
          query(
            collection(db, 'users', uid, 'invoices'),
            where('ownerId', '==', uid),
            orderBy('createdAt', 'desc'),
            limit(50)
          )
        ),
        getDocs(
          query(
            collection(db, 'users', uid, 'auditLogs'),
            where('ownerId', '==', uid),
            orderBy('createdAt', 'desc'),
            limit(50)
          )
        ),
        getDoc(doc(db, 'users', uid, 'workDrafts', 'current')),
      ]);

    const contractors = contractorsSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: data.id,
        name: data.name,
        email: data.email,
        classification: data.classification,
        taxStatus: data.taxStatus,
        lastVerified: data.lastVerified,
        pendingPayout: Number(data.pendingPayout) || 0,
        tinLast4: data.tinLast4,
        taxFormFileName: data.taxFormFileName,
      } as Contractor;
    });

    const requests = requestsSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: data.id,
        clientName: data.clientName,
        billingEmail: data.billingEmail,
        requesterName: data.requesterName,
        requesterEmail: data.requesterEmail,
        contractorId: data.contractorId,
        completionDate: data.completionDate,
        proofUrl: data.proofUrl,
        deliverableFileName: data.deliverableFileName,
        notes: data.notes,
        status: data.status,
        finaSyncStatus: data.finaSyncStatus,
        rejectionReason: data.rejectionReason,
        lines: Array.isArray(data.lines) ? data.lines : [],
      } as ApprovalRequest;
    });

    const invoices = invoicesSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: data.id,
        projectId: data.projectId,
        clientName: data.clientName,
        billingEmail: data.billingEmail,
        dueDate: data.dueDate,
        amount: Number(data.amount) || 0,
        contractorPayoutTotal:
          typeof data.contractorPayoutTotal === 'number'
            ? data.contractorPayoutTotal
            : undefined,
        status: data.status,
        collectionStage: data.collectionStage,
        pdfFileName: data.pdfFileName,
        pdfStoragePath: data.pdfStoragePath,
        pdfSizeKb: Number(data.pdfSizeKb) || 1,
        finaSyncStatus: data.finaSyncStatus,
        finaErrorLog: data.finaErrorLog,
        sentProof: data.sentProof,
        sentConfirmedAt: data.sentConfirmedAt,
        sentScreenshotPath: data.sentScreenshotPath,
        sentVerified: typeof data.sentVerified === 'boolean' ? data.sentVerified : undefined,
        reminderStage: data.reminderStage,
        lastReminderSentAt: data.lastReminderSentAt,
        paidAt: data.paidAt,
      } as InvoiceRecord;
    });

    const auditLogs = logsSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: data.id,
        timestamp: data.timestamp,
        eventId: data.eventId,
        entity: data.entity,
        pipelineStep: data.pipelineStep,
        glLedger: data.glLedger,
        statusLabel: data.statusLabel,
        statusTone: data.statusTone,
        kind: data.kind,
        payloadSummary: data.payloadSummary,
      } as AuditLogEntry;
    });

    const draft = draftSnap.exists()
      ? ({
          requestId: draftSnap.data().requestId,
          clientName: draftSnap.data().clientName,
          projectRef: draftSnap.data().projectRef,
          completionDate: draftSnap.data().completionDate,
          contractorId: draftSnap.data().contractorId,
          proofUrl: draftSnap.data().proofUrl,
          deliverableFileName: draftSnap.data().deliverableFileName,
          deliverableFileMeta: draftSnap.data().deliverableFileMeta,
          notes: draftSnap.data().notes,
          lines: Array.isArray(draftSnap.data().lines) ? draftSnap.data().lines : [],
        } as WorkCompletionDraft)
      : null;

    return { contractors, requests, invoices, auditLogs, draft };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, basePath);
  }
}

export async function persistWorkDraft(
  uid: string,
  draft: WorkCompletionDraft
): Promise<void> {
  const path = `users/${uid}/workDrafts/current`;
  try {
    await setDoc(doc(db, 'users', uid, 'workDrafts', 'current'), toWorkDraftDoc(uid, draft));
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function persistSubmitWorkCompletion(
  uid: string,
  draft: WorkCompletionDraft,
  newReq: ApprovalRequest,
  newLog: AuditLogEntry
): Promise<void> {
  const path = `users/${uid}/requests/${safeId(newReq.id)}`;
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'users', uid, 'workDrafts', 'current'), toWorkDraftDoc(uid, draft));
    batch.set(doc(db, 'users', uid, 'requests', safeId(newReq.id)), toApprovalRequestDoc(uid, newReq));
    batch.set(doc(db, 'users', uid, 'auditLogs', safeId(newLog.id)), toAuditLogDoc(uid, newLog));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function persistApproveAndSync(
  uid: string,
  requestId: string,
  newInvoice: InvoiceRecord | null,
  newLogs: AuditLogEntry[]
): Promise<void> {
  const safeReqId = safeId(requestId);
  const path = `users/${uid}/requests/${safeReqId}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', uid, 'requests', safeReqId), {
      status: 'approved',
      finaSyncStatus: 'Synced to Fina',
      updatedAt: serverTimestamp(),
    });
    if (newInvoice) {
      const invId = safeId(newInvoice.id);
      batch.set(doc(db, 'users', uid, 'invoices', invId), toInvoiceDoc(uid, newInvoice));
    }
    newLogs.forEach((log) => {
      batch.set(doc(db, 'users', uid, 'auditLogs', safeId(log.id)), toAuditLogDoc(uid, log));
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function persistRejectRequest(
  uid: string,
  requestId: string,
  reason: string,
  newLog: AuditLogEntry
): Promise<void> {
  const safeReqId = safeId(requestId);
  const path = `users/${uid}/requests/${safeReqId}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', uid, 'requests', safeReqId), {
      status: 'rejected',
      finaSyncStatus: 'Rejected',
      rejectionReason: clamp(reason, 500),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'users', uid, 'auditLogs', safeId(newLog.id)), toAuditLogDoc(uid, newLog));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function persistConfirmInvoiceSent(
  uid: string,
  invoiceId: string,
  billingEmail: string,
  proof: SentProof,
  shouldUpdateInvoice: boolean,
  newLog: AuditLogEntry,
  meta?: {
    sentConfirmedAt: string;
    sentScreenshotPath: string;
  }
): Promise<void> {
  const safeInvId = safeId(invoiceId);
  const path = `users/${uid}/invoices/${safeInvId}`;
  try {
    const batch = writeBatch(db);
    if (shouldUpdateInvoice) {
      batch.update(doc(db, 'users', uid, 'invoices', safeInvId), {
        billingEmail: clampNonEmpty(billingEmail, 254, 'ap@example.com'),
        status: 'verified',
        collectionStage: 'T-3d Active',
        sentProof: toSentProofMap({ ...proof, verified: true }),
        sentConfirmedAt: clampNonEmpty(meta?.sentConfirmedAt || proof.timestamp, 60, 'Dec 10, 2026'),
        sentScreenshotPath: clampNonEmpty(
          meta?.sentScreenshotPath || proof.fileName,
          250,
          'sent_proof.png'
        ),
        sentVerified: true,
        updatedAt: serverTimestamp(),
      });
    }
    batch.set(doc(db, 'users', uid, 'auditLogs', safeId(newLog.id)), toAuditLogDoc(uid, newLog));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function persistInvoiceFinaSyncUpdate(
  uid: string,
  invoiceId: string,
  updates: {
    finaSyncStatus: 'pending' | 'synced' | 'failed';
    finaErrorLog?: string;
  },
  newLog?: AuditLogEntry
): Promise<void> {
  const safeInvId = safeId(invoiceId);
  const path = `users/${uid}/invoices/${safeInvId}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', uid, 'invoices', safeInvId), {
      finaSyncStatus: updates.finaSyncStatus,
      finaErrorLog: clamp(updates.finaErrorLog, 1000),
      updatedAt: serverTimestamp(),
    });
    if (newLog) {
      batch.set(doc(db, 'users', uid, 'auditLogs', safeId(newLog.id)), toAuditLogDoc(uid, newLog));
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function persistInvoiceReminderUpdates(
  uid: string,
  updates: Array<{
    invoiceId: string;
    reminderStage: 'none' | 'upcoming_3d' | 'due_today' | 'overdue_7d' | 'overdue_15d';
    lastReminderSentAt: string;
    collectionStage: string;
    status: 'verified' | 'overdue';
  }>,
  newLog?: AuditLogEntry
): Promise<void> {
  if (updates.length === 0 && !newLog) return;
  const path = `users/${uid}/invoices`;
  try {
    const batch = writeBatch(db);
    updates.forEach((u) => {
      const safeInvId = safeId(u.invoiceId);
      batch.update(doc(db, 'users', uid, 'invoices', safeInvId), {
        reminderStage: u.reminderStage,
        lastReminderSentAt: clampNonEmpty(u.lastReminderSentAt, 60, new Date().toISOString()),
        collectionStage: clampNonEmpty(u.collectionStage, 80, u.reminderStage),
        status: u.status,
        updatedAt: serverTimestamp(),
      });
    });
    if (newLog) {
      batch.set(doc(db, 'users', uid, 'auditLogs', safeId(newLog.id)), toAuditLogDoc(uid, newLog));
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function persistMarkInvoicePaid(
  uid: string,
  invoiceId: string,
  paidAt: string,
  newLog: AuditLogEntry
): Promise<void> {
  const safeInvId = safeId(invoiceId);
  const path = `users/${uid}/invoices/${safeInvId}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', uid, 'invoices', safeInvId), {
      status: 'paid',
      collectionStage: 'Settled in Fina Money',
      paidAt: clampNonEmpty(paidAt, 40, 'Dec 10, 2026'),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'users', uid, 'auditLogs', safeId(newLog.id)), toAuditLogDoc(uid, newLog));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function persistUploadContractorTaxForm(
  uid: string,
  contractorId: string,
  updates: {
    taxStatus: 'W-9 Verified' | 'W-8BEN Verified';
    lastVerified: string;
    tinLast4: string;
    taxFormFileName: string;
  },
  newLog: AuditLogEntry
): Promise<void> {
  const safeConId = safeId(contractorId);
  const path = `users/${uid}/contractors/${safeConId}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', uid, 'contractors', safeConId), {
      taxStatus: updates.taxStatus,
      lastVerified: clampNonEmpty(updates.lastVerified, 40, 'Dec 10, 2026'),
      tinLast4: clampNonEmpty(updates.tinLast4, 24, '6104'),
      taxFormFileName: clampNonEmpty(updates.taxFormFileName, 180, 'W9_Verified.pdf'),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'users', uid, 'auditLogs', safeId(newLog.id)), toAuditLogDoc(uid, newLog));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function resetWorkspaceInFirestore(
  user: User,
  seedData: {
    contractors: Contractor[];
    requests: ApprovalRequest[];
    invoices: InvoiceRecord[];
    auditLogs: AuditLogEntry[];
    draft: WorkCompletionDraft;
  }
): Promise<void> {
  const uid = user.uid;
  const path = `users/${uid}`;
  try {
    const [contractorsSnap, requestsSnap, invoicesSnap, logsSnap] = await Promise.all([
      getDocs(query(collection(db, 'users', uid, 'contractors'), where('ownerId', '==', uid), limit(50))),
      getDocs(query(collection(db, 'users', uid, 'requests'), where('ownerId', '==', uid), limit(50))),
      getDocs(query(collection(db, 'users', uid, 'invoices'), where('ownerId', '==', uid), limit(50))),
      getDocs(query(collection(db, 'users', uid, 'auditLogs'), where('ownerId', '==', uid), limit(50))),
    ]);

    const deleteBatch = writeBatch(db);
    contractorsSnap.docs.forEach((d) => deleteBatch.delete(d.ref));
    requestsSnap.docs.forEach((d) => deleteBatch.delete(d.ref));
    invoicesSnap.docs.forEach((d) => deleteBatch.delete(d.ref));
    logsSnap.docs.forEach((d) => deleteBatch.delete(d.ref));
    await deleteBatch.commit();

    const seedBatch = writeBatch(db);
    seedData.contractors.forEach((c) => {
      seedBatch.set(doc(db, 'users', uid, 'contractors', safeId(c.id)), toContractorDoc(uid, c));
    });
    seedData.requests.forEach((r) => {
      seedBatch.set(doc(db, 'users', uid, 'requests', safeId(r.id)), toApprovalRequestDoc(uid, r));
    });
    seedData.invoices.forEach((inv) => {
      seedBatch.set(doc(db, 'users', uid, 'invoices', safeId(inv.id)), toInvoiceDoc(uid, inv));
    });
    seedData.auditLogs.forEach((log) => {
      seedBatch.set(doc(db, 'users', uid, 'auditLogs', safeId(log.id)), toAuditLogDoc(uid, log));
    });
    seedBatch.set(doc(db, 'users', uid, 'workDrafts', 'current'), toWorkDraftDoc(uid, seedData.draft));
    await seedBatch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function persistBulkAccountingImport(
  uid: string,
  payload: {
    invoices: InvoiceRecord[];
    contractors: Contractor[];
    requests: ApprovalRequest[];
    auditLog: AuditLogEntry;
  }
): Promise<void> {
  const path = `users/${uid}`;
  try {
    const batch = writeBatch(db);
    payload.contractors.forEach((c) => {
      batch.set(doc(db, 'users', uid, 'contractors', safeId(c.id)), toContractorDoc(uid, c));
    });
    payload.invoices.forEach((inv) => {
      batch.set(doc(db, 'users', uid, 'invoices', safeId(inv.id)), toInvoiceDoc(uid, inv));
    });
    payload.requests.forEach((req) => {
      batch.set(doc(db, 'users', uid, 'requests', safeId(req.id)), toApprovalRequestDoc(uid, req));
    });
    batch.set(
      doc(db, 'users', uid, 'auditLogs', safeId(payload.auditLog.id)),
      toAuditLogDoc(uid, payload.auditLog)
    );
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// --- Gemini Assistant Chat Persistence ---

export async function loadChatSessions(uid: string): Promise<ChatSessionMeta[]> {
  const path = `users/${uid}/chatSessions`;
  try {
    const snap = await getDocs(
      query(
        collection(db, 'users', uid, 'chatSessions'),
        where('ownerId', '==', uid),
        orderBy('updatedAt', 'desc'),
        limit(20)
      )
    );
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        title: data.title,
        model: data.model as GeminiChatModel,
        rolePreset: data.rolePreset as FinOpsChatRole,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function loadChatMessages(
  uid: string,
  sessionId: string
): Promise<ChatMessageItem[]> {
  const safeSess = safeId(sessionId);
  const path = `users/${uid}/chatSessions/${safeSess}/messages`;
  try {
    const snap = await getDocs(
      query(
        collection(db, 'users', uid, 'chatSessions', safeSess, 'messages'),
        where('ownerId', '==', uid),
        orderBy('createdAt', 'asc'),
        limit(50)
      )
    );
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        sessionId: data.sessionId,
        role: data.role,
        text: data.text,
        model: data.model as GeminiChatModel,
        timestampLabel: 'Saved',
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createChatSessionDoc(
  uid: string,
  session: ChatSessionMeta
): Promise<void> {
  const safeSess = safeId(session.id);
  const path = `users/${uid}/chatSessions/${safeSess}`;
  try {
    await setDoc(doc(db, 'users', uid, 'chatSessions', safeSess), {
      ownerId: uid,
      title: clampNonEmpty(session.title, 140, 'FinOps Conversation'),
      model: session.model,
      rolePreset: clampNonEmpty(session.rolePreset, 80, 'finops-copilot'),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateChatSessionMeta(
  uid: string,
  sessionId: string,
  updates: { title?: string; model: GeminiChatModel; rolePreset: FinOpsChatRole }
): Promise<void> {
  const safeSess = safeId(sessionId);
  const path = `users/${uid}/chatSessions/${safeSess}`;
  try {
    const payload: Record<string, unknown> = {
      model: updates.model,
      rolePreset: clampNonEmpty(updates.rolePreset, 80, 'finops-copilot'),
      updatedAt: serverTimestamp(),
    };
    if (updates.title) {
      payload.title = clampNonEmpty(updates.title, 140, 'FinOps Conversation');
    }
    await updateDoc(doc(db, 'users', uid, 'chatSessions', safeSess), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function appendChatMessages(
  uid: string,
  sessionId: string,
  messages: ChatMessageItem[],
  sessionMeta: { title: string; model: GeminiChatModel; rolePreset: FinOpsChatRole }
): Promise<void> {
  const safeSess = safeId(sessionId);
  const path = `users/${uid}/chatSessions/${safeSess}/messages`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', uid, 'chatSessions', safeSess), {
      title: clampNonEmpty(sessionMeta.title, 140, 'FinOps Conversation'),
      model: sessionMeta.model,
      rolePreset: clampNonEmpty(sessionMeta.rolePreset, 80, 'finops-copilot'),
      updatedAt: serverTimestamp(),
    });
    messages.forEach((msg) => {
      const msgId = safeId(msg.id);
      batch.set(doc(db, 'users', uid, 'chatSessions', safeSess, 'messages', msgId), {
        ownerId: uid,
        sessionId: safeSess,
        role: msg.role,
        text: clampNonEmpty(msg.text, 12000, ' '),
        model: msg.model,
        createdAt: serverTimestamp(),
      });
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
