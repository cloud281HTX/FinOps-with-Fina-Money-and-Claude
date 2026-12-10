import React, { useMemo, useRef, useState } from 'react';
import { formatCurrency, useFinOps } from '../context/FinOpsContext';
import type { PortalTab } from '../types/finops';

type MatchEntityType = 'request' | 'invoice' | 'contractor' | 'audit';

interface SearchCandidate {
  id: string;
  type: MatchEntityType;
  title: string;
  subtitle: string;
  text: string;
  routeTab: PortalTab;
  statusLabel: string;
}

interface SearchMatchResult extends SearchCandidate {
  score: number;
}

const EXAMPLE_QUERIES = [
  'Contractor payout held due to missing US tax form',
  'Overdue healthcare or SaaS client invoice needing collection follow-up',
  'Q4 ledger reconciliation and Claude Pro transaction categorization audit',
  'Revenue recognition schedule verified against Fina Money GL',
];

const TYPE_META: Record<MatchEntityType, { label: string; icon: string; badgeClass: string }> = {
  request: {
    label: 'Approval Request',
    icon: 'fact_check',
    badgeClass: 'bg-info-container text-on-info-container',
  },
  invoice: {
    label: 'Invoice & AR',
    icon: 'receipt_long',
    badgeClass: 'bg-light-secondary-container text-light-on-secondary-container',
  },
  contractor: {
    label: 'Contractor',
    icon: 'badge',
    badgeClass: 'bg-warning-container text-on-warning-container',
  },
  audit: {
    label: 'Audit Log',
    icon: 'sync_alt',
    badgeClass: 'bg-success-container text-on-success-container',
  },
};

