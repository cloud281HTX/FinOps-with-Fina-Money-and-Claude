import React, { useRef, useState } from 'react';
import { formatCurrency, useFinOps } from '../context/FinOpsContext';
import { useGmail } from '../context/GmailContext';
import type { Contractor } from '../types/finops';

type ContractorFilter = 'all' | '1099' | 'foreign' | 'missing';

export const ContractorTaxView: React.FC = () => {
  const { contractors, missingTaxCount, uploadContractorTaxForm } = useFinOps();
  const { needsAuth, confirmAndCreateContact } = useGmail();
  const [filter, setFilter] = useState<ContractorFilter>('all');
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);
  const [contactSyncError, setContactSyncError] = useState<string | null>(null);
  const [syncingContactId, setSyncingContactId] = useState<string | null>(null);
  const [viewContractor, setViewContractor] = useState<Contractor | null>(null);
  const [uploadTargetId, setUploadTargetId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const usCount = contractors.filter((c) => c.classification === 'US 1099').length;
  const foreignCount = contractors.filter(
    (c) => c.classification === 'Foreign Contractor'
  ).length;
  const missingContractors = contractors.filter(
    (c) => c.taxStatus === 'W-9 Missing'
  );
  const heldPayoutTotal = missingContractors.reduce(
    (sum, c) => sum + c.pendingPayout,
    0
  );

  const filteredContractors = contractors.filter((c) => {
    if (filter === 'all') return true;
    if (filter === '1099') return c.classification === 'US 1099';
    if (filter === 'foreign') return c.classification === 'Foreign Contractor';
    if (filter === 'missing') return c.taxStatus === 'W-9 Missing';
    return true;
  });

  const handleUploadClick = (contractor: Contractor) => {
    setUploadTargetId(contractor.id);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
      fileInputRef.current.click();
    }
  };

  const handleFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!uploadTargetId) return;
    const contractor = contractors.find((c) => c.id === uploadTargetId);
    if (!contractor) return;
    uploadContractorTaxForm(contractor.id, file?.name);
    setBannerMsg(
      `W-9 uploaded for ${contractor.name}. Payout hold (${formatCurrency(
        contractor.pendingPayout
      )}) released in Fina Money.`
    );
    setUploadTargetId(null);
  };

  const handleQuickVerify = (contractor: Contractor) => {
    uploadContractorTaxForm(contractor.id);
    setBannerMsg(
      `W-9 uploaded for ${contractor.name}. Payout hold (${formatCurrency(
        contractor.pendingPayout
      )}) released in Fina Money.`
    );
  };

  const handleSyncToGoogleContacts = async (contractor: Contractor) => {
    setSyncingContactId(contractor.id);
    setContactSyncError(null);
    try {
      const parts = contractor.name.trim().split(/\s+/);
      const givenName = parts[0] || contractor.name;
      const familyName = parts.slice(1).join(' ');
      const created = await confirmAndCreateContact({
        givenName,
        familyName,
        email: contractor.email,
        organization: 'FinOps Portal Contractor',
        title: contractor.classification,
      });
      if (created) {
        setBannerMsg(`Synced ${contractor.name} to Google Contacts.`);
      }
    } catch (err) {
      setContactSyncError(
        err instanceof Error ? err.message : 'Failed to sync contractor to Google Contacts.'
      );
    } finally {
      setSyncingContactId(null);
    }
  };

  const filterButtons: Array<{
    key: ContractorFilter;
    label: string;
    pillClass: string;
  }> = [
    {
      key: 'all',
      label: `All Contractors (${contractors.length})`,
      pillClass: 'bg-light-primary text-light-on-primary',
    },
    {
      key: '1099',
      label: 'US 1099',
      pillClass: 'bg-info-container text-on-info-container',
    },
    {
      key: 'foreign',
      label: 'Foreign (W-8BEN)',
      pillClass: 'bg-light-surface-container text-light-on-surface-variant',
    },
    {
      key: 'missing',
      label: `Missing Tax Form (${missingTaxCount})`,
      pillClass: 'bg-light-error-container text-light-on-error-container',
    },
  ];

  return (
    <main className="flex-1 p-6 sm:p-8 flex flex-col gap-6">
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,image/*"
        onChange={handleFileSelected}
        className="hidden"
      />

      {/* KPI Summary Row */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <article className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-5 flex flex-col gap-1">
          <span className="font-label text-label-md text-light-on-surface-variant">
            Active Contractors
          </span>
          <span className="font-headline text-headline-md text-light-on-surface tabular-nums">
            {contractors.length}
          </span>
          <span className="font-body text-body-sm text-light-on-surface-variant">
            {usCount} US 1099 · {foreignCount} Foreign (W-8BEN)
          </span>
        </article>

        <article className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-5 flex flex-col gap-1">
          <span className="font-label text-label-md text-light-on-surface-variant">
            Tax Compliance Holds
          </span>
          <span
            className={`font-headline text-headline-md tabular-nums ${
              missingTaxCount > 0
                ? 'text-light-on-error-container'
                : 'text-on-success-container'
            }`}
          >
            {missingTaxCount} Missing W-9
          </span>
          <span
            className={`font-body text-body-sm ${
              missingTaxCount > 0
                ? 'text-light-on-error-container'
                : 'text-on-success-container'
            }`}
          >
            {missingTaxCount > 0
              ? `${missingContractors.map((c) => c.name).join(', ')} (PRJ-2026-048)`
              : 'All contractors verified for payout'}
          </span>
        </article>

        <article className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-5 flex flex-col gap-1">
          <span className="font-label text-label-md text-light-on-surface-variant">
            Payouts Held Pending Tax Form
          </span>
          <span className="font-headline text-headline-md text-light-on-surface tabular-nums">
            {formatCurrency(heldPayoutTotal)}
          </span>
          <span className="font-body text-body-sm text-light-on-surface-variant">
            Auto-releases in Fina Money on upload
          </span>
        </article>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          {filterButtons.map((btn) => {
            const active = filter === btn.key;
            return (
              <button
                key={btn.key}
                type="button"
                onClick={() => setFilter(btn.key)}
                className={`px-3.5 py-1.5 rounded-full font-label text-label-md transition-all cursor-pointer ${
                  btn.pillClass
                } ${active ? 'ring-2 ring-light-primary' : 'hover:opacity-90'}`}
              >
                {btn.label}
              </button>
            );
          })}
        </div>
        {bannerMsg && (
          <div className="rounded px-3 py-1.5 bg-success-container text-on-success-container font-label text-label-md">
            {bannerMsg}
          </div>
        )}
        {contactSyncError && (
          <div className="rounded px-3 py-1.5 bg-light-error-container text-light-on-error-container font-label text-label-md">
            {contactSyncError}
          </div>
        )}
      </div>

      {/* Directory Table */}
      <div className="overflow-x-auto rounded-md border border-light-outline-variant bg-light-surface-container-lowest">
        <table className="w-full border-collapse text-left">
          <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
            <tr>
              <th scope="col" className="px-4 py-3 text-light-on-surface-variant">
                <span className="font-label text-label-md">Contractor</span>
              </th>
              <th scope="col" className="px-4 py-3 text-light-on-surface-variant">
                <span className="font-label text-label-md">Classification</span>
              </th>
              <th scope="col" className="px-4 py-3 text-light-on-surface-variant">
                <span className="font-label text-label-md">Tax Form Status</span>
              </th>
              <th scope="col" className="px-4 py-3 text-light-on-surface-variant">
                <span className="font-label text-label-md">Last Verified</span>
              </th>
              <th scope="col" className="px-4 py-3 text-light-on-surface-variant text-right">
                <span className="font-label text-label-md">Pending Payout</span>
              </th>
              <th scope="col" className="px-4 py-3 text-light-on-surface-variant text-right">
                <span className="font-label text-label-md">Action</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-light-outline-variant/70">
            {filteredContractors.map((contractor) => {
              const isMissing = contractor.taxStatus === 'W-9 Missing';
              const isUS = contractor.classification === 'US 1099';
              return (
                <tr
                  key={contractor.id}
                  className={isMissing ? 'bg-light-error-container/20' : ''}
                >
                  <td className="px-4 py-3.5">
                    <div className="font-label text-label-md text-light-on-surface">
                      {contractor.name}
                    </div>
                    <div className="font-body text-body-sm text-light-on-surface-variant">
                      {contractor.email}
                    </div>
                  </td>
                  <td className="px-4 py-3.5 whitespace-nowrap">
                    <span
                      className={`inline-flex items-center px-2.5 py-0.5 rounded-full font-label text-label-sm ${
                        isUS
                          ? 'bg-info-container text-on-info-container'
                          : 'bg-light-surface-container text-light-on-surface-variant'
                      }`}
                    >
                      {contractor.classification}
                    </span>
                  </td>
                  <td className="px-4 py-3.5 whitespace-nowrap">
                    {isMissing ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-light-error-container text-light-on-error-container font-label text-label-sm">
                        <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                          warning
                        </span>
                        <span>W-9 Missing</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-success-container text-on-success-container font-label text-label-sm">
                        <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                          check_circle
                        </span>
                        <span>{contractor.taxStatus}</span>
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3.5 font-mono text-mono-sm text-light-on-surface tabular-nums whitespace-nowrap">
                    {contractor.lastVerified}
                  </td>
                  <td
                    className={`px-4 py-3.5 text-right font-mono text-mono-md tabular-nums whitespace-nowrap ${
                      isMissing
                        ? 'text-light-on-error-container'
                        : 'text-light-on-surface'
                    }`}
                  >
                    {formatCurrency(contractor.pendingPayout)}
                    {isMissing ? ' (Held)' : ''}
                  </td>
                  <td className="px-4 py-3.5 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-2">
                      {!needsAuth && (
                        <button
                          type="button"
                          disabled={syncingContactId === contractor.id}
                          onClick={() => handleSyncToGoogleContacts(contractor)}
                          title="Save to Google Contacts"
                          aria-label={`Save ${contractor.name} to Google Contacts`}
                          className="px-2.5 py-1.5 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface hover:bg-light-surface-container-low disabled:opacity-50 font-label text-label-sm cursor-pointer inline-flex items-center gap-1"
                        >
                          <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                            person_add
                          </span>
                          <span>
                            {syncingContactId === contractor.id ? 'Syncing...' : 'Contact'}
                          </span>
                        </button>
                      )}
                      {isMissing ? (
                        <>
                          <button
                            type="button"
                            onClick={() => handleQuickVerify(contractor)}
                            className="px-3 py-1.5 rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container whitespace-nowrap cursor-pointer"
                          >
                            Upload W-9
                          </button>
                          <button
                            type="button"
                            onClick={() => handleUploadClick(contractor)}
                            title="Choose file from computer"
                            aria-label="Choose W-9 file from computer"
                            className="px-2 py-1.5 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface hover:bg-light-surface-container-low cursor-pointer"
                          >
                            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                              upload_file
                            </span>
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setViewContractor(contractor)}
                          className="px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface-container-lowest font-label text-label-md text-light-on-surface hover:bg-light-surface-container-low whitespace-nowrap cursor-pointer"
                        >
                          {isUS ? 'View W-9' : 'View W-8BEN'}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
            {filteredContractors.length === 0 && (
              <tr>
                <td
                  colSpan={6}
                  className="px-4 py-10 text-center font-body text-body-sm text-light-on-surface-variant"
                >
                  No contractors match this compliance filter.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* View Tax Form Modal */}
      {viewContractor && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-40 bg-light-scrim/40 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md bg-light-surface-container-lowest rounded-lg border border-light-outline-variant shadow-xl overflow-hidden">
            <div className="p-5 border-b border-light-outline-variant flex items-start justify-between gap-4">
              <div>
                <h3 className="font-headline text-headline-sm text-light-on-surface">
                  {viewContractor.classification === 'US 1099'
                    ? 'Verified Form W-9'
                    : 'Verified Form W-8BEN'}
                </h3>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  {viewContractor.name} · {viewContractor.email}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewContractor(null)}
                aria-label="Close dialog"
                className="inline-flex items-center justify-center w-8 h-8 rounded text-light-on-surface-variant hover:bg-light-surface-container-low cursor-pointer"
              >
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                  close
                </span>
              </button>
            </div>
            <div className="p-5 flex flex-col gap-3 text-body-sm">
              <div className="flex justify-between py-2 border-b border-light-outline-variant/60">
                <span className="text-light-on-surface-variant">Document File</span>
                <span className="font-mono text-light-on-surface">
                  {viewContractor.taxFormFileName}
                </span>
              </div>
              <div className="flex justify-between py-2 border-b border-light-outline-variant/60">
                <span className="text-light-on-surface-variant">TIN / Tax ID (Masked)</span>
                <span className="font-mono text-light-on-surface">
                  •••-••-{viewContractor.tinLast4}
                </span>
              </div>
              <div className="flex justify-between py-2 border-b border-light-outline-variant/60">
                <span className="text-light-on-surface-variant">Verified On</span>
                <span className="font-mono text-light-on-surface tabular-nums">
                  {viewContractor.lastVerified}
                </span>
              </div>
              <div className="flex justify-between py-2">
                <span className="text-light-on-surface-variant">Fina Money Payouts</span>
                <span className="px-2 py-0.5 rounded-full bg-success-container text-on-success-container font-label text-label-sm">
                  Eligible &amp; Cleared
                </span>
              </div>
            </div>
            <div className="p-4 bg-light-surface-container-low border-t border-light-outline-variant flex justify-end">
              <button
                type="button"
                onClick={() => setViewContractor(null)}
                className="px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
};
