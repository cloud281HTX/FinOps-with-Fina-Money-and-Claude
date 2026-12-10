import React, { useMemo, useRef, useState } from 'react';
import { formatCurrency, useFinOps } from '../context/FinOpsContext';
import {
  autoMapColumns,
  detectAccountingSource,
  ENTITY_FIELD_SPECS,
  getCsvTemplate,
  parseCsvText,
  transformMappedRows,
  type AccountingSource,
  type ImportTargetEntity,
} from '../lib/accountingCsv';

export const AccountingCsvImportView: React.FC = () => {
  const { contractors, importAccountingRecords, setActiveTab } = useFinOps();

  const [source, setSource] = useState<AccountingSource>('quickbooks');
  const [target, setTarget] = useState<ImportTargetEntity>('invoices');
  const [fileName, setFileName] = useState<string>('');
  const [headers, setHeaders] = useState<string[]>([]);
  const [rows, setRows] = useState<Record<string, string>[]>([]);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [defaultContractorId, setDefaultContractorId] = useState<string>(
    contractors[0]?.id || 'marcus'
  );
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [statusBanner, setStatusBanner] = useState<{
    tone: 'success' | 'error';
    message: string;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const fieldSpecs = ENTITY_FIELD_SPECS[target];

  const loadParsedCsv = (csvText: string, name: string) => {
    const parsed = parseCsvText(csvText);
    if (parsed.headers.length === 0 || parsed.rows.length === 0) {
      setStatusBanner({
        tone: 'error',
        message: 'CSV file must contain a header row and at least one data row.',
      });
      return;
    }

    const detected = detectAccountingSource(parsed.headers);
    setSource(detected);
    setFileName(name);
    setHeaders(parsed.headers);
    setRows(parsed.rows);
    setMapping(autoMapColumns(parsed.headers, target));
    setStatusBanner(null);
  };

  const handleTargetChange = (nextTarget: ImportTargetEntity) => {
    setTarget(nextTarget);
    setStatusBanner(null);
    if (headers.length > 0) {
      setMapping(autoMapColumns(headers, nextTarget));
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setStatusBanner({
        tone: 'error',
        message: 'CSV file exceeds 2 MB limit.',
      });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      loadParsedCsv(String(reader.result || ''), file.name);
    };
    reader.readAsText(file);
  };

  const handleDownloadTemplate = (templateSource: AccountingSource) => {
    const tpl = getCsvTemplate(templateSource, target);
    const blob = new Blob([tpl.content], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = tpl.fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleLoadSample = (sampleSource: AccountingSource) => {
    const tpl = getCsvTemplate(sampleSource, target);
    loadParsedCsv(tpl.content, tpl.fileName);
  };

  const missingRequiredFields = useMemo(
    () => fieldSpecs.filter((f) => f.required && !mapping[f.key]),
    [fieldSpecs, mapping]
  );

  const preview = useMemo(() => {
    if (rows.length === 0) return null;
    return transformMappedRows({
      rows,
      mapping,
      target,
      source,
      defaultContractorId: defaultContractorId || contractors[0]?.id || 'marcus',
    });
  }, [rows, mapping, target, source, defaultContractorId, contractors]);

  const totalPrepared = preview
    ? preview.invoices.length + preview.contractors.length + preview.requests.length
    : 0;

  const handleImport = () => {
    if (!preview || totalPrepared === 0 || missingRequiredFields.length > 0) return;

    const result = importAccountingRecords({
      source,
      invoices: preview.invoices,
      contractors: preview.contractors,
      requests: preview.requests,
    });

    if (result.importedCount === 0) {
      setStatusBanner({
        tone: 'error',
        message:
          result.skippedDuplicates > 0
            ? `All ${result.skippedDuplicates} row(s) already exist in your FinOps workspace.`
            : 'No valid rows found to import.',
      });
      return;
    }

    setStatusBanner({
      tone: 'success',
      message: `Imported ${result.importedCount} ${
        source === 'xero' ? 'Xero' : 'QuickBooks'
      } record(s) into FinOps & Audit Log${
        result.skippedDuplicates > 0
          ? ` (${result.skippedDuplicates} duplicate IDs skipped)`
          : ''
      }.`,
    });
  };

  const targetDestinationTab =
    target === 'invoices'
      ? 'invoices'
      : target === 'contractors'
      ? 'contractors'
      : 'approval-queue';

  return (
    <main className="flex-1 p-4 sm:p-8 max-w-6xl w-full mx-auto flex flex-col gap-6">
      {/* Step 1: Accounting Source, Target & Downloadable Mapping Template */}
      <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-6 flex flex-col gap-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="font-headline text-headline-sm text-light-on-surface">
              QuickBooks & Xero CSV Importer
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
              Upload CSV exports from QuickBooks Online or Xero, review the field-mapping template, and sync records into your FinOps ledger.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleDownloadTemplate('quickbooks')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded border border-light-outline-variant bg-light-surface-container-lowest font-label text-label-md text-light-on-surface hover:bg-light-surface-container-low cursor-pointer"
            >
              <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
                download
              </span>
              <span>QuickBooks Template</span>
            </button>
            <button
              type="button"
              onClick={() => handleDownloadTemplate('xero')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded border border-light-outline-variant bg-light-surface-container-lowest font-label text-label-md text-light-on-surface hover:bg-light-surface-container-low cursor-pointer"
            >
              <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
                download
              </span>
              <span>Xero Template</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="flex flex-col gap-1.5">
            <span className="font-label text-label-md text-light-on-surface">
              Accounting Source Format
            </span>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { id: 'quickbooks', label: 'QuickBooks Online' },
                  { id: 'xero', label: 'Xero Accounting' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSource(item.id)}
                  className={`px-3 py-2.5 rounded border font-label text-label-md transition-colors cursor-pointer ${
                    source === item.id
                      ? 'border-light-primary bg-light-primary text-light-on-primary'
                      : 'border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface hover:bg-light-surface-container-low'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="font-label text-label-md text-light-on-surface">
              FinOps Destination Entity
            </span>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'invoices', label: 'Invoices' },
                  { id: 'contractors', label: 'Contractors' },
                  { id: 'requests', label: 'Approvals' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleTargetChange(item.id)}
                  className={`px-3 py-2.5 rounded border font-label text-label-md transition-colors cursor-pointer ${
                    target === item.id
                      ? 'border-light-primary bg-light-primary text-light-on-primary'
                      : 'border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface hover:bg-light-surface-container-low'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Field Mapping Reference Template Table */}
        <div className="rounded-lg border border-light-outline-variant overflow-hidden">
          <div className="px-4 py-3 bg-light-surface-container-low border-b border-light-outline-variant flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-headline text-title-md text-light-on-surface">
                Field Mapping Template Guide ({target === 'invoices' ? 'Invoices & AR' : target === 'contractors' ? 'Contractors & 1099 / W-9' : 'Approval Requests'})
              </h3>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Use these exact column names in QuickBooks or Xero exports for automatic zero-click mapping.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleLoadSample('quickbooks')}
                className="px-2.5 py-1 rounded border border-light-outline-variant bg-light-surface-container-lowest font-label text-label-sm text-light-on-surface hover:bg-light-surface-container cursor-pointer"
              >
                Load QB Sample
              </button>
              <button
                type="button"
                onClick={() => handleLoadSample('xero')}
                className="px-2.5 py-1 rounded border border-light-outline-variant bg-light-surface-container-lowest font-label text-label-sm text-light-on-surface hover:bg-light-surface-container cursor-pointer"
              >
                Load Xero Sample
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-light-outline-variant bg-light-surface-container-low/40 font-label text-label-sm text-light-on-surface-variant">
                  <th className="py-2.5 px-4">FinOps Field</th>
                  <th className="py-2.5 px-4">Required</th>
                  <th className="py-2.5 px-4">QuickBooks Header</th>
                  <th className="py-2.5 px-4">Xero Header</th>
                  <th className="py-2.5 px-4">Format & Validation Rule</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant font-body text-body-sm">
                {fieldSpecs.map((spec) => (
                  <tr key={spec.key}>
                    <td className="py-2.5 px-4 font-label text-light-on-surface">{spec.label}</td>
                    <td className="py-2.5 px-4">
                      <span
                        className={`px-2 py-0.5 rounded-full font-label text-label-sm ${
                          spec.required
                            ? 'bg-light-error-container text-light-on-error-container'
                            : 'bg-light-surface-container text-light-on-surface-variant'
                        }`}
                      >
                        {spec.required ? 'Required' : 'Optional'}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 font-mono text-mono-sm text-light-on-surface">
                      {spec.qbColumn}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-mono-sm text-light-on-surface">
                      {spec.xeroColumn}
                    </td>
                    <td className="py-2.5 px-4 text-light-on-surface-variant">{spec.formatHint}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Step 2: Upload CSV or Paste CSV */}
      <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-6 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-headline text-title-lg text-light-on-surface">
              Upload QuickBooks or Xero CSV File
            </h3>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              {fileName
                ? `Loaded ${fileName} (${rows.length} row(s), ${headers.length} column(s) detected)`
                : 'Select a .csv export from your accounting software or paste raw CSV text.'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,text/csv"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => setShowPasteBox((v) => !v)}
              className="px-3 py-2 rounded border border-light-outline-variant bg-light-surface-container-lowest font-label text-label-md text-light-on-surface hover:bg-light-surface-container-low cursor-pointer"
            >
              {showPasteBox ? 'Hide Paste Box' : 'Paste CSV Text'}
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container cursor-pointer"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                upload_file
              </span>
              <span>Choose CSV File</span>
            </button>
          </div>
        </div>

        {showPasteBox && (
          <div className="flex flex-col gap-2">
            <textarea
              rows={5}
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              placeholder="Paste CSV header and rows here..."
              className="w-full p-3 rounded border border-light-outline-variant bg-light-surface-container-lowest font-mono text-mono-sm text-light-on-surface focus:outline-none focus:border-light-primary"
            />
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  loadParsedCsv(pasteText, `pasted_${source}_${target}.csv`);
                  setShowPasteBox(false);
                }}
                className="px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container cursor-pointer"
              >
                Parse Pasted CSV
              </button>
            </div>
          </div>
        )}

        {statusBanner && (
          <div
            className={`px-4 py-3 rounded flex flex-wrap items-center justify-between gap-3 font-body text-body-sm ${
              statusBanner.tone === 'success'
                ? 'bg-success-container text-on-success-container'
                : 'bg-light-error-container text-light-on-error-container'
            }`}
          >
            <span>{statusBanner.message}</span>
            {statusBanner.tone === 'success' && (
              <button
                type="button"
                onClick={() => setActiveTab(targetDestinationTab)}
                className="px-3 py-1 rounded bg-light-surface-container-lowest text-light-on-surface font-label text-label-sm border border-light-outline-variant cursor-pointer"
              >
                View Imported Records
              </button>
            )}
          </div>
        )}
      </section>

      {/* Step 3: Interactive Field Mapper & Import Preview */}
      {headers.length > 0 && (
        <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-6 flex flex-col gap-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-headline text-title-lg text-light-on-surface">
                Column-to-Field Mapping & Preview
              </h3>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Verify how each CSV column maps to FinOps fields before importing into Firestore.
              </p>
            </div>
            {target === 'requests' && (
              <div className="flex items-center gap-2">
                <label
                  htmlFor="default-contractor-select"
                  className="font-label text-label-sm text-light-on-surface-variant"
                >
                  Assign Contractor:
                </label>
                <select
                  id="default-contractor-select"
                  value={defaultContractorId}
                  onChange={(e) => setDefaultContractorId(e.target.value)}
                  className="px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface-container-lowest font-body text-body-sm text-light-on-surface"
                >
                  {contractors.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.taxStatus})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {fieldSpecs.map((spec) => {
              const selectedCol = mapping[spec.key] || '';
              const sampleVal = selectedCol ? rows[0]?.[selectedCol] || '—' : '—';
              const isMissing = spec.required && !selectedCol;

              return (
                <div
                  key={spec.key}
                  className={`p-3.5 rounded border flex flex-col gap-2 ${
                    isMissing
                      ? 'border-light-error bg-light-error-container/25'
                      : 'border-light-outline-variant bg-light-surface-container-low/40'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-label text-label-md text-light-on-surface">
                      {spec.label}
                      {spec.required && <span className="text-light-error ml-1">*</span>}
                    </span>
                    <span className="font-mono text-mono-sm text-light-on-surface-variant truncate max-w-48">
                      Row 1: {sampleVal}
                    </span>
                  </div>
                  <select
                    value={selectedCol}
                    onChange={(e) =>
                      setMapping((prev) => ({ ...prev, [spec.key]: e.target.value }))
                    }
                    className="w-full px-3 py-2 rounded border border-light-outline-variant bg-light-surface-container-lowest font-body text-body-sm text-light-on-surface"
                  >
                    <option value="">-- Skip / Use Default --</option>
                    {headers.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>
              );
            })}
          </div>

          {preview && preview.warnings.length > 0 && (
            <div className="p-3 rounded bg-warning-container text-on-warning-container font-body text-body-sm">
              {preview.warnings.slice(0, 4).join(' · ')}
            </div>
          )}

          {/* Transformed Preview Table */}
          {preview && totalPrepared > 0 && (
            <div className="rounded border border-light-outline-variant overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-light-outline-variant bg-light-surface-container-low font-label text-label-sm text-light-on-surface-variant">
                    <th className="py-2.5 px-4">ID</th>
                    <th className="py-2.5 px-4">Name / Entity</th>
                    <th className="py-2.5 px-4">Email</th>
                    <th className="py-2.5 px-4">Amount / Balance</th>
                    <th className="py-2.5 px-4">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant font-body text-body-sm">
                  {preview.invoices.slice(0, 8).map((inv) => (
                    <tr key={inv.id}>
                      <td className="py-2.5 px-4 font-mono text-mono-sm">{inv.id}</td>
                      <td className="py-2.5 px-4">{inv.clientName}</td>
                      <td className="py-2.5 px-4 text-light-on-surface-variant">{inv.billingEmail}</td>
                      <td className="py-2.5 px-4 font-mono tabular-nums">{formatCurrency(inv.amount)}</td>
                      <td className="py-2.5 px-4">{inv.collectionStage}</td>
                    </tr>
                  ))}
                  {preview.contractors.slice(0, 8).map((c) => (
                    <tr key={c.id}>
                      <td className="py-2.5 px-4 font-mono text-mono-sm">{c.id}</td>
                      <td className="py-2.5 px-4">{c.name}</td>
                      <td className="py-2.5 px-4 text-light-on-surface-variant">{c.email}</td>
                      <td className="py-2.5 px-4 font-mono tabular-nums">{formatCurrency(c.pendingPayout)}</td>
                      <td className="py-2.5 px-4">{c.taxStatus}</td>
                    </tr>
                  ))}
                  {preview.requests.slice(0, 8).map((r) => (
                    <tr key={r.id}>
                      <td className="py-2.5 px-4 font-mono text-mono-sm">{r.id}</td>
                      <td className="py-2.5 px-4">{r.clientName}</td>
                      <td className="py-2.5 px-4 text-light-on-surface-variant">{r.billingEmail}</td>
                      <td className="py-2.5 px-4 font-mono tabular-nums">
                        {formatCurrency(r.lines.reduce((s, l) => s + l.clientAmount, 0))}
                      </td>
                      <td className="py-2.5 px-4">Pending Approval</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <span className="font-body text-body-sm text-light-on-surface-variant">
              {missingRequiredFields.length > 0
                ? `Map required field(s): ${missingRequiredFields.map((f) => f.label).join(', ')}`
                : `${totalPrepared} record(s) validated and ready to import.`}
            </span>
            <button
              type="button"
              disabled={missingRequiredFields.length > 0 || totalPrepared === 0}
              onClick={handleImport}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container disabled:opacity-50 cursor-pointer"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                cloud_upload
              </span>
              <span>Import {totalPrepared} Record(s)</span>
            </button>
          </div>
        </section>
      )}
    </main>
  );
};