export const SmartSearchView: React.FC = () => {
  const { requests, invoices, contractors, auditLogs, setActiveTab } = useFinOps();
  const [queryText, setQueryText] = useState('');
  const [filterType, setFilterType] = useState<'all' | MatchEntityType>('all');
  const [mediaFile, setMediaFile] = useState<{
    name: string;
    mimeType: string;
    base64Data: string;
    previewUrl: string;
    kind: 'image' | 'audio';
  } | null>(null);
  const [results, setResults] = useState<SearchMatchResult[] | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const candidates = useMemo<SearchCandidate[]>(() => {
    const list: SearchCandidate[] = [];

    requests.forEach((r) => {
      const billable = r.lines.reduce((s, l) => s + l.clientAmount, 0);
      const cost = r.lines.reduce((s, l) => s + l.costAmount, 0);
      const lineDesc = r.lines.map((l) => l.description).join('; ');
      list.push({
        id: `req_${r.id}`,
        type: 'request',
        title: `${r.id} · ${r.clientName}`,
        subtitle: `Requester: ${r.requesterName} · Contractor: ${r.contractorId} · Billable ${formatCurrency(billable)} / Cost ${formatCurrency(cost)}`,
        text: `Approval Request ${r.id} for client ${r.clientName} (${r.billingEmail}). Deliverables: ${lineDesc}. Notes: ${r.notes}. File: ${r.deliverableFileName}. Status: ${r.status}, Fina sync: ${r.finaSyncStatus}.`,
        routeTab: 'approval-queue',
        statusLabel: r.status === 'pending_approval' ? 'Pending Approval' : r.finaSyncStatus,
      });
    });

    invoices.forEach((inv) => {
      list.push({
        id: `inv_${inv.id}`,
        type: 'invoice',
        title: `${inv.id} · ${inv.clientName}`,
        subtitle: `Amount ${formatCurrency(inv.amount)} · Due ${inv.dueDate} · ${inv.collectionStage}`,
        text: `Invoice ${inv.id} for project ${inv.projectId}, client ${inv.clientName} (${inv.billingEmail}), amount ${formatCurrency(inv.amount)}, status ${inv.status}, collection stage ${inv.collectionStage}, sent proof verified: ${Boolean(inv.sentProof?.verified)}, PDF ${inv.pdfFileName}.`,
        routeTab: 'invoices',
        statusLabel: inv.collectionStage,
      });
    });

    contractors.forEach((c) => {
      list.push({
        id: `con_${c.id}`,
        type: 'contractor',
        title: `${c.name} · ${c.classification}`,
        subtitle: `${c.email} · Pending payout ${formatCurrency(c.pendingPayout)} · TIN ${c.tinLast4}`,
        text: `Contractor ${c.name} (${c.email}), classification ${c.classification}, tax status ${c.taxStatus}, last verified ${c.lastVerified}, pending payout ${formatCurrency(c.pendingPayout)}, tax form ${c.taxFormFileName || 'missing'}.`,
        routeTab: 'contractors',
        statusLabel: c.taxStatus,
      });
    });

    auditLogs.forEach((log) => {
      list.push({
        id: `log_${log.id}`,
        type: 'audit',
        title: `${log.entity} · ${log.pipelineStep}`,
        subtitle: `${log.timestamp} · GL ${log.glLedger} · ${log.eventId}`,
        text: `Audit event ${log.eventId} for ${log.entity}. Step: ${log.pipelineStep}. GL Ledger: ${log.glLedger}. Status: ${log.statusLabel}. Summary: ${log.payloadSummary || ''}.`,
        routeTab: 'audit-log',
        statusLabel: log.statusLabel,
      });
    });

    return list;
  }, [requests, invoices, contractors, auditLogs]);

  const handleFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);

    const isImage = file.type.startsWith('image/');
    const isAudio = file.type.startsWith('audio/');
    if (!isImage && !isAudio) {
      setErrorMsg('Please select an image (PNG/JPEG/WebP) or audio file (MP3/WAV/OGG/WebM).');
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      setErrorMsg('Attachment must be under 10 MB for embedding.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : '';
      setMediaFile({
        name: file.name,
        mimeType: file.type,
        base64Data: base64,
        previewUrl: dataUrl,
        kind: isImage ? 'image' : 'audio',
      });
    };
    reader.readAsDataURL(file);
  };

  const runSearch = async (overrideQuery?: string) => {
    const q = (overrideQuery ?? queryText).trim();
    if (!q && !mediaFile) {
      setErrorMsg('Enter a search phrase or attach an image/audio file to match.');
      return;
    }
    if (overrideQuery) setQueryText(overrideQuery);
    setErrorMsg(null);
    setIsSearching(true);

    try {
      const res = await fetch('/api/embeddings/match', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          queryText: q,
          queryMedia: mediaFile
            ? { data: mediaFile.base64Data, mimeType: mediaFile.mimeType }
            : undefined,
          candidates,
        }),
      });
      const payload = (await res.json()) as {
        matches?: SearchMatchResult[];
        error?: string;
      };
      if (!res.ok) {
        throw new Error(payload.error || 'Semantic search failed.');
      }
      setResults(payload.matches || []);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to compute semantic similarity.');
    } finally {
      setIsSearching(false);
    }
  };

  const filteredResults = useMemo(() => {
    if (!results) return null;
    if (filterType === 'all') return results;
    return results.filter((r) => r.type === filterType);
  }, [results, filterType]);

  return (
    <main className="flex-1 p-4 sm:p-8 max-w-6xl w-full mx-auto flex flex-col gap-6">
      <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-6 flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-headline text-headline-sm text-light-on-surface">
              Multimodal Semantic Search & Cosine Similarity Matching
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
              Powered server-side by <span className="font-mono">gemini-embedding-2</span> across approval requests, invoices, contractor W-9 records, and Fina Money sync logs.
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-full bg-info-container text-on-info-container font-mono text-mono-sm">
            gemini-embedding-2
          </span>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            runSearch();
          }}
          className="flex flex-col sm:flex-row gap-3"
        >
          <div className="relative flex-1">
            <span
              className="material-symbols-outlined text-[20px] text-light-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            >
              search
            </span>
            <input
              type="text"
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              placeholder="Search by meaning, invoice context, compliance issue, or attach receipt/audio..."
              className="w-full pl-10 pr-4 py-2.5 rounded border border-light-outline-variant bg-light-surface-container-lowest font-body text-body-md text-light-on-surface focus:outline-none focus:border-light-primary"
            />
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,audio/*"
            onChange={handleFilePick}
            className="hidden"
          />

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded border border-light-outline-variant bg-light-surface-container-lowest font-label text-label-md text-light-on-surface hover:bg-light-surface-container-low cursor-pointer shrink-0"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              attach_file
            </span>
            <span>Attach Image / Audio</span>
          </button>

          <button
            type="submit"
            disabled={isSearching}
            className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container disabled:opacity-50 cursor-pointer shrink-0"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              manage_search
            </span>
            <span>{isSearching ? 'Ranking...' : 'Rank Matches'}</span>
          </button>
        </form>

        {mediaFile && (
          <div className="p-3 rounded border border-light-outline-variant bg-light-surface-container-low flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              {mediaFile.kind === 'image' ? (
                <img
                  src={mediaFile.previewUrl}
                  alt={mediaFile.name}
                  className="w-12 h-12 rounded object-cover border border-light-outline-variant"
                />
              ) : (
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-[22px] text-light-primary" aria-hidden="true">
                    graphic_eq
                  </span>
                  <audio controls src={mediaFile.previewUrl} className="h-8" />
                </div>
              )}
              <div>
                <div className="font-label text-label-md text-light-on-surface">
                  {mediaFile.name}
                </div>
                <div className="font-mono text-mono-sm text-light-on-surface-variant">
                  {mediaFile.mimeType} · Multimodal embedding active
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setMediaFile(null);
                if (fileInputRef.current) fileInputRef.current.value = '';
              }}
              className="px-2.5 py-1 rounded border border-light-outline-variant bg-light-surface-container-lowest font-label text-label-sm text-light-on-surface hover:bg-light-surface-container-low cursor-pointer"
            >
              Remove
            </button>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <span className="font-label text-label-sm text-light-on-surface-variant">
            Try semantic queries:
          </span>
          {EXAMPLE_QUERIES.map((ex) => (
            <button
              key={ex}
              type="button"
              onClick={() => runSearch(ex)}
              className="px-2.5 py-1 rounded border border-light-outline-variant bg-light-surface-container-low hover:bg-light-surface-container text-left font-body text-body-sm text-light-on-surface cursor-pointer"
            >
              {ex}
            </button>
          ))}
        </div>

        {errorMsg && (
          <div className="px-3.5 py-2.5 rounded bg-light-error-container text-light-on-error-container font-body text-body-sm">
            {errorMsg}
          </div>
        )}
      </section>

      {filteredResults && (
        <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-light-outline-variant flex flex-wrap items-center justify-between gap-3 bg-light-surface-container-low/50">
            <div className="font-headline text-title-md text-light-on-surface">
              Ranked Results ({filteredResults.length})
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'request', label: 'Requests' },
                  { id: 'invoice', label: 'Invoices' },
                  { id: 'contractor', label: 'Contractors' },
                  { id: 'audit', label: 'Audit Logs' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterType(tab.id)}
                  className={`px-3 py-1 rounded font-label text-label-sm transition-colors cursor-pointer ${
                    filterType === tab.id
                      ? 'bg-light-primary text-light-on-primary'
                      : 'bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface hover:bg-light-surface-container-low'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="divide-y divide-light-outline-variant">
            {filteredResults.map((item, idx) => {
              const meta = TYPE_META[item.type];
              const pct = Math.max(0, Math.min(100, item.score * 100)).toFixed(1);
              return (
                <div
                  key={item.id}
                  className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-light-surface-container-low/40 transition-colors"
                >
                  <div className="flex flex-col gap-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-mono-sm text-light-on-surface-variant">
                        #{idx + 1}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-label text-label-sm ${meta.badgeClass}`}
                      >
                        <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                          {meta.icon}
                        </span>
                        <span>{meta.label}</span>
                      </span>
                      <span className="px-2 py-0.5 rounded border border-light-outline-variant font-label text-label-sm text-light-on-surface">
                        {item.statusLabel}
                      </span>
                    </div>
                    <h3 className="font-headline text-title-md text-light-on-surface">
                      {item.title}
                    </h3>
                    <p className="font-body text-body-sm text-light-on-surface-variant">
                      {item.subtitle}
                    </p>
                  </div>

                  <div className="flex items-center gap-4 shrink-0">
                    <div className="text-right">
                      <div className="font-mono text-title-md text-light-primary tabular-nums">
                        {pct}%
                      </div>
                      <div className="font-label text-label-sm text-light-on-surface-variant">
                        Cosine Match
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab(item.routeTab)}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded border border-light-outline-variant bg-light-surface-container-lowest font-label text-label-md text-light-on-surface hover:bg-light-surface-container-low cursor-pointer"
                    >
                      <span>Open</span>
                      <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                        arrow_forward
                      </span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </main>
  );
};
