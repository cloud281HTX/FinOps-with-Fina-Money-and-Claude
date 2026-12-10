import React, { useEffect, useState } from 'react';
import { formatCurrency, useFinOps } from '../context/FinOpsContext';
import { useGmail } from '../context/GmailContext';

export const ApprovalQueueView: React.FC = () => {
  const {
    requests,
    contractors,
    pendingApprovalCount,
    approveAndSyncRequest,
    rejectRequest,
    setActiveTab,
  } = useFinOps();
  const { needsAuth, confirmAndSendEmail, signInWithGoogle } = useGmail();

  const [selectedId, setSelectedId] = useState<string>(requests[0]?.id || '');
  const [showRejectBox, setShowRejectBox] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [isSyncingApproval, setIsSyncingApproval] = useState(false);
  const [feedback, setFeedback] = useState<{
    tone: 'success' | 'error';
    message: string;
    detail?: string;
    invoiceId?: string;
  } | null>(null);

  useEffect(() => {
    if (!requests.some((r) => r.id === selectedId) && requests.length > 0) {
      setSelectedId(requests[0].id);
    }
  }, [requests, selectedId]);

  const selectedRequest =
    requests.find((r) => r.id === selectedId) || requests[0];

  const handleSelectRequest = (id: string) => {
    setSelectedId(id);
    setShowRejectBox(false);
    setRejectReason('');
    setFeedback(null);
  };

  if (!selectedRequest) {
    return (
      <main className="flex-1 p-8 flex items-center justify-center">
        <div className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-8 text-center max-w-md">
          <h2 className="font-headline text-headline-sm text-light-on-surface">
            No Approval Requests
          </h2>
          <p className="font-body text-body-sm text-light-on-surface-variant mt-1">
            Submit a Work Completion Request to queue deliverables for margin review.
          </p>
          <button
            type="button"
            onClick={() => setActiveTab('work-completion')}
            className="mt-4 px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-lg cursor-pointer"
          >
            New Work Completion
          </button>
        </div>
      </main>
    );
  }

  const selectedContractor = contractors.find(
    (c) => c.id === selectedRequest.contractorId
  );
  const missingW9 = selectedContractor?.taxStatus === 'W-9 Missing';

  const selectedBillable = selectedRequest.lines.reduce(
    (sum, l) => sum + l.clientAmount,
    0
  );
  const selectedCost = selectedRequest.lines.reduce(
    (sum, l) => sum + l.costAmount,
    0
  );
  const selectedMargin = selectedBillable - selectedCost;
  const selectedMarginPct =
    selectedBillable > 0
      ? ((selectedMargin / selectedBillable) * 100).toFixed(1)
      : '0.0';

  const handleApproveAndSync = async () => {
    setIsSyncingApproval(true);
    try {
      const result = await approveAndSyncRequest(selectedRequest.id);
      if (!result) return;
      setShowRejectBox(false);
      const finaMsg =
        result.finaSyncStatus === 'synced'
          ? 'Synced customer & invoice to Fina Money.'
          : result.finaErrorLog || `Fina sync status: ${result.finaSyncStatus}.`;
      const emailMsg = result.requesterEmailSent
        ? 'PDF emailed to requester via Resend.'
        : result.requesterEmailReason
        ? `Resend note: ${result.requesterEmailReason}`
        : '';
      setFeedback({
        tone: result.finaSyncStatus === 'failed' ? 'error' : 'success',
        invoiceId: result.invoiceId,
        message: `Approved ${selectedRequest.id}: Invoice ${result.invoiceId} (${result.invoiceId}.pdf) created.${
          result.payoutHeld ? ' Contractor payout held pending W-9.' : ''
        }`,
        detail: [finaMsg, emailMsg].filter(Boolean).join(' '),
      });
    } finally {
      setIsSyncingApproval(false);
    }
  };

  const handleRejectClick = () => {
    if (!showRejectBox) {
      setShowRejectBox(true);
      return;
    }
    rejectRequest(selectedRequest.id, rejectReason);
    setShowRejectBox(false);
    setFeedback({
      tone: 'error',
      message: `Rejected ${selectedRequest.id} and notified requester with feedback.`,
    });
  };

  return (
    <div className="flex-1 flex flex-col xl:flex-row min-w-0">
      {/* Left Queue Table Column */}
      <main className="flex-1 min-w-0 p-6 flex flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-headline text-headline-md text-light-on-surface">
              Pending Approval Requests
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
              Review billable totals, contractor payouts, and gross margin before syncing invoices to Fina Money.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-warning-container text-on-warning-container font-label text-label-md tabular-nums">
            <span>{pendingApprovalCount} pending_approval</span>
          </span>
        </div>

        <div className="overflow-x-auto rounded-md border border-light-outline-variant bg-light-surface-container-lowest">
          <table className="w-full border-collapse text-left">
            <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
              <tr>
                <th scope="col" className="px-3.5 py-3 text-light-on-surface-variant">
                  <span className="font-label text-label-md">Project Ref</span>
                </th>
                <th scope="col" className="px-3.5 py-3 text-light-on-surface-variant">
                  <span className="font-label text-label-md">Client &amp; Requester</span>
                </th>
                <th scope="col" className="px-3.5 py-3 text-light-on-surface-variant">
                  <span className="font-label text-label-md">Contractor Type</span>
                </th>
                <th scope="col" className="px-3.5 py-3 text-light-on-surface-variant text-right">
                  <span className="font-label text-label-md">Billable</span>
                </th>
                <th scope="col" className="px-3.5 py-3 text-light-on-surface-variant text-right">
                  <span className="font-label text-label-md">Payout</span>
                </th>
                <th scope="col" className="px-3.5 py-3 text-light-on-surface-variant text-right">
                  <span className="font-label text-label-md">Gross Margin</span>
                </th>
                <th scope="col" className="px-3.5 py-3 text-light-on-surface-variant">
                  <span className="font-label text-label-md">Fina Sync</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant/70">
              {requests.map((req) => {
                const isSelected = req.id === selectedRequest.id;
                const contractor = contractors.find(
                  (c) => c.id === req.contractorId
                );
                const isUS = contractor?.classification === 'US 1099';
                const billable = req.lines.reduce(
                  (s, l) => s + l.clientAmount,
                  0
                );
                const cost = req.lines.reduce((s, l) => s + l.costAmount, 0);
                const margin = billable - cost;
                const pct =
                  billable > 0 ? ((margin / billable) * 100).toFixed(1) : '0.0';

                return (
                  <tr
                    key={req.id}
                    aria-selected={isSelected}
                    onClick={() => handleSelectRequest(req.id)}
                    className={`cursor-pointer transition-colors duration-state-change ${
                      isSelected
                        ? 'bg-light-secondary-container/35'
                        : 'hover:bg-light-surface-container-low/70'
                    }`}
                  >
                    <td className="px-3.5 py-3.5 font-mono text-mono-md text-light-primary font-semibold whitespace-nowrap">
                      {req.id}
                    </td>
                    <td className="px-3.5 py-3.5">
                      <div className="font-label text-label-md text-light-on-surface">
                        {req.clientName}
                      </div>
                      <div className="font-body text-body-sm text-light-on-surface-variant">
                        Req: {req.requesterName}
                      </div>
                    </td>
                    <td className="px-3.5 py-3.5 whitespace-nowrap">
                      <div className="flex flex-col gap-1 items-start">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-label text-label-sm ${
                            isUS
                              ? 'bg-info-container text-on-info-container'
                              : 'bg-light-surface-container text-light-on-surface-variant'
                          }`}
                        >
                          {isUS ? 'US 1099' : 'Foreign'}
                        </span>
                        <span
                          className={`font-label text-label-sm ${
                            contractor?.taxStatus === 'W-9 Missing'
                              ? 'text-light-on-error-container'
                              : 'text-on-success-container'
                          }`}
                        >
                          {contractor?.taxStatus === 'W-9 Verified'
                            ? 'w9_collected'
                            : contractor?.taxStatus === 'W-8BEN Verified'
                            ? 'w8ben_collected'
                            : 'pending (W-9)'}
                        </span>
                      </div>
                    </td>
                    <td className="px-3.5 py-3.5 text-right font-mono text-mono-md text-light-on-surface tabular-nums whitespace-nowrap">
                      {formatCurrency(billable)}
                    </td>
                    <td className="px-3.5 py-3.5 text-right font-mono text-mono-md text-light-on-surface-variant tabular-nums whitespace-nowrap">
                      {formatCurrency(cost)}
                    </td>
                    <td className="px-3.5 py-3.5 text-right font-mono text-mono-md text-on-success-container tabular-nums whitespace-nowrap">
                      {formatCurrency(margin)} ({pct}%)
                    </td>
                    <td className="px-3.5 py-3.5 whitespace-nowrap">
                      {req.finaSyncStatus === 'Pending Sync' && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-warning-container text-on-warning-container font-label text-label-sm">
                          Pending Sync
                        </span>
                      )}
                      {req.finaSyncStatus === 'Synced to Fina' && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-success-container text-on-success-container font-label text-label-sm">
                          Synced to Fina
                        </span>
                      )}
                      {req.finaSyncStatus === 'Rejected' && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-light-error-container text-light-on-error-container font-label text-label-sm">
                          Rejected
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </main>

      {/* Right Side Detail Drawer */}
      <aside
        aria-label="Approval Detail Drawer"
        className="w-full xl:w-[440px] shrink-0 bg-light-surface-container-lowest border-t xl:border-t-0 xl:border-l border-light-outline-variant p-6 flex flex-col justify-between gap-6"
      >
        <div className="flex flex-col gap-5">
          <div className="flex items-start justify-between gap-3 border-b border-light-outline-variant pb-4">
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-mono-md text-light-primary font-semibold">
                  {selectedRequest.id}
                </span>
                <span
                  className={`inline-flex items-center px-2 py-0.5 rounded-full font-label text-label-sm ${
                    selectedRequest.status === 'pending_approval'
                      ? 'bg-warning-container text-on-warning-container'
                      : selectedRequest.status === 'approved'
                      ? 'bg-success-container text-on-success-container'
                      : 'bg-light-error-container text-light-on-error-container'
                  }`}
                >
                  {selectedRequest.status}
                </span>
              </div>
              <h3 className="font-headline text-headline-sm text-light-on-surface mt-1">
                {selectedRequest.clientName}
              </h3>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Contractor: {selectedContractor?.name} (
                {selectedContractor?.classification}
                {selectedContractor && !missingW9
                  ? ` · ${selectedContractor.taxStatus}`
                  : ''}
                ) · Req: {selectedRequest.requesterName}
              </p>
            </div>
          </div>

          {/* Tax Form Warning Indicator */}
          {missingW9 && (
            <div className="rounded-md bg-light-error-container border border-light-error/30 p-3.5 flex items-start gap-3">
              <span
                className="material-symbols-outlined text-[20px] text-light-on-error-container shrink-0 mt-0.5"
                aria-hidden="true"
              >
                warning
              </span>
              <div>
                <div className="font-label text-label-md text-light-on-error-container">
                  Tax Compliance Hold: Missing W-9
                </div>
                <p className="font-body text-body-sm text-light-on-error-container mt-0.5">
                  {selectedContractor?.name} (US 1099) does not have a signed W-9 on file. Payout disbursement in Fina Money will be held until W-9 is uploaded.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveTab('contractors')}
                  className="mt-1.5 font-label text-label-sm text-light-on-error-container underline hover:opacity-80 cursor-pointer"
                >
                  Open Contractor Tax &amp; W-9 Directory
                </button>
              </div>
            </div>
          )}

          {/* Line-by-Line Client Rate vs. Contractor Cost */}
          <div className="flex flex-col gap-2.5">
            <h4 className="font-label text-label-md text-light-on-surface">
              Line-by-Line Margin Breakdown
            </h4>
            <div className="rounded-md border border-light-outline-variant overflow-hidden">
              <table className="w-full border-collapse text-left">
                <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                  <tr>
                    <th
                      scope="col"
                      className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant"
                    >
                      Line Item
                    </th>
                    <th
                      scope="col"
                      className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant text-right"
                    >
                      Client
                    </th>
                    <th
                      scope="col"
                      className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant text-right"
                    >
                      Cost
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant/70">
                  {selectedRequest.lines.map((line) => (
                    <tr key={line.id}>
                      <td className="px-3 py-2.5 font-body text-body-sm text-light-on-surface">
                        <div>{line.description}</div>
                        {line.pricingModel && (
                          <div className="font-mono text-label-sm text-light-on-surface-variant">
                            {line.pricingModel} · qty {line.quantity ?? 1}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-mono-sm text-light-on-surface text-right tabular-nums whitespace-nowrap">
                        {formatCurrency(line.clientAmount)}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-mono-sm text-light-on-surface-variant text-right tabular-nums whitespace-nowrap">
                        {formatCurrency(line.costAmount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="bg-light-surface-container-low border-t border-light-outline-variant">
                  <tr>
                    <td className="px-3 py-2.5 font-label text-label-md text-light-on-surface">
                      Gross Margin
                    </td>
                    <td className="px-3 py-2.5 font-mono text-mono-sm text-light-on-surface text-right tabular-nums font-semibold whitespace-nowrap">
                      {formatCurrency(selectedBillable)}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-mono-sm text-light-on-surface-variant text-right tabular-nums whitespace-nowrap">
                      {formatCurrency(selectedCost)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
            <div className="flex items-center justify-between px-3 py-2 rounded bg-success-container text-on-success-container">
              <span className="font-label text-label-md">Net Gross Margin</span>
              <span className="font-mono text-mono-md font-semibold tabular-nums">
                {formatCurrency(selectedMargin)} ({selectedMarginPct}%)
              </span>
            </div>
          </div>

          {selectedRequest.status === 'rejected' &&
            selectedRequest.rejectionReason && (
              <div className="rounded p-3 bg-light-error-container text-light-on-error-container font-body text-body-sm">
                <strong className="font-label">Rejection Reason:</strong>{' '}
                {selectedRequest.rejectionReason}
              </div>
            )}

          {/* Inline Reject Reason Box */}
          {showRejectBox && (
            <div className="flex flex-col gap-2 p-3 rounded bg-light-surface-container-low border border-light-outline-variant">
              <label
                className="font-label text-label-md text-light-on-surface"
                htmlFor="rejectInput"
              >
                Rejection Reason
              </label>
              <textarea
                id="rejectInput"
                rows={2}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="Specify missing proof of work or rate discrepancy..."
                className="w-full px-2.5 py-1.5 rounded border border-light-outline-variant text-body-sm text-light-on-surface bg-light-surface-container-lowest focus:outline-none focus:border-light-primary focus:ring-1 focus:ring-light-primary"
              />
            </div>
          )}

          {feedback && (
            <div
              className={`rounded p-3 font-label text-label-md flex flex-col gap-1.5 ${
                feedback.tone === 'success'
                  ? 'bg-success-container text-on-success-container'
                  : 'bg-light-error-container text-light-on-error-container'
              }`}
            >
              <span>{feedback.message}</span>
              {feedback.detail && (
                <span className="font-body text-body-sm opacity-90">{feedback.detail}</span>
              )}
              {feedback.invoiceId && (
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => setActiveTab('invoices')}
                    className="underline font-semibold hover:opacity-80 cursor-pointer"
                  >
                    View {feedback.invoiceId} in Invoices &amp; Collections
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        if (needsAuth) {
                          await signInWithGoogle();
                          return;
                        }
                        const res = await confirmAndSendEmail({
                          to: selectedRequest.billingEmail,
                          subject: `Approved Invoice ${feedback.invoiceId} — ${selectedRequest.clientName}`,
                          body: [
                            `Project: ${selectedRequest.id}`,
                            `Client: ${selectedRequest.clientName}`,
                            `Billable Total: ${formatCurrency(selectedBillable)}`,
                            `Net Gross Margin: ${formatCurrency(selectedMargin)} (${selectedMarginPct}%)`,
                            '',
                            'Synced to Fina Money.',
                          ].join('\n'),
                          actionSummary: `Send approved invoice summary (${feedback.invoiceId}) to ${selectedRequest.billingEmail} via Gmail.`,
                        });
                        if (res) {
                          setFeedback((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  message: `${prev.message} Email dispatched via Gmail (${res.id}).`,
                                }
                              : prev
                          );
                        }
                      } catch (err) {
                        setFeedback((prev) => ({
                          tone: 'error',
                          invoiceId: prev?.invoiceId,
                          message:
                            err instanceof Error
                              ? err.message
                              : 'Unable to send invoice email via Gmail.',
                        }));
                      }
                    }}
                    className="inline-flex items-center gap-1 underline font-semibold hover:opacity-80 cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                      mail
                    </span>
                    <span>
                      {needsAuth ? 'Connect Gmail to Email Client' : 'Email Summary via Gmail'}
                    </span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Drawer Actions */}
        <div className="pt-4 border-t border-light-outline-variant flex flex-col gap-2.5">
          <button
            type="button"
            disabled={selectedRequest.status !== 'pending_approval' || isSyncingApproval}
            onClick={handleApproveAndSync}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container disabled:opacity-50 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary transition-colors duration-state-change cursor-pointer"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              sync
            </span>
            <span className="font-label text-label-lg">
              {isSyncingApproval
                ? 'Generating PDF & Syncing...'
                : selectedRequest.status === 'approved'
                ? 'Synced to Fina Money'
                : 'Approve & Sync to Fina'}
            </span>
          </button>
          <p className="font-body text-label-sm text-light-on-surface-variant text-center">
            Generates PDF, pushes invoice to Fina Money, and emails PDF to requester.
          </p>
          <button
            type="button"
            disabled={selectedRequest.status !== 'pending_approval'}
            onClick={handleRejectClick}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded bg-light-error-container text-light-on-error-container border border-light-error/30 hover:bg-light-error hover:text-light-on-error disabled:opacity-50 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-error transition-colors duration-state-change cursor-pointer"
          >
            <span className="font-label text-label-lg">
              {showRejectBox ? 'Confirm Rejection' : 'Reject with Reason'}
            </span>
          </button>
        </div>
      </aside>
    </div>
  );
};
