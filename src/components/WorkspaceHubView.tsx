import React, { useEffect, useRef, useState } from 'react';
import { formatCurrency, useFinOps } from '../context/FinOpsContext';
import { useGmail } from '../context/GmailContext';
import type {
  DriveFileItem,
  GoogleContactItem,
  SheetMetadata,
} from '../lib/workspaceApis';
import { GoogleSignInButton } from './GoogleSignInButton';

type WorkspaceSection = 'drive' | 'sheets' | 'contacts';
type DriveFilter = 'all' | 'sheets' | 'pdfs';

function isSafeHttpUrl(url?: string): url is string {
  return Boolean(url && /^https?:\/\//i.test(url));
}

export const WorkspaceHubView: React.FC = () => {
  const {
    portalRole,
    invoices,
    requests,
    contractors,
    importAccountingRecords,
  } = useFinOps();
  const {
    needsAuth,
    isLoggingIn,
    authError,
    signInWithGoogle,
    fetchDriveFiles,
    confirmAndUploadDriveFile,
    confirmAndTrashDriveFile,
    fetchSpreadsheetMeta,
    fetchSheetValues,
    confirmAndCreateSpreadsheet,
    confirmAndAppendSheetRows,
    fetchContacts,
    searchContacts,
    confirmAndCreateContact,
  } = useGmail();

  const isAdmin = portalRole === 'admin';
  const [section, setSection] = useState<WorkspaceSection>('drive');
  const [statusBanner, setStatusBanner] = useState<{
    tone: 'success' | 'error';
    text: string;
    url?: string;
  } | null>(null);

  // Google Drive state
  const [driveFiles, setDriveFiles] = useState<DriveFileItem[]>([]);
  const [driveFilter, setDriveFilter] = useState<DriveFilter>('all');
  const [driveSearch, setDriveSearch] = useState('');
  const [driveLoading, setDriveLoading] = useState(false);
  const uploadInputRef = useRef<HTMLInputElement>(null);

  // Google Sheets state
  const [sheetFiles, setSheetFiles] = useState<DriveFileItem[]>([]);
  const [selectedSheetId, setSelectedSheetId] = useState('');
  const [sheetMeta, setSheetMeta] = useState<SheetMetadata | null>(null);
  const [selectedTabName, setSelectedTabName] = useState('');
  const [sheetRows, setSheetRows] = useState<string[][]>([]);
  const [sheetsLoading, setSheetsLoading] = useState(false);
  const [newSheetTitle, setNewSheetTitle] = useState('ai Book Keeper on Claude — Invoices');

  // Google Contacts state
  const [contacts, setContacts] = useState<GoogleContactItem[]>([]);
  const [contactSearch, setContactSearch] = useState('');
  const [contactsLoading, setContactsLoading] = useState(false);
  const [newGivenName, setNewGivenName] = useState('');
  const [newFamilyName, setNewFamilyName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newOrg, setNewOrg] = useState('');

  const loadDrive = async (filter: DriveFilter = driveFilter, qText = driveSearch) => {
    setDriveLoading(true);
    setStatusBanner(null);
    try {
      const clauses = ['trashed = false'];
      if (filter === 'sheets') {
        clauses.push("mimeType = 'application/vnd.google-apps.spreadsheet'");
      } else if (filter === 'pdfs') {
        clauses.push("mimeType = 'application/pdf'");
      }
      if (qText.trim()) {
        const escaped = qText.trim().replace(/\\/g, '\\\\').replace(/'/g, "\\'");
        clauses.push(`name contains '${escaped}'`);
      }
      const files = await fetchDriveFiles({ q: clauses.join(' and '), pageSize: 30 });
      setDriveFiles(files);
    } catch (err) {
      setStatusBanner({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Failed to load Drive files.',
      });
    } finally {
      setDriveLoading(false);
    }
  };

  const loadSpreadsheetsList = async () => {
    setSheetsLoading(true);
    setStatusBanner(null);
    try {
      const files = await fetchDriveFiles({
        q: "trashed = false and mimeType = 'application/vnd.google-apps.spreadsheet'",
        pageSize: 25,
      });
      setSheetFiles(files);
      if (files.length > 0 && !selectedSheetId) {
        await handleSelectSpreadsheet(files[0].id);
      }
    } catch (err) {
      setStatusBanner({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Failed to list Google Sheets.',
      });
    } finally {
      setSheetsLoading(false);
    }
  };

  const handleSelectSpreadsheet = async (spreadsheetId: string) => {
    if (!spreadsheetId) return;
    setSelectedSheetId(spreadsheetId);
    setSheetsLoading(true);
    setStatusBanner(null);
    try {
      const meta = await fetchSpreadsheetMeta(spreadsheetId);
      setSheetMeta(meta);
      const firstTab = meta.sheets[0]?.title || '';
      setSelectedTabName(firstTab);
      if (firstTab) {
        const safeTab = `'${firstTab.replace(/'/g, "''")}'!A1:Z50`;
        const values = await fetchSheetValues(spreadsheetId, safeTab);
        setSheetRows(values);
      } else {
        setSheetRows([]);
      }
    } catch (err) {
      setStatusBanner({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Failed to load spreadsheet details.',
      });
    } finally {
      setSheetsLoading(false);
    }
  };

  const handleSelectSheetTab = async (tabName: string) => {
    if (!selectedSheetId || !tabName) return;
    setSelectedTabName(tabName);
    setSheetsLoading(true);
    try {
      const safeTab = `'${tabName.replace(/'/g, "''")}'!A1:Z50`;
      const values = await fetchSheetValues(selectedSheetId, safeTab);
      setSheetRows(values);
    } catch (err) {
      setStatusBanner({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Failed to read tab rows.',
      });
    } finally {
      setSheetsLoading(false);
    }
  };

  const loadContactsList = async (q = '') => {
    setContactsLoading(true);
    setStatusBanner(null);
    try {
      const list = q.trim()
        ? await searchContacts(q.trim())
        : await fetchContacts(35);
      setContacts(list);
    } catch (err) {
      setStatusBanner({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Failed to load Google Contacts.',
      });
    } finally {
      setContactsLoading(false);
    }
  };

  useEffect(() => {
    if (needsAuth) return;
    if (section === 'drive' && driveFiles.length === 0) {
      void loadDrive();
    } else if (section === 'sheets' && sheetFiles.length === 0) {
      void loadSpreadsheetsList();
    } else if (section === 'contacts' && contacts.length === 0) {
      void loadContactsList();
    }
  }, [needsAuth, section]);

  const handleLocalFileToDrive = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const uploaded = await confirmAndUploadDriveFile({
        name: file.name,
        mimeType: file.type || 'application/octet-stream',
        blob: file,
        actionSummary: `Upload "${file.name}" to your Google Drive FinOps archive.`,
      });
      if (uploaded) {
        setDriveFiles((prev) => [uploaded, ...prev]);
        setStatusBanner({
          tone: 'success',
          text: `Uploaded ${uploaded.name} to Google Drive.`,
          url: uploaded.webViewLink,
        });
      }
    } catch (err) {
      setStatusBanner({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Drive upload failed.',
      });
    } finally {
      if (uploadInputRef.current) uploadInputRef.current.value = '';
    }
  };

  const handleTrashFile = async (file: DriveFileItem) => {
    try {
      const trashed = await confirmAndTrashDriveFile(file);
      if (trashed) {
        setDriveFiles((prev) => prev.filter((f) => f.id !== file.id));
        setStatusBanner({
          tone: 'success',
          text: `Moved "${file.name}" to Google Drive Trash.`,
        });
      }
    } catch (err) {
      setStatusBanner({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Failed to trash file.',
      });
    }
  };

  const buildInvoiceExportRows = (): (string | number)[][] => {
    const header: (string | number)[] = isAdmin
      ? [
          'Invoice ID',
          'Project Ref',
          'Client',
          'Billing Email',
          'Due Date',
          'Client Total',
          'Contractor Payout',
          'Status',
          'Fina Sync',
          'Reminder Stage',
        ]
      : [
          'Invoice ID',
          'Project Ref',
          'Client',
          'Billing Email',
          'Due Date',
          'Client Total',
          'Status',
        ];

    const body = invoices.map((inv) =>
      isAdmin
        ? [
            inv.id,
            inv.projectId,
            inv.clientName,
            inv.billingEmail,
            inv.dueDate,
            inv.amount,
            inv.contractorPayoutTotal ?? '',
            inv.status,
            inv.finaSyncStatus || 'synced',
            inv.reminderStage || 'none',
          ]
        : [
            inv.id,
            inv.projectId,
            inv.clientName,
            inv.billingEmail,
            inv.dueDate,
            inv.amount,
            inv.status,
          ]
    );
    return [header, ...body];
  };

  const handleCreateExportSheet = async () => {
    try {
      const rows = buildInvoiceExportRows();
      const created = await confirmAndCreateSpreadsheet({
        title: newSheetTitle.trim() || 'ai Book Keeper on Claude — Invoices',
        sheetTitle: 'Invoices',
        rows,
        actionSummary: `Create a new Google Spreadsheet with ${invoices.length} invoice row(s).`,
      });
      if (created) {
        setStatusBanner({
          tone: 'success',
          text: `Created Google Sheet "${newSheetTitle}" with ${invoices.length} invoice(s).`,
          url: created.spreadsheetUrl,
        });
        await loadSpreadsheetsList();
        await handleSelectSpreadsheet(created.spreadsheetId);
      }
    } catch (err) {
      setStatusBanner({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Failed to create Google Sheet.',
      });
    }
  };

  const handleAppendExportRows = async () => {
    if (!sheetMeta || !selectedTabName) return;
    try {
      const rows = buildInvoiceExportRows().slice(1);
      if (rows.length === 0) {
        setStatusBanner({
          tone: 'error',
          text: 'There are no invoice rows to append to this Google Sheet.',
        });
        return;
      }
      const res = await confirmAndAppendSheetRows({
        spreadsheetId: sheetMeta.spreadsheetId,
        spreadsheetTitle: sheetMeta.title,
        sheetTitle: selectedTabName,
        rows,
      });
      if (res) {
        setStatusBanner({
          tone: 'success',
          text: `Appended ${res.updatedRows} invoice row(s) to "${sheetMeta.title}" (${selectedTabName}).`,
        });
        await handleSelectSheetTab(selectedTabName);
      }
    } catch (err) {
      setStatusBanner({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Failed to append rows.',
      });
    }
  };

  const handleImportSheetRowsAsInvoices = () => {
    if (sheetRows.length < 2) {
      setStatusBanner({
        tone: 'error',
        text: 'Selected tab needs a header row plus at least one data row to import.',
      });
      return;
    }
    const headers = sheetRows[0].map((h) => h.trim().toLowerCase());
    const idIdx = headers.findIndex((h) => h.includes('invoice') || h === 'id');
    const clientIdx = headers.findIndex((h) => h.includes('client') || h.includes('customer'));
    const emailIdx = headers.findIndex((h) => h.includes('email'));
    const amountIdx = headers.findIndex((h) => h.includes('amount') || h.includes('total'));
    const dueIdx = headers.findIndex((h) => h.includes('due'));

    if (clientIdx === -1 || amountIdx === -1) {
      setStatusBanner({
        tone: 'error',
        text: 'Could not detect Client and Amount/Total columns in the selected sheet header row.',
      });
      return;
    }

    const parsed = sheetRows
      .slice(1)
      .filter((row) => row.some((cell) => cell && cell.trim().length > 0))
      .map((row, idx) => {
        const rawAmt = String(row[amountIdx] || '0').replace(/[^0-9.-]/g, '');
        const parsedAmount = Number(rawAmt);
        const rawInvId = (idIdx >= 0 && row[idIdx]?.trim()) || `SHEET-INV-${Date.now()}-${idx + 1}`;
        const sanitizedId = rawInvId
          .replace(/[^a-zA-Z0-9_-]/g, '-')
          .replace(/-+/g, '-')
          .replace(/^-|-$/g, '')
          .slice(0, 100);
        const invId = sanitizedId || `SHEET-INV-${Date.now()}-${idx + 1}`;
        return {
          id: invId,
          projectId: `PRJ-SHEET-${idx + 1}`,
          clientName: (row[clientIdx]?.trim() || 'Sheet Client').slice(0, 120),
          billingEmail: ((emailIdx >= 0 && row[emailIdx]?.trim()) || 'ap@example.com').slice(0, 160),
          dueDate: ((dueIdx >= 0 && row[dueIdx]?.trim()) || 'Dec 30, 2026').slice(0, 40),
          amount: Number.isFinite(parsedAmount) && parsedAmount >= 0 ? Math.round(parsedAmount * 100) / 100 : 0,
          status: 'awaiting' as const,
          collectionStage: 'Reminders locked until proof',
          pdfFileName: `${invId}.pdf`,
          pdfSizeKb: 220,
          finaSyncStatus: 'pending' as const,
          sentVerified: false,
          reminderStage: 'none' as const,
        };
      });

    const summary = importAccountingRecords({ source: 'xero', invoices: parsed });
    setStatusBanner({
      tone: 'success',
      text: `Imported ${summary.importedCount} invoice(s) from Google Sheet (${summary.skippedDuplicates} duplicate skipped).`,
    });
  };

  const handleSaveNewContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGivenName.trim() || !newEmail.trim()) return;
    try {
      const created = await confirmAndCreateContact({
        givenName: newGivenName.trim(),
        familyName: newFamilyName.trim(),
        email: newEmail.trim(),
        organization: newOrg.trim(),
      });
      if (created) {
        setContacts((prev) => [created, ...prev]);
        setNewGivenName('');
        setNewFamilyName('');
        setNewEmail('');
        setNewOrg('');
        setStatusBanner({
          tone: 'success',
          text: `Saved ${created.displayName} (${created.email}) to Google Contacts.`,
        });
      }
    } catch (err) {
      setStatusBanner({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Failed to create contact.',
      });
    }
  };

  if (needsAuth) {
    return (
      <main className="flex-1 p-6 sm:p-8 flex items-center justify-center">
        <div className="max-w-lg w-full rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-8 flex flex-col items-start gap-4">
          <div className="w-11 h-11 rounded bg-info-container text-on-info-container flex items-center justify-center">
            <span className="material-symbols-outlined text-[24px]" aria-hidden="true">
              cloud_sync
            </span>
          </div>
          <div>
            <h2 className="font-headline text-headline-sm text-light-on-surface">
              Connect Google Drive, Sheets &amp; Contacts
            </h2>
            <p className="font-body text-body-md text-light-on-surface-variant mt-1">
              Sign in with Google to browse and upload Drive deliverables, read or export live FinOps spreadsheets, and sync client or contractor contacts.
            </p>
          </div>
          {authError && (
            <div className="w-full rounded p-3 bg-light-error-container text-light-on-error-container font-body text-body-sm">
              {authError}
            </div>
          )}
          <GoogleSignInButton
            onClick={signInWithGoogle}
            disabled={isLoggingIn}
            label={isLoggingIn ? 'Signing in...' : 'Sign in with Google'}
          />
        </div>
      </main>
    );
  }

  return (
    <main className="flex-1 p-6 sm:p-8 max-w-6xl w-full mx-auto flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-headline text-headline-md text-light-on-surface">
            Google Workspace Hub
          </h2>
          <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
            Live integration with Google Drive, Google Sheets, and Google Contacts for documents, ledger sync, and AP billing contacts.
          </p>
        </div>

        <div className="inline-flex rounded border border-light-outline-variant bg-light-surface-container-lowest p-1 gap-1">
          {(
            [
              { id: 'drive', label: 'Google Drive', icon: 'folder' },
              { id: 'sheets', label: 'Google Sheets', icon: 'table_chart' },
              { id: 'contacts', label: 'Google Contacts', icon: 'contacts' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSection(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded font-label text-label-md transition-colors cursor-pointer ${
                section === tab.id
                  ? 'bg-light-primary text-light-on-primary'
                  : 'text-light-on-surface hover:bg-light-surface-container-low'
              }`}
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                {tab.icon}
              </span>
              <span>{tab.label}</span>
            </button>
          ))}
        </div>
      </div>

      {statusBanner && (
        <div
          className={`rounded-md px-4 py-3 border flex flex-wrap items-center justify-between gap-3 ${
            statusBanner.tone === 'success'
              ? 'bg-success-container text-on-success-container border-success/30'
              : 'bg-light-error-container text-light-on-error-container border-light-error/30'
          }`}
        >
          <span className="font-label text-label-md">{statusBanner.text}</span>
          <div className="flex items-center gap-3">
            {isSafeHttpUrl(statusBanner.url) && (
              <a
                href={statusBanner.url}
                target="_blank"
                rel="noopener noreferrer"
                className="font-label text-label-md underline"
              >
                Open in Google
              </a>
            )}
            <button
              type="button"
              onClick={() => setStatusBanner(null)}
              className="font-label text-label-sm underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* GOOGLE DRIVE SECTION */}
      {section === 'drive' && (
        <section className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-6 flex flex-col gap-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={driveSearch}
                onChange={(e) => setDriveSearch(e.target.value)}
                placeholder="Search Drive files by name..."
                className="px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface-container-lowest text-body-sm text-light-on-surface w-64"
              />
              <button
                type="button"
                onClick={() => loadDrive(driveFilter, driveSearch)}
                className="px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface-container-low font-label text-label-md text-light-on-surface hover:bg-light-surface-container cursor-pointer"
              >
                {driveLoading ? 'Loading...' : 'Search'}
              </button>
              <div className="inline-flex rounded border border-light-outline-variant p-0.5 gap-0.5 ml-1">
                {(['all', 'sheets', 'pdfs'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => {
                      setDriveFilter(f);
                      void loadDrive(f, driveSearch);
                    }}
                    className={`px-2.5 py-1 rounded font-label text-label-sm cursor-pointer ${
                      driveFilter === f
                        ? 'bg-light-primary text-light-on-primary'
                        : 'text-light-on-surface-variant hover:text-light-on-surface'
                    }`}
                  >
                    {f === 'all' ? 'All' : f === 'sheets' ? 'Sheets' : 'PDFs'}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <input
                ref={uploadInputRef}
                type="file"
                onChange={handleLocalFileToDrive}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => uploadInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-md cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  upload_file
                </span>
                <span>Upload File to Drive</span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto rounded border border-light-outline-variant">
            <table className="w-full border-collapse text-left">
              <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                <tr>
                  <th className="px-4 py-2.5 font-label text-label-md text-light-on-surface-variant">
                    Name
                  </th>
                  <th className="px-4 py-2.5 font-label text-label-md text-light-on-surface-variant">
                    Type
                  </th>
                  <th className="px-4 py-2.5 font-label text-label-md text-light-on-surface-variant">
                    Modified
                  </th>
                  <th className="px-4 py-2.5 font-label text-label-md text-light-on-surface-variant text-right">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant/70">
                {driveFiles.map((file) => (
                  <tr key={file.id} className="hover:bg-light-surface-container-low/60">
                    <td className="px-4 py-3 font-label text-label-md text-light-on-surface">
                      {file.name}
                    </td>
                    <td className="px-4 py-3 font-mono text-mono-sm text-light-on-surface-variant">
                      {file.mimeType.replace('application/vnd.google-apps.', 'google/')}
                    </td>
                    <td className="px-4 py-3 font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                      {file.modifiedTime
                        ? new Date(file.modifiedTime).toLocaleDateString()
                        : '—'}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        {file.mimeType === 'application/vnd.google-apps.spreadsheet' && (
                          <button
                            type="button"
                            onClick={() => {
                              setSection('sheets');
                              void handleSelectSpreadsheet(file.id);
                            }}
                            className="px-2.5 py-1 rounded border border-light-outline-variant font-label text-label-sm text-light-primary hover:bg-light-surface-container-low cursor-pointer"
                          >
                            Inspect Sheet
                          </button>
                        )}
                        {isSafeHttpUrl(file.webViewLink) && (
                          <a
                            href={file.webViewLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-2.5 py-1 rounded border border-light-outline-variant font-label text-label-sm text-light-on-surface hover:bg-light-surface-container-low"
                          >
                            Open
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => handleTrashFile(file)}
                          className="px-2.5 py-1 rounded bg-light-error-container text-light-on-error-container font-label text-label-sm hover:opacity-90 cursor-pointer"
                        >
                          Trash
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {driveFiles.length === 0 && !driveLoading && (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center font-body text-body-sm text-light-on-surface-variant">
                      No matching files found in your Google Drive.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* GOOGLE SHEETS SECTION */}
      {section === 'sheets' && (
        <section className="flex flex-col gap-5">
          <article className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-6 flex flex-col gap-4">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="flex flex-wrap items-end gap-3">
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-md text-light-on-surface">
                    Export FinOps Invoices to New Google Sheet
                  </span>
                  <input
                    type="text"
                    value={newSheetTitle}
                    onChange={(e) => setNewSheetTitle(e.target.value)}
                    className="px-3 py-2 rounded border border-light-outline-variant text-body-sm text-light-on-surface w-72"
                  />
                </label>
                <button
                  type="button"
                  onClick={handleCreateExportSheet}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-md cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    add_chart
                  </span>
                  <span>Create Sheet ({invoices.length} Invoices)</span>
                </button>
              </div>
              <button
                type="button"
                onClick={loadSpreadsheetsList}
                className="px-3 py-2 rounded border border-light-outline-variant bg-light-surface-container-low font-label text-label-md text-light-on-surface hover:bg-light-surface-container cursor-pointer"
              >
                {sheetsLoading ? 'Refreshing...' : 'Refresh Drive Sheets'}
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-light-outline-variant/60">
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-md text-light-on-surface">
                  Select Existing Google Spreadsheet
                </span>
                <select
                  value={selectedSheetId}
                  onChange={(e) => handleSelectSpreadsheet(e.target.value)}
                  className="px-3 py-2 rounded border border-light-outline-variant bg-light-surface-container-lowest text-body-sm text-light-on-surface"
                >
                  {sheetFiles.length === 0 && <option value="">No spreadsheets found</option>}
                  {sheetFiles.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </label>

              {sheetMeta && (
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-md text-light-on-surface">
                    Sheet Tab (Dynamic from Metadata)
                  </span>
                  <select
                    value={selectedTabName}
                    onChange={(e) => handleSelectSheetTab(e.target.value)}
                    className="px-3 py-2 rounded border border-light-outline-variant bg-light-surface-container-lowest text-body-sm text-light-on-surface"
                  >
                    {sheetMeta.sheets.map((s) => (
                      <option key={s.sheetId} value={s.title}>
                        {s.title}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>

            {sheetMeta && (
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <span className="font-body text-body-sm text-light-on-surface-variant">
                  Previewing up to 50 rows from <strong>{sheetMeta.title}</strong> →{' '}
                  <span className="font-mono">{selectedTabName}</span>
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleImportSheetRowsAsInvoices}
                    className="px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface-container-lowest font-label text-label-md text-light-primary hover:bg-light-surface-container-low cursor-pointer"
                  >
                    Import Rows as Invoices
                  </button>
                  <button
                    type="button"
                    onClick={handleAppendExportRows}
                    className="px-3 py-1.5 rounded bg-info-container text-on-info-container font-label text-label-md hover:opacity-90 cursor-pointer"
                  >
                    Append Invoices to This Tab
                  </button>
                </div>
              </div>
            )}

            <div className="overflow-x-auto rounded border border-light-outline-variant max-h-96">
              <table className="w-full border-collapse text-left">
                <tbody>
                  {sheetRows.map((row, rIdx) => (
                    <tr
                      key={rIdx}
                      className={
                        rIdx === 0
                          ? 'bg-light-surface-container-low font-label text-label-sm border-b border-light-outline-variant'
                          : 'border-b border-light-outline-variant/50 text-body-sm'
                      }
                    >
                      {row.map((cell, cIdx) => (
                        <td key={cIdx} className="px-3 py-2 whitespace-nowrap">
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                  {sheetRows.length === 0 && (
                    <tr>
                      <td className="px-4 py-8 text-center font-body text-body-sm text-light-on-surface-variant">
                        {sheetsLoading
                          ? 'Loading spreadsheet rows...'
                          : 'Select a Google Spreadsheet or create a FinOps export sheet above.'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </article>
        </section>
      )}

      {/* GOOGLE CONTACTS SECTION */}
      {section === 'contacts' && (
        <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-6 flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={contactSearch}
                  onChange={(e) => setContactSearch(e.target.value)}
                  placeholder="Search Google Contacts..."
                  className="px-3 py-1.5 rounded border border-light-outline-variant text-body-sm text-light-on-surface w-64"
                />
                <button
                  type="button"
                  onClick={() => loadContactsList(contactSearch)}
                  className="px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface-container-low font-label text-label-md text-light-on-surface cursor-pointer"
                >
                  {contactsLoading ? 'Loading...' : 'Search'}
                </button>
              </div>
              <span className="font-mono text-mono-sm text-light-on-surface-variant">
                {contacts.length} contact(s)
              </span>
            </div>

            <div className="overflow-x-auto rounded border border-light-outline-variant">
              <table className="w-full border-collapse text-left">
                <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                  <tr>
                    <th className="px-4 py-2.5 font-label text-label-md text-light-on-surface-variant">
                      Name
                    </th>
                    <th className="px-4 py-2.5 font-label text-label-md text-light-on-surface-variant">
                      Email
                    </th>
                    <th className="px-4 py-2.5 font-label text-label-md text-light-on-surface-variant">
                      Organization
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant/70">
                  {contacts.map((c) => (
                    <tr key={c.resourceName}>
                      <td className="px-4 py-2.5 font-label text-label-md text-light-on-surface">
                        {c.displayName}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-mono-sm text-light-on-surface-variant">
                        {c.email || '—'}
                      </td>
                      <td className="px-4 py-2.5 font-body text-body-sm text-light-on-surface-variant">
                        {c.organization || c.title || '—'}
                      </td>
                    </tr>
                  ))}
                  {contacts.length === 0 && !contactsLoading && (
                    <tr>
                      <td colSpan={3} className="px-4 py-8 text-center font-body text-body-sm text-light-on-surface-variant">
                        No Google Contacts loaded yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="flex flex-col gap-5">
            <form
              onSubmit={handleSaveNewContact}
              className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-5 flex flex-col gap-3"
            >
              <h3 className="font-headline text-title-lg text-light-on-surface">
                Add to Google Contacts
              </h3>
              <input
                type="text"
                required
                placeholder="First / Given Name"
                value={newGivenName}
                onChange={(e) => setNewGivenName(e.target.value)}
                className="px-3 py-2 rounded border border-light-outline-variant text-body-sm"
              />
              <input
                type="text"
                placeholder="Last / Family Name"
                value={newFamilyName}
                onChange={(e) => setNewFamilyName(e.target.value)}
                className="px-3 py-2 rounded border border-light-outline-variant text-body-sm"
              />
              <input
                type="email"
                required
                placeholder="Billing / Contact Email"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                className="px-3 py-2 rounded border border-light-outline-variant text-body-sm"
              />
              <input
                type="text"
                placeholder="Organization / Client Name"
                value={newOrg}
                onChange={(e) => setNewOrg(e.target.value)}
                className="px-3 py-2 rounded border border-light-outline-variant text-body-sm"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-md cursor-pointer"
              >
                Save to Google Contacts
              </button>
            </form>

            {isAdmin && (
              <div className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-5 flex flex-col gap-3">
                <h3 className="font-headline text-title-md text-light-on-surface">
                  Quick Sync Portal Directory
                </h3>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Sync a FinOps contractor or client billing contact to Google Contacts ({requests.length} requests, {contractors.length} contractors).
                </p>
                <div className="flex flex-col gap-2 max-h-60 overflow-y-auto">
                  {contractors.map((con) => (
                    <div
                      key={con.id}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded border border-light-outline-variant bg-light-surface-container-low"
                    >
                      <div className="min-w-0">
                        <div className="font-label text-label-sm text-light-on-surface truncate">
                          {con.name}
                        </div>
                        <div className="font-mono text-label-sm text-light-on-surface-variant truncate">
                          {con.email} · {formatCurrency(con.pendingPayout)}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            const parts = con.name.trim().split(/\s+/).filter(Boolean);
                            const givenName = parts[0] || con.email;
                            const familyName = parts.slice(1).join(' ');
                            const saved = await confirmAndCreateContact({
                              givenName,
                              familyName,
                              email: con.email,
                              organization: 'FinOps Contractor',
                              title: con.classification,
                            });
                            if (saved) {
                              setContacts((prev) => [saved, ...prev]);
                              setStatusBanner({
                                tone: 'success',
                                text: `Saved ${con.name} to Google Contacts.`,
                              });
                            }
                          } catch (err) {
                            setStatusBanner({
                              tone: 'error',
                              text:
                                err instanceof Error
                                  ? err.message
                                  : 'Failed to sync contractor to Google Contacts.',
                            });
                          }
                        }}
                        className="px-2.5 py-1 rounded bg-light-primary text-light-on-primary font-label text-label-sm shrink-0 cursor-pointer"
                      >
                        Sync
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>
      )}
    </main>
  );
};
