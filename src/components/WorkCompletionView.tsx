import React, { useRef, useState } from 'react';
import { CLIENTS, formatCurrency, useFinOps } from '../context/FinOpsContext';
import { useGmail } from '../context/GmailContext';
import type { GmailMessage } from '../lib/gmailApi';
import type { WorkCompletionLineItem } from '../types/finops';
import { GoogleSignInButton } from './GoogleSignInButton';

export const WorkCompletionView: React.FC = () => {
  const {
    portalRole,
    firebaseUser,
    contractors,
    requests,
    invoices,
    draft,
    setDraft,
    saveWorkCompletionDraft,
    submitWorkCompletion,
    downloadInvoicePdf,
    setActiveTab,
  } = useFinOps();
  const { needsAuth, isLoggingIn, signInWithGoogle, fetchMessages } = useGmail();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [toast, setToast] = useState<{
    tone?: 'success' | 'error';
    message: string;
    submittedProjectId?: string;
  } | null>(null);
  const [gmailLookupOpen, setGmailLookupOpen] = useState(false);
  const [gmailLoading, setGmailLoading] = useState(false);
  const [gmailResults, setGmailResults] = useState<GmailMessage[]>([]);
  const [gmailError, setGmailError] = useState<string | null>(null);

  const isAdmin = portalRole === 'admin';
  const currentRequesterName = firebaseUser?.displayName || 'Elena Rostova';
  const currentRequesterEmail = firebaseUser?.email || 'elena.rostova@finops.internal';

  const visibleRequests = isAdmin
    ? requests
    : requests.filter(
        (r) =>
          (r.requesterEmail && r.requesterEmail === currentRequesterEmail) ||
          r.requesterName === currentRequesterName
      );

  const selectedClient =
    CLIENTS.find((c) => c.name === draft.clientName) || CLIENTS[0];
  const selectedContractor =
    contractors.find((c) => c.id === draft.contractorId) || contractors[0];

  const isTaxMissing = selectedContractor?.taxStatus === 'W-9 Missing';

  const grandTotal = draft.lines.reduce((sum, line) => {
    const lineTotal =
      line.pricingType === 'fixed'
        ? Number(line.rate) || 0
        : (Number(line.qty) || 0) * (Number(line.rate) || 0);
    return sum + lineTotal;
  }, 0);

  const totalContractorCost = draft.lines.reduce((sum, line) => {
    const unitCost =
      typeof line.contractorUnitCost === 'number'
        ? Number(line.contractorUnitCost) || 0
        : Math.round((Number(line.rate) || 0) * 0.6 * 100) / 100;
    const costTotal =
      line.pricingType === 'fixed'
        ? unitCost
        : (Number(line.qty) || 0) * unitCost;
    return sum + costTotal;
  }, 0);

  const updateLine = (
    id: string,
    patch: Partial<WorkCompletionLineItem>
  ) => {
    setDraft((prev) => ({
      ...prev,
      lines: prev.lines.map((line) =>
        line.id === id ? { ...line, ...patch } : line
      ),
    }));
  };

  const handlePricingTypeChange = (
    id: string,
    pricingType: 'fixed' | 'unit'
  ) => {
    setDraft((prev) => ({
      ...prev,
      lines: prev.lines.map((line) =>
        line.id === id
          ? {
              ...line,
              pricingType,
              qty: pricingType === 'fixed' ? 1 : line.qty || 1,
            }
          : line
      ),
    }));
  };

  const addLineItem = () => {
    const newLine: WorkCompletionLineItem = {
      id: `wcl-${Date.now()}`,
      description: '',
      pricingType: 'unit',
      qty: 1,
      rate: 150.0,
      contractorUnitCost: 90.0,
    };
    setDraft((prev) => ({
      ...prev,
      lines: [...prev.lines, newLine],
    }));
  };

  const removeLineItem = (id: string) => {
    if (draft.lines.length <= 1) return;
    setDraft((prev) => ({
      ...prev,
      lines: prev.lines.filter((l) => l.id !== id),
    }));
  };

  const handleFileReplace = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const mb = (file.size / (1024 * 1024)).toFixed(1);
    setDraft((prev) => ({
      ...prev,
      deliverableFileName: file.name,
      deliverableFileMeta: `${Number(mb) > 0 ? mb : '0.1'} MB · Uploaded Dec 10, 2026`,
    }));
  };

  const handleSaveDraft = () => {
    saveWorkCompletionDraft(draft);
    setToast({
      message: `Draft saved locally as ${draft.requestId}.`,
    });
  };

  const handleSubmit = () => {
    const { projectId } = submitWorkCompletion(draft);
    setToast({
      message: `Submitted ${projectId} to Admin Margin & Invoice Approval Queue.`,
      submittedProjectId: projectId,
    });
  };

  return (
    <main className="flex-1 p-6 sm:p-8 max-w-5xl w-full mx-auto flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="font-headline text-headline-md text-light-on-surface">
            Submit Completed Work for Billing
          </h2>
          <p className="font-body text-body-md text-light-on-surface-variant mt-1">
            Log delivered client milestones, verify contractor tax compliance, and route line items to Finance for margin review.
          </p>
        </div>
        <span
          role="status"
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-info-container text-on-info-container"
        >
          <span className="font-label text-label-md">
            Draft · {draft.requestId}
          </span>
        </span>
      </div>

      {/* Card 1: Engagement & Contractor Details */}
      <article className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-6 flex flex-col gap-5">
        <header className="border-b border-light-outline-variant pb-3 flex items-center justify-between gap-4">
          <div>
            <h3 className="font-headline text-title-lg text-light-on-surface">
              Engagement &amp; Contractor Details
            </h3>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Client billing entity, project reference, and assigned contractor tax status
            </p>
          </div>
        </header>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <label className="flex flex-col gap-1.5">
            <span className="font-label text-label-md text-light-on-surface">
              Client
            </span>
            <select
              value={draft.clientName}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, clientName: e.target.value }))
              }
              className="w-full px-3 py-2 rounded bg-light-surface-container-lowest border border-light-outline-variant text-body-md text-light-on-surface focus:outline-none focus:border-light-primary focus:ring-1 focus:ring-light-primary"
            >
              {CLIENTS.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
            <span className="font-body text-body-sm text-light-on-surface-variant">
              Billing: {selectedClient.billingEmail}
            </span>
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="font-label text-label-md text-light-on-surface">
              Project Reference
            </span>
            <input
              type="text"
              value={draft.projectRef}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, projectRef: e.target.value }))
              }
              className="w-full px-3 py-2 rounded bg-light-surface-container-lowest border border-light-outline-variant font-mono text-mono-md text-light-on-surface focus:outline-none focus:border-light-primary focus:ring-1 focus:ring-light-primary"
            />
            <span className="font-body text-body-sm text-light-on-surface-variant">
              Synced with Fina Money project tag
            </span>
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="font-label text-label-md text-light-on-surface">
              Completion Date
            </span>
            <input
              type="date"
              value={draft.completionDate}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  completionDate: e.target.value,
                }))
              }
              className="w-full px-3 py-2 rounded bg-light-surface-container-lowest border border-light-outline-variant text-body-md text-light-on-surface tabular-nums focus:outline-none focus:border-light-primary focus:ring-1 focus:ring-light-primary"
            />
            <span className="font-body text-body-sm text-light-on-surface-variant">
              Date client sign-off was received
            </span>
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-1 items-start">
          <label className="flex flex-col gap-1.5">
            <span className="font-label text-label-md text-light-on-surface">
              Assigned Contractor
            </span>
            <select
              value={draft.contractorId}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, contractorId: e.target.value }))
              }
              className="w-full px-3 py-2 rounded bg-light-surface-container-lowest border border-light-outline-variant text-body-md text-light-on-surface focus:outline-none focus:border-light-primary focus:ring-1 focus:ring-light-primary"
            >
              {contractors.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} — {c.classification} ({c.taxStatus})
                </option>
              ))}
            </select>
            <span className="font-body text-body-sm text-light-on-surface-variant">
              Select contractor to verify payout &amp; tax form eligibility
            </span>
          </label>

          <div className="flex flex-col gap-1.5">
            <span className="font-label text-label-md text-light-on-surface">
              Tax Classification &amp; Form Status
            </span>
            <div className="px-4 py-2.5 rounded bg-light-surface-container-low border border-light-outline-variant flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  role="status"
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-label text-label-md ${
                    selectedContractor?.classification === 'US 1099'
                      ? 'bg-info-container text-on-info-container'
                      : 'bg-light-surface-container text-light-on-surface-variant'
                  }`}
                >
                  {selectedContractor?.classification || 'Unassigned'}
                </span>
                <span
                  role="status"
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-label text-label-md ${
                    isTaxMissing
                      ? 'bg-light-error-container text-light-on-error-container'
                      : 'bg-success-container text-on-success-container'
                  }`}
                >
                  <span
                    className="material-symbols-outlined text-[14px]"
                    aria-hidden="true"
                  >
                    {isTaxMissing ? 'warning' : 'check_circle'}
                  </span>
                  <span>{selectedContractor?.taxStatus || 'Pending'}</span>
                </span>
              </div>
              <span
                className={`font-body text-body-sm ${
                  isTaxMissing
                    ? 'text-light-on-error-container'
                    : 'text-on-success-container'
                }`}
              >
                {isTaxMissing
                  ? 'Admin review required before payout'
                  : 'Cleared for Fina Money payout'}
              </span>
            </div>
          </div>
        </div>
      </article>

      {/* Card 2: Dynamic Line Items Table */}
      <article className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-6 flex flex-col gap-4">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="font-headline text-title-lg text-light-on-surface">
              Billable Deliverable Line Items
            </h3>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Supports Fixed Price flat fees or Per Unit (Quantity × Client Unit Rate) billing
            </p>
          </div>
          <button
            type="button"
            onClick={addLineItem}
            className="inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded bg-light-surface-container-lowest text-light-primary border border-light-outline-variant hover:bg-light-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary transition-colors duration-state-change whitespace-nowrap cursor-pointer"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              add
            </span>
            <span className="font-label text-label-lg">Add Deliverable Line</span>
          </button>
        </header>

        <div className="overflow-x-auto rounded-md border border-light-outline-variant bg-light-surface-container-lowest">
          <table className="w-full border-collapse text-left">
            <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
              <tr>
                <th scope="col" className="px-4 py-3 text-light-on-surface-variant">
                  <span className="font-label text-label-md">Deliverable Description</span>
                </th>
                <th scope="col" className="px-4 py-3 text-light-on-surface-variant w-40">
                  <span className="font-label text-label-md">Pricing Type</span>
                </th>
                <th scope="col" className="px-4 py-3 text-light-on-surface-variant w-24 text-right">
                  <span className="font-label text-label-md">Qty</span>
                </th>
                <th scope="col" className="px-4 py-3 text-light-on-surface-variant w-36 text-right">
                  <span className="font-label text-label-md">Client Rate ($)</span>
                </th>
                {isAdmin && (
                  <th scope="col" className="px-4 py-3 text-light-on-surface-variant w-36 text-right">
                    <span className="font-label text-label-md">Contractor Cost ($)</span>
                  </th>
                )}
                <th scope="col" className="px-4 py-3 text-light-on-surface-variant w-36 text-right">
                  <span className="font-label text-label-md">Billable Total</span>
                </th>
                <th scope="col" className="px-3 py-3 text-light-on-surface-variant w-12 text-center">
                  <span className="sr-only">Remove</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant/70">
              {draft.lines.map((line) => {
                const lineTotal =
                  line.pricingType === 'fixed'
                    ? Number(line.rate) || 0
                    : (Number(line.qty) || 0) * (Number(line.rate) || 0);
                const unitCost =
                  typeof line.contractorUnitCost === 'number'
                    ? line.contractorUnitCost
                    : Math.round((Number(line.rate) || 0) * 0.6 * 100) / 100;
                return (
                  <tr key={line.id}>
                    <td className="px-4 py-3">
                      <input
                        type="text"
                        value={line.description}
                        placeholder="Enter deliverable description"
                        onChange={(e) =>
                          updateLine(line.id, { description: e.target.value })
                        }
                        className="w-full px-2.5 py-1.5 rounded border border-light-outline-variant text-body-md text-light-on-surface focus:outline-none focus:border-light-primary focus:ring-1 focus:ring-light-primary"
                      />
                    </td>
                    <td className="px-4 py-3">
                      <select
                        value={line.pricingType}
                        onChange={(e) =>
                          handlePricingTypeChange(
                            line.id,
                            e.target.value as 'fixed' | 'unit'
                          )
                        }
                        className="w-full px-2.5 py-1.5 rounded border border-light-outline-variant text-body-sm text-light-on-surface focus:outline-none focus:border-light-primary focus:ring-1 focus:ring-light-primary"
                      >
                        <option value="fixed">Fixed Price (fixed_price)</option>
                        <option value="unit">Per Unit (per_unit)</option>
                      </select>
                    </td>
                    <td className="px-4 py-3">
                      <input
                        type="number"
                        min={1}
                        disabled={line.pricingType === 'fixed'}
                        value={line.qty}
                        onChange={(e) =>
                          updateLine(line.id, {
                            qty: Math.max(1, Number(e.target.value) || 0),
                          })
                        }
                        className={`w-full px-2.5 py-1.5 rounded border border-light-outline-variant text-right tabular-nums focus:outline-none focus:border-light-primary focus:ring-1 focus:ring-light-primary ${
                          line.pricingType === 'fixed'
                            ? 'bg-light-surface-container-low text-light-on-surface-variant'
                            : 'font-mono text-mono-md text-light-on-surface'
                        }`}
                      />
                    </td>
                    <td className="px-4 py-3">
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={line.rate}
                        onChange={(e) =>
                          updateLine(line.id, {
                            rate: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className="w-full px-2.5 py-1.5 rounded border border-light-outline-variant font-mono text-mono-md text-light-on-surface text-right tabular-nums focus:outline-none focus:border-light-primary focus:ring-1 focus:ring-light-primary"
                      />
                    </td>
                    {isAdmin && (
                      <td className="px-4 py-3">
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          aria-label="Contractor unit cost"
                          value={unitCost}
                          onChange={(e) =>
                            updateLine(line.id, {
                              contractorUnitCost: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className="w-full px-2.5 py-1.5 rounded border border-light-outline-variant font-mono text-mono-md text-light-on-surface text-right tabular-nums focus:outline-none focus:border-light-primary focus:ring-1 focus:ring-light-primary"
                        />
                      </td>
                    )}
                    <td className="px-4 py-3 text-right tabular-nums">
                      <span className="font-mono text-mono-md text-light-on-surface">
                        {formatCurrency(lineTotal)}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-center">
                      <button
                        type="button"
                        onClick={() => removeLineItem(line.id)}
                        disabled={draft.lines.length <= 1}
                        aria-label="Remove deliverable line"
                        className="inline-flex items-center justify-center w-8 h-8 rounded text-light-on-surface-variant hover:bg-light-error-container hover:text-light-on-error-container disabled:opacity-40 disabled:pointer-events-none transition-colors duration-state-change cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                          delete
                        </span>
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-2 px-1">
          <span className="font-body text-body-sm text-light-on-surface-variant">
            {isAdmin
              ? 'Admin view: live client billable total and internal contractor payout cost.'
              : 'Submitted work totals route to Admin Margin Approval (internal payouts hidden for Requesters).'}
          </span>
          <div className="flex flex-wrap items-center gap-3">
            {isAdmin && (
              <div className="flex items-baseline gap-3 bg-light-surface-container-low px-4 py-3 rounded border border-light-outline-variant">
                <span className="font-label text-label-md text-light-on-surface-variant">
                  Contractor Payout
                </span>
                <span className="font-mono text-mono-md text-light-on-surface tabular-nums font-semibold">
                  {formatCurrency(totalContractorCost)}
                </span>
              </div>
            )}
            <div className="flex items-baseline gap-4 bg-light-surface-container-low px-5 py-3 rounded border border-light-outline-variant">
              <span className="font-label text-label-md text-light-on-surface-variant">
                Live Client Total
              </span>
              <span className="font-headline text-headline-md text-light-primary tabular-nums">
                {formatCurrency(grandTotal)}
              </span>
            </div>
          </div>
        </div>
      </article>

      {/* Card 3: Proof of Work & Notes */}
      <article className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-6 flex flex-col gap-5">
        <header>
          <h3 className="font-headline text-title-lg text-light-on-surface">
            Proof of Work &amp; Delivery Notes
          </h3>
          <p className="font-body text-body-sm text-light-on-surface-variant">
            Attach a deliverable link or file export for audit trail
          </p>
        </header>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="flex flex-col gap-3">
            <label className="flex flex-col gap-1.5">
              <span className="font-label text-label-md text-light-on-surface">
                Proof of Work URL
              </span>
              <div className="relative flex items-center">
                <span
                  className="material-symbols-outlined text-[18px] text-light-on-surface-variant absolute left-3 pointer-events-none"
                  aria-hidden="true"
                >
                  link
                </span>
                <input
                  type="url"
                  value={draft.proofUrl}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, proofUrl: e.target.value }))
                  }
                  className="w-full pl-9 pr-3 py-2 rounded bg-light-surface-container-lowest border border-light-outline-variant text-body-md text-light-on-surface focus:outline-none focus:border-light-primary focus:ring-1 focus:ring-light-primary"
                />
              </div>
            </label>

            <div className="rounded-md border border-dashed border-light-outline-variant bg-light-surface-container-low p-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded bg-light-secondary-container text-light-on-secondary-container flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    upload_file
                  </span>
                </div>
                <div className="min-w-0">
                  <div className="font-label text-label-md text-light-on-surface truncate">
                    {draft.deliverableFileName}
                  </div>
                  <div className="font-body text-label-sm text-light-on-surface-variant tabular-nums">
                    {draft.deliverableFileMeta}
                  </div>
                </div>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                className="hidden"
                onChange={handleFileReplace}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface-container-lowest text-label-md font-label text-light-on-surface hover:bg-light-surface-container-low shrink-0 cursor-pointer"
              >
                Replace
              </button>
            </div>
          </div>

          <label className="flex flex-col gap-1.5">
            <span className="font-label text-label-md text-light-on-surface">
              Internal &amp; Billing Notes
            </span>
            <textarea
              rows={4}
              value={draft.notes}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, notes: e.target.value }))
              }
              className="w-full px-3 py-2 rounded bg-light-surface-container-lowest border border-light-outline-variant text-body-md text-light-on-surface focus:outline-none focus:border-light-primary focus:ring-1 focus:ring-light-primary"
            />
          </label>
        </div>
      </article>

      {/* Action Footer */}
      <div className="flex flex-wrap items-center justify-between gap-4 pt-2 pb-4">
        <div className="min-h-8 flex items-center">
          {toast && (
            <div
              className={`inline-flex flex-wrap items-center gap-3 font-label text-label-md px-3 py-1.5 rounded ${
                toast.tone === 'error'
                  ? 'bg-light-error-container text-light-on-error-container'
                  : 'text-on-success-container bg-success-container'
              }`}
            >
              <span>{toast.message}</span>
              {toast.submittedProjectId && isAdmin && (
                <button
                  type="button"
                  onClick={() => setActiveTab('approval-queue')}
                  className="underline font-semibold hover:opacity-80 cursor-pointer"
                >
                  Open Approval Queue
                </button>
              )}
            </div>
          )}
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleSaveDraft}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary transition-colors duration-state-change whitespace-nowrap cursor-pointer"
          >
            <span className="font-label text-label-lg">Save Draft</span>
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary transition-colors duration-state-change whitespace-nowrap cursor-pointer"
          >
            <span className="font-label text-label-lg">Submit for Approval</span>
          </button>
        </div>
      </div>

      {/* Role-Scoped Submission History */}
      <article className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-6 flex flex-col gap-4">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-light-outline-variant pb-3">
          <div>
            <h3 className="font-headline text-title-lg text-light-on-surface">
              {isAdmin ? 'Recent Work Completion Submissions' : 'My Submitted Work Requests'}
            </h3>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              {isAdmin
                ? 'All requester submissions with client billing and internal status.'
                : `Showing submissions by ${currentRequesterName}. Approved requests unlock PDF download for manual client delivery.`}
            </p>
          </div>
          <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
            {visibleRequests.length} submission(s)
          </span>
        </header>

        <div className="overflow-x-auto rounded border border-light-outline-variant">
          <table className="w-full border-collapse text-left">
            <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
              <tr>
                <th scope="col" className="px-4 py-2.5 font-label text-label-md text-light-on-surface-variant">
                  Project Ref
                </th>
                <th scope="col" className="px-4 py-2.5 font-label text-label-md text-light-on-surface-variant">
                  Client
                </th>
                <th scope="col" className="px-4 py-2.5 font-label text-label-md text-light-on-surface-variant text-right">
                  Billable Total
                </th>
                <th scope="col" className="px-4 py-2.5 font-label text-label-md text-light-on-surface-variant">
                  Status
                </th>
                <th scope="col" className="px-4 py-2.5 font-label text-label-md text-light-on-surface-variant text-right">
                  Invoice / Action
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant/70">
              {visibleRequests.map((req) => {
                const billableTotal = req.lines.reduce((sum, l) => sum + l.clientAmount, 0);
                const linkedInvoice = invoices.find((inv) => inv.projectId === req.id);
                return (
                  <tr key={req.id}>
                    <td className="px-4 py-3 font-mono text-mono-sm text-light-primary font-semibold whitespace-nowrap">
                      {req.id}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-label text-label-md text-light-on-surface">
                        {req.clientName}
                      </div>
                      <div className="font-body text-label-sm text-light-on-surface-variant">
                        {req.completionDate}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-mono-sm text-light-on-surface tabular-nums whitespace-nowrap">
                      {formatCurrency(billableTotal)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full font-label text-label-sm ${
                          req.status === 'approved'
                            ? 'bg-success-container text-on-success-container'
                            : req.status === 'rejected'
                            ? 'bg-light-error-container text-light-on-error-container'
                            : 'bg-warning-container text-on-warning-container'
                        }`}
                      >
                        {req.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      {linkedInvoice ? (
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await downloadInvoicePdf(linkedInvoice);
                              } catch (err) {
                                setToast({
                                  tone: 'error',
                                  message:
                                    err instanceof Error
                                      ? err.message
                                      : 'Failed to download invoice PDF.',
                                });
                              }
                            }}
                            className="px-2.5 py-1 rounded border border-light-outline-variant bg-light-surface-container-lowest font-label text-label-sm text-light-primary hover:bg-light-surface-container-low cursor-pointer"
                          >
                            Download PDF
                          </button>
                          <button
                            type="button"
                            onClick={() => setActiveTab('invoices')}
                            className="px-2.5 py-1 rounded bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container cursor-pointer"
                          >
                            {linkedInvoice.status === 'awaiting' ? 'Confirm Sent' : 'View Invoice'}
                          </button>
                        </div>
                      ) : (
                        <span className="font-body text-label-sm text-light-on-surface-variant">
                          {req.status === 'rejected' ? 'Rejected' : 'Awaiting Admin Approval'}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
              {visibleRequests.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center font-body text-body-sm text-light-on-surface-variant">
                    No submissions found for your requester account.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </article>
    </main>
  );
};
