import React, { useRef, useState } from 'react';
import {
  formatCurrency,
  type CollectionsCronSummary,
  useFinOps,
} from '../context/FinOpsContext';
import { useGmail } from '../context/GmailContext';
import type { GmailMessage } from '../lib/gmailApi';
import type { InvoiceRecord, InvoiceStatus } from '../types/finops';
import { GoogleSignInButton } from './GoogleSignInButton';

type FilterType = 'all' | InvoiceStatus;

const ALLOWED_PROOF_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
]);

function isSafeHttpUrl(url?: string): url is string {
  return Boolean(url && /^https?:\/\//i.test(url));
}

export const InvoicesCollectionsView: React.FC = () => {
  const {
    portalRole,
    invoices,
    confirmInvoiceSent,
    markInvoicePaid,
    retryFinaSync,
    getInvoicePdfBlob,
    downloadInvoicePdf,
    runCollectionsCronCheck,
  } = useFinOps();
  const {
    needsAuth,
    isLoggingIn,
    signInWithGoogle,
    fetchMessages,
    confirmAndSendEmail,
    confirmAndUploadDriveFile,
    confirmAndCreateSpreadsheet,
  } = useGmail();

  const isAdmin = portalRole === 'admin';
  const [filter, setFilter] = useState<FilterType>('all');
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [cronRunning, setCronRunning] = useState(false);
  const [cronResult, setCronResult] = useState<CollectionsCronSummary | null>(null);
  const [cronError, setCronError] = useState<string | null>(null);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [workspaceBusy, setWorkspaceBusy] = useState(false);
  const [workspaceStatus, setWorkspaceStatus] = useState<{
    text: string;
    url?: string;
  } | null>(null);

  // Modal state for "Confirm Invoice Sent"
  const [confirmTarget, setConfirmTarget] = useState<InvoiceRecord | null>(null);
  const [modalBillingEmail, setModalBillingEmail] = useState('');
  const [proofFileName, setProofFileName] = useState('');
  const [proofPreviewUrl, setProofPreviewUrl] = useState<string | undefined>(undefined);
  const [proofValidationError, setProofValidationError] = useState<string | null>(null);
  const [isVerified, setIsVerified] = useState(false);
  const [showPdfPreview, setShowPdfPreview] = useState(false);
  const [confirmBanner, setConfirmBanner] = useState<string | null>(null);

  // Gmail integration inside modals
  const [gmailSearching, setGmailSearching] = useState(false);
  const [gmailSending, setGmailSending] = useState(false);
  const [gmailMatches, setGmailMatches] = useState<GmailMessage[] | null>(null);
  const [gmailError, setGmailError] = useState<string | null>(null);
  const [reminderStatus, setReminderStatus] = useState<string | null>(null);

  // Modal state for "View Proof" / "Receipt"
  const [inspectTarget, setInspectTarget] = useState<InvoiceRecord | null>(null);

  const screenshotInputRef = useRef<HTMLInputElement>(null);

  const filteredInvoices = invoices.filter(
    (inv) => filter === 'all' || inv.status === filter
  );

  const openConfirmModal = (inv: InvoiceRecord) => {
    setConfirmTarget(inv);
    setModalBillingEmail(inv.billingEmail);
    setProofFileName('');
    setProofPreviewUrl(undefined);
    setProofValidationError(null);
    setIsVerified(false);
    setShowPdfPreview(false);
    setConfirmBanner(null);
    setGmailMatches(null);
    setGmailError(null);
  };

  const handleScreenshotFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!ALLOWED_PROOF_MIME_TYPES.has(file.type)) {
      setProofValidationError('Please upload a PNG, JPG, or WEBP screenshot image.');
      setIsVerified(false);
      return;
    }
    setProofValidationError(null);
    setProofFileName(file.name);
    setIsVerified(true);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setProofPreviewUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSearchGmailSent = async () => {
    if (!confirmTarget) return;
    setGmailSearching(true);
    setGmailError(null);
    try {
      const q = `${confirmTarget.id} OR to:${modalBillingEmail}`;
      const msgs = await fetchMessages({
        q,
        labelIds: ['SENT'],
        maxResults: 5,
      });
      setGmailMatches(msgs);
    } catch (err) {
      setGmailError(
        err instanceof Error ? err.message : 'Failed to search Gmail Sent Mail.'
      );
    } finally {
      setGmailSearching(false);
    }
  };

  const handleLinkGmailMatch = (msg: GmailMessage) => {
    if (!confirmTarget) return;
    setProofFileName(`gmail_msg_${msg.id}.eml`);
    setIsVerified(true);
    confirmInvoiceSent(
      confirmTarget.id,
      {
        fileName: `Gmail Sent (${msg.subject})`,
        recipient: modalBillingEmail,
        timestamp: msg.internalDateMs
          ? new Date(msg.internalDateMs).toLocaleString('en-US', {
              month: 'short',
              day: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
            })
          : 'Dec 10, 08:40',
        attachment: confirmTarget.pdfFileName,
        verified: true,
      },
      modalBillingEmail
    );
    setConfirmBanner(
      `Linked Gmail Sent message (${msg.id}). Automated collection reminders are now active.`
    );
  };

  const handleSendInvoiceViaGmail = async () => {
    if (!confirmTarget) return;
    setGmailSending(true);
    setGmailError(null);
    try {
      const res = await confirmAndSendEmail({
        to: modalBillingEmail,
        subject: `Invoice ${confirmTarget.id} — ${confirmTarget.clientName} (${formatCurrency(
          confirmTarget.amount
        )})`,
        body: [
          `Hello ${confirmTarget.clientName} Accounts Payable,`,
          '',
          `Please find attached invoice ${confirmTarget.id} for project ${confirmTarget.projectId}.`,
          `Amount Due: ${formatCurrency(confirmTarget.amount)}`,
          `Due Date: ${confirmTarget.dueDate}`,
          '',
          'Thank you,',
          'ai Book Keeper on Claude · Fina Money Billing',
        ].join('\n'),
        actionSummary: `Send invoice ${confirmTarget.id} (${formatCurrency(
          confirmTarget.amount
        )}) to ${modalBillingEmail} via Gmail and verify sent-proof.`,
      });
      if (res) {
        setProofFileName(`gmail_sent_${res.id}.eml`);
        setIsVerified(true);
        confirmInvoiceSent(
          confirmTarget.id,
          {
            fileName: `Gmail Dispatch (${res.id})`,
            recipient: modalBillingEmail,
            timestamp: 'Dec 10, Now',
            attachment: confirmTarget.pdfFileName,
            verified: true,
          },
          modalBillingEmail
        );
        setConfirmBanner(
          `Invoice sent via Gmail (${res.id}) and sent-proof verified. Automated reminders are now active.`
        );
      }
    } catch (err) {
      setGmailError(
        err instanceof Error ? err.message : 'Failed to send invoice via Gmail.'
      );
    } finally {
      setGmailSending(false);
    }
  };

  const handleSendCollectionReminder = async (inv: InvoiceRecord) => {
    setGmailError(null);
    setReminderStatus(null);
    try {
      const res = await confirmAndSendEmail({
        to: inv.billingEmail,
        subject: `[${inv.collectionStage}] Payment Reminder: Invoice ${inv.id} (${formatCurrency(
          inv.amount
        )})`,
        body: [
          `Hello ${inv.clientName} Accounts Payable,`,
          '',
          `This is a ${inv.collectionStage} reminder regarding invoice ${inv.id} (Project ${inv.projectId}).`,
          `Amount Due: ${formatCurrency(inv.amount)}`,
          `Original Due Date: ${inv.dueDate}`,
          '',
          'Please reply to confirm payment scheduling.',
          '',
          'Best regards,',
          'ai Book Keeper on Claude Collections',
        ].join('\n'),
        actionSummary: `Send ${inv.collectionStage} collection reminder for ${inv.id} to ${inv.billingEmail} via Gmail.`,
      });
      if (res) {
        setReminderStatus(`Collection reminder sent via Gmail (ID: ${res.id}).`);
      }
    } catch (err) {
      setGmailError(
        err instanceof Error ? err.message : 'Failed to send reminder.'
      );
    }
  };

  const handleDownloadInvoicePdf = async (inv: InvoiceRecord) => {
    setPdfError(null);
    try {
      await downloadInvoicePdf(inv);
    } catch (err) {
      setPdfError(err instanceof Error ? err.message : 'PDF download failed.');
    }
  };

  const handleSavePdfToDrive = async (inv: InvoiceRecord) => {
    setPdfError(null);
    setGmailError(null);
    setWorkspaceBusy(true);
    try {
      const pdfBlob = await getInvoicePdfBlob(inv);
      const fileName = inv.pdfFileName || `${inv.id}.pdf`;
      const uploaded = await confirmAndUploadDriveFile({
        name: fileName,
        mimeType: 'application/pdf',
        blob: pdfBlob,
        actionSummary: `Upload invoice PDF "${fileName}" (${formatCurrency(inv.amount)} for ${inv.clientName}) to your Google Drive.`,
      });
      if (uploaded) {
        setWorkspaceStatus({
          text: `Saved "${uploaded.name}" to Google Drive.`,
          url: uploaded.webViewLink,
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save PDF to Google Drive.';
      setPdfError(msg);
      setGmailError(msg);
    } finally {
      setWorkspaceBusy(false);
    }
  };

  const handleExportFilteredToSheets = async () => {
    setPdfError(null);
    setWorkspaceBusy(true);
    try {
      const rows = [
        [
          'Invoice ID',
          'Project Ref',
          'Client Name',
          'Billing Email',
          'Due Date',
          'Client Total',
          'Status',
          'Collection Stage',
          'Fina Sync',
        ],
        ...filteredInvoices.map((inv) => [
          inv.id,
          inv.projectId,
          inv.clientName,
          inv.billingEmail,
          inv.dueDate,
          inv.amount.toFixed(2),
          inv.status,
          inv.collectionStage,
          inv.finaSyncStatus || 'synced',
        ]),
      ];
      const title = `FinOps Invoices (${filter === 'all' ? 'All' : filter})`;
      const created = await confirmAndCreateSpreadsheet({
        title,
        sheetTitle: 'Invoices',
        rows,
        actionSummary: `Create Google Sheet "${title}" with ${filteredInvoices.length} invoice row(s).`,
      });
      if (created) {
        setWorkspaceStatus({
          text: `Exported ${filteredInvoices.length} invoice(s) to Google Sheet "${title}".`,
          url: created.spreadsheetUrl,
        });
      }
    } catch (err) {
      setPdfError(err instanceof Error ? err.message : 'Failed to export invoices to Google Sheets.');
    } finally {
      setWorkspaceBusy(false);
    }
  };

  const handleRunCron = async () => {
    setCronRunning(true);
    setCronError(null);
    try {
      const summary = await runCollectionsCronCheck();
      setCronResult(summary);
    } catch (err) {
      setCronError(err instanceof Error ? err.message : 'Collections cron execution failed.');
    } finally {
      setCronRunning(false);
    }
  };

  const handleRetryFinaSync = async (invoiceId: string) => {
    setRetryingId(invoiceId);
    setCronError(null);
    try {
      const res = await retryFinaSync(invoiceId);
      if (res.finaSyncStatus === 'failed' && res.finaErrorLog) {
        setCronError(`${invoiceId}: ${res.finaErrorLog}`);
      }
    } finally {
      setRetryingId(null);
    }
  };

  const handleConfirmSentAndUnlock = () => {
    if (!confirmTarget || !isVerified || !proofFileName) {
      setProofValidationError('Upload a PNG, JPG, or WEBP screenshot proof before confirming.');
      return;
    }
    setProofValidationError(null);
    confirmInvoiceSent(
      confirmTarget.id,
      {
        fileName: proofFileName,
        recipient: modalBillingEmail,
        timestamp: 'Dec 10, Now',
        attachment: confirmTarget.pdfFileName,
        verified: true,
        previewDataUrl: proofPreviewUrl,
      },
      modalBillingEmail
    );
    setConfirmBanner(
      'Sent-proof verified. Automated reminders (T-3d, Due Today, Overdue +7d, Overdue +15d) are now active.'
    );
  };

  const filterButtons: Array<{
    key: FilterType;
    label: string;
    pillClass: string;
  }> = [
    {
      key: 'all',
      label: `All Invoices (${invoices.length})`,
      pillClass: 'bg-light-primary text-light-on-primary',
    },
    {
      key: 'awaiting',
      label: 'Approved (Awaiting Send)',
      pillClass: 'bg-warning-container text-on-warning-container',
    },
    {
      key: 'verified',
      label: 'Sent Verified',
      pillClass: 'bg-info-container text-on-info-container',
    },
    {
      key: 'paid',
      label: 'Paid',
      pillClass: 'bg-success-container text-on-success-container',
    },
    {
      key: 'overdue',
      label: 'Overdue',
      pillClass: 'bg-light-error-container text-light-on-error-container',
    },
  ];

  return (
    <main className="flex-1 p-6 sm:p-8 flex flex-col gap-6 relative">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-headline text-headline-md text-light-on-surface">
            Invoices &amp; Collections Pipeline
          </h2>
          <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
            Upload sent-email proof or dispatch via Gmail to unlock automated collection reminders (upcoming_3d, due_today, overdue_7d, overdue_15d).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!needsAuth && (
            <button
              type="button"
              disabled={workspaceBusy || filteredInvoices.length === 0}
              onClick={handleExportFilteredToSheets}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface hover:bg-light-surface-container-low disabled:opacity-50 font-label text-label-md cursor-pointer"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                table_view
              </span>
              <span>Export to Sheets</span>
            </button>
          )}
          {isAdmin && (
            <button
              type="button"
              disabled={cronRunning}
              onClick={handleRunCron}
              className="inline-flex items-center gap-2 px-4 py-2 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container disabled:opacity-50 font-label text-label-md cursor-pointer"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                schedule_send
              </span>
              <span>
                {cronRunning ? 'Running Collections Cron...' : 'Run Daily Collections Check'}
              </span>
            </button>
          )}
        </div>
      </div>

      {workspaceStatus && (
        <div className="rounded-md border border-light-outline-variant bg-success-container text-on-success-container px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 font-body text-body-sm">
          <span>{workspaceStatus.text}</span>
          <div className="flex items-center gap-3">
            {isSafeHttpUrl(workspaceStatus.url) && (
              <a
                href={workspaceStatus.url}
                target="_blank"
                rel="noopener noreferrer"
                className="font-label text-label-md underline"
              >
                Open in Google
              </a>
            )}
            <button
              type="button"
              onClick={() => setWorkspaceStatus(null)}
              className="font-label text-label-sm underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {cronResult && (
        <div className="rounded-md border border-light-outline-variant bg-info-container text-on-info-container px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="font-body text-body-sm">
            <strong>/api/cron/collections</strong> evaluated {cronResult.evaluated} invoice(s):{' '}
            <span className="font-mono">{cronResult.blockedAwaitingSend}</span> blocked (awaiting send),{' '}
            <span className="font-mono">{cronResult.skippedDuplicateStage}</span> duplicate stage skipped,{' '}
            <span className="font-mono">{cronResult.dueForReminder}</span> stage transition(s),{' '}
            <span className="font-mono">{cronResult.sent}</span> email(s) dispatched via Resend.
          </div>
          <button
            type="button"
            onClick={() => setCronResult(null)}
            className="font-label text-label-sm underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {(cronError || pdfError) && (
        <div className="rounded-md border border-light-error bg-light-error-container text-light-on-error-container px-4 py-2.5 font-body text-body-sm">
          {cronError || pdfError}
        </div>
      )}

      {/* Filter Pills */}
      <div
        className="flex flex-wrap items-center gap-2"
        role="tablist"
        aria-label="Invoice status filters"
      >
        {filterButtons.map((btn) => {
          const active = filter === btn.key;
          return (
            <button
              key={btn.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setFilter(btn.key)}
              className={`px-3.5 py-1.5 rounded-full font-label text-label-md transition-all duration-state-change cursor-pointer ${
                btn.pillClass
              } ${active ? 'ring-2 ring-light-primary' : 'hover:opacity-90'}`}
            >
              {btn.label}
            </button>
          );
        })}
      </div>

      {/* Invoices Table */}
      <div className="overflow-x-auto rounded-md border border-light-outline-variant bg-light-surface-container-lowest">
        <table className="w-full border-collapse text-left">
          <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
            <tr>
              <th scope="col" className="px-4 py-3 text-light-on-surface-variant">
                <span className="font-label text-label-md">Invoice ID</span>
              </th>
              <th scope="col" className="px-4 py-3 text-light-on-surface-variant">
                <span className="font-label text-label-md">Client &amp; Billing Email</span>
              </th>
              <th scope="col" className="px-4 py-3 text-light-on-surface-variant">
                <span className="font-label text-label-md">Due Date</span>
              </th>
              <th scope="col" className="px-4 py-3 text-light-on-surface-variant text-right">
                <span className="font-label text-label-md">Client Total</span>
              </th>
              {isAdmin && (
                <th scope="col" className="px-4 py-3 text-light-on-surface-variant text-right">
                  <span className="font-label text-label-md">Payout</span>
                </th>
              )}
              <th scope="col" className="px-4 py-3 text-light-on-surface-variant">
                <span className="font-label text-label-md">Fina Sync</span>
              </th>
              <th scope="col" className="px-4 py-3 text-light-on-surface-variant">
                <span className="font-label text-label-md">Status</span>
              </th>
              <th scope="col" className="px-4 py-3 text-light-on-surface-variant">
                <span className="font-label text-label-md">Reminder Stage</span>
              </th>
              <th scope="col" className="px-4 py-3 text-light-on-surface-variant text-right">
                <span className="font-label text-label-md">Action</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-light-outline-variant/70">
            {filteredInvoices.map((inv) => {
              const finaState = inv.finaSyncStatus || 'synced';
              return (
                <tr
                  key={inv.id}
                  className={`transition-colors duration-state-change ${
                    inv.status === 'awaiting'
                      ? 'bg-light-secondary-container/25 hover:bg-light-surface-container-low/70'
                      : 'hover:bg-light-surface-container-low/70'
                  }`}
                >
                  <td className="px-4 py-3.5 font-mono text-mono-md text-light-primary font-semibold whitespace-nowrap">
                    {inv.id}
                  </td>
                  <td className="px-4 py-3.5">
                    <div className="font-label text-label-md text-light-on-surface">
                      {inv.clientName}
                    </div>
                    <div className="font-body text-body-sm text-light-on-surface-variant">
                      {inv.billingEmail}
                    </div>
                  </td>
                  <td
                    className={`px-4 py-3.5 font-mono text-mono-sm tabular-nums whitespace-nowrap ${
                      inv.status === 'overdue'
                        ? 'text-light-on-error-container'
                        : inv.status === 'paid'
                        ? 'text-light-on-surface-variant'
                        : 'text-light-on-surface'
                    }`}
                  >
                    {inv.dueDate}
                  </td>
                  <td className="px-4 py-3.5 text-right font-mono text-mono-md text-light-on-surface tabular-nums whitespace-nowrap">
                    {formatCurrency(inv.amount)}
                  </td>
                  {isAdmin && (
                    <td className="px-4 py-3.5 text-right font-mono text-mono-sm text-light-on-surface-variant tabular-nums whitespace-nowrap">
                      {typeof inv.contractorPayoutTotal === 'number'
                        ? formatCurrency(inv.contractorPayoutTotal)
                        : '—'}
                    </td>
                  )}
                  <td className="px-4 py-3.5 whitespace-nowrap">
                    <div className="flex items-center gap-1.5">
                      <span
                        title={inv.finaErrorLog || `Fina sync: ${finaState}`}
                        className={`inline-flex items-center px-2 py-0.5 rounded font-label text-label-sm ${
                          finaState === 'synced'
                            ? 'bg-success-container text-on-success-container'
                            : finaState === 'failed'
                            ? 'bg-light-error-container text-light-on-error-container'
                            : 'bg-warning-container text-on-warning-container'
                        }`}
                      >
                        {finaState}
                      </span>
                      {isAdmin && finaState !== 'synced' && (
                        <button
                          type="button"
                          disabled={retryingId === inv.id}
                          onClick={() => handleRetryFinaSync(inv.id)}
                          className="font-label text-label-sm text-light-primary underline hover:opacity-80 cursor-pointer disabled:opacity-50"
                        >
                          {retryingId === inv.id ? 'Retrying...' : 'Retry'}
                        </button>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3.5 whitespace-nowrap">
                    {inv.status === 'awaiting' && (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-warning-container text-on-warning-container font-label text-label-sm">
                        <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                          schedule
                        </span>
                        <span>Approved (Awaiting Send)</span>
                      </span>
                    )}
                    {inv.status === 'verified' && (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-info-container text-on-info-container font-label text-label-sm">
                        <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                          verified
                        </span>
                        <span>Sent Verified</span>
                      </span>
                    )}
                    {inv.status === 'overdue' && (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-light-error-container text-light-on-error-container font-label text-label-sm">
                        <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                          error
                        </span>
                        <span>Overdue</span>
                      </span>
                    )}
                    {inv.status === 'paid' && (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-success-container text-on-success-container font-label text-label-sm">
                        <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                          check_circle
                        </span>
                        <span>Paid</span>
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3.5 whitespace-nowrap">
                    {inv.status === 'awaiting' ? (
                      <span className="font-body text-body-sm text-light-on-surface-variant">
                        Blocked until proof
                      </span>
                    ) : inv.status === 'paid' ? (
                      <span className="font-body text-body-sm text-on-success-container">
                        {inv.collectionStage}
                      </span>
                    ) : (
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded font-mono text-mono-sm ${
                          inv.status === 'overdue' && inv.collectionStage.includes('+15d')
                            ? 'bg-light-error-container text-light-on-error-container'
                            : inv.status === 'overdue'
                            ? 'bg-warning-container text-on-warning-container'
                            : 'bg-light-surface-container text-light-on-surface'
                        }`}
                      >
                        {inv.reminderStage && inv.reminderStage !== 'none'
                          ? inv.reminderStage
                          : inv.collectionStage}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3.5 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleDownloadInvoicePdf(inv)}
                        title="Download Invoice PDF"
                        className="px-2.5 py-1.5 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-primary font-label text-label-sm hover:bg-light-surface-container-low cursor-pointer"
                      >
                        PDF
                      </button>
                      {inv.status === 'awaiting' ? (
                        <button
                          type="button"
                          onClick={() => openConfirmModal(inv)}
                          className="px-3 py-1.5 rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container transition-colors duration-state-change cursor-pointer"
                        >
                          Confirm Sent
                        </button>
                      ) : inv.status === 'paid' ? (
                        <button
                          type="button"
                          onClick={() => {
                            setReminderStatus(null);
                            setGmailError(null);
                            setInspectTarget(inv);
                          }}
                          className="px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-label text-label-md hover:bg-light-surface-container-low cursor-pointer"
                        >
                          Receipt
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setReminderStatus(null);
                            setGmailError(null);
                            setInspectTarget(inv);
                          }}
                          className="px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-label text-label-md hover:bg-light-surface-container-low cursor-pointer"
                        >
                          View Proof
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
            {filteredInvoices.length === 0 && (
              <tr>
                <td
                  colSpan={isAdmin ? 9 : 8}
                  className="px-4 py-10 text-center font-body text-body-sm text-light-on-surface-variant"
                >
                  No invoices match the selected filter.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Dedicated "Confirm Invoice Sent" Modal / Drawer */}
      {confirmTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="modalTitle"
          className="fixed inset-0 z-40 bg-light-scrim/40 flex items-center justify-end p-4"
        >
          <div className="w-full max-w-lg bg-light-surface-container-lowest rounded-lg border border-light-outline-variant shadow-xl flex flex-col max-h-[92vh] overflow-y-auto">
            <div className="p-6 border-b border-light-outline-variant flex items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-mono-md text-light-primary font-semibold">
                    {confirmTarget.id}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full font-label text-label-sm ${
                      isVerified
                        ? 'bg-success-container text-on-success-container'
                        : 'bg-warning-container text-on-warning-container'
                    }`}
                  >
                    {isVerified ? 'Verified' : 'Unverified'}
                  </span>
                </div>
                <h3
                  id="modalTitle"
                  className="font-headline text-headline-sm text-light-on-surface mt-1"
                >
                  Confirm Invoice Sent
                </h3>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  {confirmTarget.clientName} · {formatCurrency(confirmTarget.amount)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setConfirmTarget(null)}
                aria-label="Close dialog"
                className="inline-flex items-center justify-center w-9 h-9 rounded text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-on-surface cursor-pointer"
              >
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                  close
                </span>
              </button>
            </div>

            <div className="p-6 flex flex-col gap-5">
              {/* Generated PDF Preview / Download */}
              <div className="rounded-md border border-light-outline-variant bg-light-surface-container-low p-4 flex flex-col gap-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded bg-light-primary text-light-on-primary flex items-center justify-center shrink-0">
                      <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                        picture_as_pdf
                      </span>
                    </div>
                    <div className="min-w-0">
                      <div className="font-label text-label-md text-light-on-surface truncate">
                        {confirmTarget.pdfFileName}
                      </div>
                      <div className="font-body text-label-sm text-light-on-surface-variant">
                        Generated by Fina Money · {confirmTarget.pdfSizeKb} KB
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setShowPdfPreview((v) => !v)}
                      className="px-2.5 py-1.5 rounded border border-light-outline-variant bg-light-surface-container-lowest font-label text-label-md text-light-on-surface hover:bg-light-surface-container-low cursor-pointer"
                    >
                      {showPdfPreview ? 'Hide' : 'Preview'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDownloadInvoicePdf(confirmTarget)}
                      className="px-2.5 py-1.5 rounded border border-light-outline-variant bg-light-surface-container-lowest font-label text-label-md text-light-primary hover:bg-light-surface-container-low cursor-pointer"
                    >
                      Download
                    </button>
                    {!needsAuth && (
                      <button
                        type="button"
                        disabled={workspaceBusy}
                        onClick={() => handleSavePdfToDrive(confirmTarget)}
                        className="px-2.5 py-1.5 rounded border border-light-outline-variant bg-light-surface-container-lowest font-label text-label-md text-light-on-surface hover:bg-light-surface-container-low disabled:opacity-50 cursor-pointer"
                      >
                        Save to Drive
                      </button>
                    )}
                  </div>
                </div>

                {showPdfPreview && (
                  <div className="rounded border border-light-outline-variant bg-light-surface-container-lowest p-3 text-body-sm flex flex-col gap-1">
                    <div className="flex justify-between font-label text-label-md text-light-primary">
                      <span>{confirmTarget.id}</span>
                      <span className="tabular-nums">
                        {formatCurrency(confirmTarget.amount)}
                      </span>
                    </div>
                    <div className="text-light-on-surface-variant">
                      Bill To: {confirmTarget.clientName} ({confirmTarget.billingEmail})
                    </div>
                    <div className="text-light-on-surface-variant">
                      Project Ref: {confirmTarget.projectId} · Due {confirmTarget.dueDate}
                    </div>
                  </div>
                )}
              </div>

              {/* Target Client Billing Email */}
              <label className="flex flex-col gap-1.5">
                <span className="font-label text-label-md text-light-on-surface">
                  Target Client Billing Email
                </span>
                <div className="relative flex items-center">
                  <span
                    className="material-symbols-outlined text-[18px] text-light-on-surface-variant absolute left-3 pointer-events-none"
                    aria-hidden="true"
                  >
                    mail
                  </span>
                  <input
                    type="email"
                    value={modalBillingEmail}
                    onChange={(e) => setModalBillingEmail(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 rounded bg-light-surface-container-lowest border border-light-outline-variant text-body-md text-light-on-surface focus:outline-none focus:border-light-primary focus:ring-1 focus:ring-light-primary"
                  />
                </div>
              </label>

              {/* Gmail Direct Dispatch & Sent-Mail Verification */}
              <div className="rounded-md border border-light-outline-variant bg-light-surface-container-low p-4 flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-label text-label-md text-light-on-surface">
                    Gmail Integration
                  </span>
                  <span className="font-body text-label-sm text-light-on-surface-variant">
                    Send directly or match Sent Mail
                  </span>
                </div>

                {needsAuth ? (
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="font-body text-body-sm text-light-on-surface-variant">
                      Connect Gmail to dispatch or verify sent emails.
                    </span>
                    <GoogleSignInButton
                      onClick={signInWithGoogle}
                      disabled={isLoggingIn}
                      label={isLoggingIn ? 'Signing in...' : 'Sign in with Google'}
                    />
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={gmailSending}
                      onClick={handleSendInvoiceViaGmail}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-info-container text-on-info-container font-label text-label-md hover:opacity-90 disabled:opacity-50 cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                        send
                      </span>
                      <span>{gmailSending ? 'Sending...' : 'Send Invoice via Gmail'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={gmailSearching}
                      onClick={handleSearchGmailSent}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface-container-lowest font-label text-label-md text-light-on-surface hover:bg-light-surface-container cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                        search
                      </span>
                      <span>{gmailSearching ? 'Searching...' : 'Search Sent Mail'}</span>
                    </button>
                  </div>
                )}

                {gmailError && (
                  <div className="rounded p-2.5 bg-light-error-container text-light-on-error-container font-body text-body-sm">
                    {gmailError}
                  </div>
                )}

                {gmailMatches && (
                  <div className="flex flex-col gap-2 pt-1">
                    {gmailMatches.length === 0 ? (
                      <span className="font-body text-body-sm text-light-on-surface-variant">
                        No matching sent emails found in Gmail for {confirmTarget.id} or {modalBillingEmail}.
                      </span>
                    ) : (
                      gmailMatches.map((msg) => (
                        <div
                          key={msg.id}
                          className="rounded border border-light-outline-variant bg-light-surface-container-lowest p-2.5 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="font-label text-label-sm text-light-on-surface truncate">
                              {msg.subject}
                            </div>
                            <div className="font-body text-label-sm text-light-on-surface-variant truncate">
                              To: {msg.to}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleLinkGmailMatch(msg)}
                            className="px-2.5 py-1 rounded bg-light-primary text-light-on-primary font-label text-label-sm shrink-0 cursor-pointer"
                          >
                            Use as Proof
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>

              {/* Mandatory Sent-Email Screenshot Upload Dropzone */}
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="font-label text-label-md text-light-on-surface">
                    Sent-Email Screenshot Upload (PNG, JPG, WEBP)
                  </span>
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    {isVerified ? 'Proof Attached' : 'Required to Unlock'}
                  </span>
                </div>
                <input
                  ref={screenshotInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleScreenshotFile}
                  className="hidden"
                />
                <div
                  onClick={() => screenshotInputRef.current?.click()}
                  className="rounded-md border-2 border-dashed border-light-outline-variant bg-light-surface-container-low p-4 flex flex-col gap-3 cursor-pointer hover:border-light-primary/60 transition-colors"
                >
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded bg-light-secondary-container text-light-on-secondary-container flex items-center justify-center shrink-0">
                      <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                        screenshot_monitor
                      </span>
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="font-label text-label-md text-light-on-surface truncate">
                        {proofFileName || 'Click to upload PNG, JPG, or WEBP sent screenshot'}
                      </div>
                      <div className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
                        Screenshot must clearly show recipient, timestamp, and PDF attachment.
                      </div>
                    </div>
                  </div>
                  {proofPreviewUrl && (
                    <img
                      src={proofPreviewUrl}
                      alt="Uploaded sent-email proof screenshot"
                      className="w-full max-h-36 object-cover rounded border border-light-outline-variant"
                    />
                  )}
                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-light-outline-variant text-label-sm">
                    <div>
                      <div className="text-light-on-surface-variant">Recipient</div>
                      <div className="font-mono text-mono-sm text-light-on-surface truncate">
                        {modalBillingEmail}
                      </div>
                    </div>
                    <div>
                      <div className="text-light-on-surface-variant">Timestamp</div>
                      <div className="font-mono text-mono-sm text-light-on-surface tabular-nums">
                        {isVerified ? 'Ready' : 'Pending'}
                      </div>
                    </div>
                    <div>
                      <div className="text-light-on-surface-variant">Attachment</div>
                      <div className="font-mono text-mono-sm text-light-on-surface truncate">
                        {confirmTarget.pdfFileName}
                      </div>
                    </div>
                  </div>
                </div>
                {proofValidationError && (
                  <div className="rounded p-2.5 bg-light-error-container text-light-on-error-container font-body text-body-sm">
                    {proofValidationError}
                  </div>
                )}
              </div>

              {/* Automated Collection Stages Preview */}
              <div className="flex flex-col gap-2">
                <span className="font-label text-label-md text-light-on-surface">
                  Automated Collection Stages Unlocked Upon Confirmation
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <div className="px-2.5 py-2 rounded border border-light-outline-variant bg-light-surface-container-low text-center">
                    <div className="font-mono text-mono-sm text-light-on-surface font-semibold">
                      T-3d
                    </div>
                    <div className="font-body text-label-sm text-light-on-surface-variant">
                      Courtesy
                    </div>
                  </div>
                  <div className="px-2.5 py-2 rounded border border-light-outline-variant bg-light-surface-container-low text-center">
                    <div className="font-mono text-mono-sm text-light-on-surface font-semibold">
                      Due Today
                    </div>
                    <div className="font-body text-label-sm text-light-on-surface-variant">
                      Notice
                    </div>
                  </div>
                  <div className="px-2.5 py-2 rounded border border-light-outline-variant bg-light-surface-container-low text-center">
                    <div className="font-mono text-mono-sm text-light-on-surface font-semibold">
                      Overdue +7d
                    </div>
                    <div className="font-body text-label-sm text-light-on-surface-variant">
                      Escalation
                    </div>
                  </div>
                  <div className="px-2.5 py-2 rounded border border-light-outline-variant bg-light-surface-container-low text-center">
                    <div className="font-mono text-mono-sm text-light-on-surface font-semibold">
                      Overdue +15d
                    </div>
                    <div className="font-body text-label-sm text-light-on-surface-variant">
                      Final
                    </div>
                  </div>
                </div>
              </div>

              {confirmBanner && (
                <div className="rounded p-3 bg-success-container text-on-success-container font-label text-label-md">
                  {confirmBanner}
                </div>
              )}
            </div>

            <div className="p-6 border-t border-light-outline-variant flex items-center justify-end gap-3 bg-light-surface-container-low">
              <button
                type="button"
                onClick={() => setConfirmTarget(null)}
                className="px-4 py-2.5 rounded border border-light-outline-variant bg-light-surface-container-lowest font-label text-label-lg text-light-on-surface hover:bg-light-surface-container-low cursor-pointer"
              >
                {confirmBanner ? 'Done' : 'Cancel'}
              </button>
              {!confirmBanner && (
                <button
                  type="button"
                  disabled={!isVerified}
                  onClick={handleConfirmSentAndUnlock}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container disabled:opacity-45 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary transition-colors duration-state-change cursor-pointer"
                >
                  <span className="font-label text-label-lg">
                    Confirm Invoice Sent
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Inspect Sent Proof / Paid Receipt Modal */}
      {inspectTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-40 bg-light-scrim/40 flex items-center justify-end p-4"
        >
          <div className="w-full max-w-md bg-light-surface-container-lowest rounded-lg border border-light-outline-variant shadow-xl flex flex-col max-h-[90vh] overflow-y-auto">
            <div className="p-6 border-b border-light-outline-variant flex items-start justify-between gap-4">
              <div>
                <span className="font-mono text-mono-md text-light-primary font-semibold">
                  {inspectTarget.id}
                </span>
                <h3 className="font-headline text-headline-sm text-light-on-surface mt-1">
                  {inspectTarget.status === 'paid'
                    ? 'Fina Money Settlement Receipt'
                    : 'Sent-Email Proof & Collection Status'}
                </h3>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  {inspectTarget.clientName} · {formatCurrency(inspectTarget.amount)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectTarget(null)}
                aria-label="Close dialog"
                className="inline-flex items-center justify-center w-9 h-9 rounded text-light-on-surface-variant hover:bg-light-surface-container-low cursor-pointer"
              >
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                  close
                </span>
              </button>
            </div>

            <div className="p-6 flex flex-col gap-4">
              {inspectTarget.sentProof && (
                <div className="rounded-md border border-light-outline-variant bg-light-surface-container-low p-4 flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <span className="font-label text-label-md text-light-on-surface">
                      {inspectTarget.sentProof.fileName}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-success-container text-on-success-container font-label text-label-sm">
                      Verified
                    </span>
                  </div>
                  {inspectTarget.sentProof.previewDataUrl && (
                    <img
                      src={inspectTarget.sentProof.previewDataUrl}
                      alt="Sent proof screenshot"
                      className="w-full max-h-40 object-cover rounded border border-light-outline-variant"
                    />
                  )}
                  <div className="text-body-sm text-light-on-surface-variant">
                    Recipient:{' '}
                    <span className="font-mono text-light-on-surface">
                      {inspectTarget.sentProof.recipient}
                    </span>
                  </div>
                  <div className="text-body-sm text-light-on-surface-variant">
                    Sent Timestamp:{' '}
                    <span className="font-mono text-light-on-surface tabular-nums">
                      {inspectTarget.sentProof.timestamp}
                    </span>
                  </div>
                  <div className="text-body-sm text-light-on-surface-variant">
                    Attachment:{' '}
                    <span className="font-mono text-light-on-surface">
                      {inspectTarget.sentProof.attachment}
                    </span>
                  </div>
                </div>
              )}

              <div className="rounded-md border border-light-outline-variant p-4 flex flex-col gap-2">
                <span className="font-label text-label-md text-light-on-surface">
                  Current Stage
                </span>
                <span className="font-body text-body-md text-light-on-surface-variant">
                  {inspectTarget.collectionStage}
                  {inspectTarget.paidAt ? ` (${inspectTarget.paidAt})` : ''}
                </span>

                {inspectTarget.status !== 'paid' && (
                  <div className="pt-2 border-t border-light-outline-variant/60 mt-1">
                    {needsAuth ? (
                      <div className="flex flex-col gap-2">
                        <span className="font-body text-body-sm text-light-on-surface-variant">
                          Sign in with Google to send a collection reminder via Gmail.
                        </span>
                        <GoogleSignInButton
                          onClick={signInWithGoogle}
                          disabled={isLoggingIn}
                        />
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleSendCollectionReminder(inspectTarget)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-info-container text-on-info-container font-label text-label-md hover:opacity-90 cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                          mail
                        </span>
                        <span>Send Collection Reminder via Gmail</span>
                      </button>
                    )}
                  </div>
                )}
              </div>

              {gmailError && (
                <div className="rounded p-3 bg-light-error-container text-light-on-error-container font-body text-body-sm">
                  {gmailError}
                </div>
              )}
              {reminderStatus && (
                <div className="rounded p-3 bg-success-container text-on-success-container font-label text-label-md">
                  {reminderStatus}
                </div>
              )}
            </div>

            <div className="p-6 border-t border-light-outline-variant flex flex-wrap items-center justify-between gap-2 bg-light-surface-container-low">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleDownloadInvoicePdf(inspectTarget)}
                  className="px-3.5 py-2 rounded border border-light-outline-variant bg-light-surface-container-lowest font-label text-label-md text-light-on-surface hover:bg-light-surface-container-low cursor-pointer"
                >
                  Download PDF
                </button>
                {!needsAuth && (
                  <button
                    type="button"
                    disabled={workspaceBusy}
                    onClick={() => handleSavePdfToDrive(inspectTarget)}
                    className="px-3 py-2 rounded border border-light-outline-variant bg-light-surface-container-lowest font-label text-label-md text-light-on-surface hover:bg-light-surface-container-low disabled:opacity-50 cursor-pointer"
                  >
                    Save to Drive
                  </button>
                )}
              </div>
              {inspectTarget.status !== 'paid' && isAdmin ? (
                <button
                  type="button"
                  onClick={() => {
                    markInvoicePaid(inspectTarget.id);
                    setInspectTarget(null);
                  }}
                  className="px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container cursor-pointer"
                >
                  Mark Settled in Fina
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setInspectTarget(null)}
                  className="px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container cursor-pointer"
                >
                  Close
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </main>
  );
};
