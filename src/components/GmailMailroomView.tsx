import React, { useCallback, useEffect, useState } from 'react';
import { useGmail } from '../context/GmailContext';
import { useFinOps } from '../context/FinOpsContext';
import type { GmailLabel, GmailMessage } from '../lib/gmailApi';
import { GoogleSignInButton } from './GoogleSignInButton';

type FolderKey = 'INBOX' | 'SENT' | 'DRAFT' | 'STARRED' | 'ALL';

export const GmailMailroomView: React.FC = () => {
  const {
    needsAuth,
    isLoggingIn,
    authError,
    profile,
    signInWithGoogle,
    fetchMessages,
    fetchLabels,
    confirmAndSendEmail,
    confirmAndSaveDraft,
    confirmAndModifyLabels,
    confirmAndTrashMessage,
    confirmAndDeleteMessage,
  } = useGmail();

  const { setDraft, setActiveTab } = useFinOps();

  const [folder, setFolder] = useState<FolderKey>('INBOX');
  const [searchQuery, setSearchQuery] = useState('');
  const [submittedQuery, setSubmittedQuery] = useState('');
  const [messages, setMessages] = useState<GmailMessage[]>([]);
  const [labels, setLabels] = useState<GmailLabel[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  // Compose modal state
  const [composeOpen, setComposeOpen] = useState(false);
  const [composeTo, setComposeTo] = useState('');
  const [composeCc, setComposeCc] = useState('');
  const [composeSubject, setComposeSubject] = useState('');
  const [composeBody, setComposeBody] = useState('');
  const [sending, setSending] = useState(false);

  const loadMailbox = useCallback(
    async (queryOverride?: string) => {
      if (needsAuth) return;
      setLoading(true);
      setErrorMsg(null);
      try {
        const effectiveQuery =
          queryOverride !== undefined ? queryOverride : submittedQuery;
        const labelIds = folder === 'ALL' ? undefined : [folder];
        const [msgs, lbls] = await Promise.all([
          fetchMessages({ q: effectiveQuery, labelIds, maxResults: 15 }),
          fetchLabels().catch(() => [] as GmailLabel[]),
        ]);
        setMessages(msgs);
        if (lbls.length > 0) setLabels(lbls);
        setSelectedId((prev) =>
          prev && msgs.some((m) => m.id === prev) ? prev : msgs[0]?.id ?? null
        );
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : 'Unable to load Gmail messages.'
        );
      } finally {
        setLoading(false);
      }
    },
    [needsAuth, folder, submittedQuery, fetchMessages, fetchLabels]
  );

  useEffect(() => {
    if (!needsAuth) {
      void loadMailbox();
    }
  }, [needsAuth, folder, loadMailbox]);

  const selectedMessage = messages.find((m) => m.id === selectedId) || null;

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = searchQuery.trim();
    if (trimmed === submittedQuery) {
      void loadMailbox(trimmed);
    } else {
      setSubmittedQuery(trimmed);
    }
  };

  const handleReply = (msg: GmailMessage) => {
    const replySubject = msg.subject.toLowerCase().startsWith('re:')
      ? msg.subject
      : `Re: ${msg.subject}`;
    setComposeTo(msg.from);
    setComposeCc('');
    setComposeSubject(replySubject);
    setComposeBody(
      `\n\n--- On ${msg.date}, ${msg.from} wrote: ---\n${msg.bodyText.slice(0, 400)}`
    );
    setComposeOpen(true);
  };

  const handleSendCompose = async () => {
    if (!composeTo.trim() || !composeSubject.trim()) {
      setErrorMsg('Recipient (To) and Subject are required.');
      return;
    }
    setSending(true);
    setErrorMsg(null);
    try {
      const res = await confirmAndSendEmail({
        to: composeTo.trim(),
        cc: composeCc.trim() || undefined,
        subject: composeSubject.trim(),
        body: composeBody,
      });
      if (res) {
        setComposeOpen(false);
        setStatusBanner(`Email sent to ${composeTo.trim()} via Gmail.`);
        await loadMailbox();
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to send email.'
      );
    } finally {
      setSending(false);
    }
  };

  const handleSaveDraft = async () => {
    setSending(true);
    setErrorMsg(null);
    try {
      const res = await confirmAndSaveDraft({
        to: composeTo.trim(),
        cc: composeCc.trim() || undefined,
        subject: composeSubject.trim(),
        body: composeBody,
      });
      if (res) {
        setComposeOpen(false);
        setStatusBanner('Draft saved to Gmail.');
        await loadMailbox();
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to save draft.'
      );
    } finally {
      setSending(false);
    }
  };

  const handleToggleUnread = async (msg: GmailMessage) => {
    try {
      const ok = await confirmAndModifyLabels(msg, {
        title: msg.isUnread ? 'Mark Email as Read?' : 'Mark Email as Unread?',
        description: msg.isUnread
          ? 'This will remove the UNREAD label from this email in Gmail.'
          : 'This will add the UNREAD label to this email in Gmail.',
        confirmLabel: msg.isUnread ? 'Mark as Read' : 'Mark as Unread',
        addLabelIds: msg.isUnread ? undefined : ['UNREAD'],
        removeLabelIds: msg.isUnread ? ['UNREAD'] : undefined,
      });
      if (ok) {
        setStatusBanner(
          msg.isUnread ? 'Marked email as read.' : 'Marked email as unread.'
        );
        await loadMailbox();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Update failed.');
    }
  };

  const handleToggleStar = async (msg: GmailMessage) => {
    try {
      const ok = await confirmAndModifyLabels(msg, {
        title: msg.isStarred ? 'Remove Star in Gmail?' : 'Star Email in Gmail?',
        description: msg.isStarred
          ? 'This will remove the STARRED label from this email.'
          : 'This will add the STARRED label to this email.',
        confirmLabel: msg.isStarred ? 'Remove Star' : 'Add Star',
        addLabelIds: msg.isStarred ? undefined : ['STARRED'],
        removeLabelIds: msg.isStarred ? ['STARRED'] : undefined,
      });
      if (ok) {
        setStatusBanner(
          msg.isStarred ? 'Removed star from email.' : 'Starred email in Gmail.'
        );
        await loadMailbox();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Update failed.');
    }
  };

  const handleTrash = async (msg: GmailMessage) => {
    try {
      const ok = await confirmAndTrashMessage(msg);
      if (ok) {
        setStatusBanner(`Moved "${msg.subject}" to Gmail Trash.`);
        await loadMailbox();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Trash failed.');
    }
  };

  const handlePermanentDelete = async (msg: GmailMessage) => {
    try {
      const ok = await confirmAndDeleteMessage(msg);
      if (ok) {
        setStatusBanner(`Permanently deleted "${msg.subject}" from Gmail.`);
        await loadMailbox();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  const handleRouteToWorkCompletion = (msg: GmailMessage) => {
    setDraft((prev) => ({
      ...prev,
      proofUrl: `https://mail.google.com/mail/u/0/#inbox/${msg.threadId}`,
      notes: `Client sign-off from Gmail (${msg.from}): "${msg.subject}"\n\n${msg.snippet}`,
    }));
    setActiveTab('work-completion');
  };

  if (needsAuth) {
    return (
      <main className="flex-1 p-6 sm:p-8 max-w-4xl w-full mx-auto flex flex-col gap-6 justify-center">
        <article className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-8 flex flex-col gap-5">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded bg-info-container text-on-info-container flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[24px]" aria-hidden="true">
                mail
              </span>
            </div>
            <div>
              <h2 className="font-headline text-headline-md text-light-on-surface">
                Connect Gmail to ai Book Keeper on Claude
              </h2>
              <p className="font-body text-body-md text-light-on-surface-variant mt-1">
                Sign in with Google to read billing threads, verify sent invoice emails, send automated collection reminders, and attach client sign-offs directly from your Gmail account.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
            <div className="rounded border border-light-outline-variant bg-light-surface-container-low p-4">
              <div className="font-label text-label-md text-light-on-surface">
                Sent-Proof Verification
              </div>
              <p className="font-body text-body-sm text-light-on-surface-variant mt-1">
                Search Gmail Sent Mail to verify invoice delivery or dispatch invoices directly.
              </p>
            </div>
            <div className="rounded border border-light-outline-variant bg-light-surface-container-low p-4">
              <div className="font-label text-label-md text-light-on-surface">
                Collection Reminders
              </div>
              <p className="font-body text-body-sm text-light-on-surface-variant mt-1">
                Send T-3d and Overdue notices with explicit confirmation before every email.
              </p>
            </div>
            <div className="rounded border border-light-outline-variant bg-light-surface-container-low p-4">
              <div className="font-label text-label-md text-light-on-surface">
                Client Sign-Off Lookup
              </div>
              <p className="font-body text-body-sm text-light-on-surface-variant mt-1">
                Link real approval threads directly into Work Completion requests.
              </p>
            </div>
          </div>

          {authError && (
            <div className="rounded p-3 bg-light-error-container text-light-on-error-container font-body text-body-sm">
              {authError}
            </div>
          )}

          <div className="pt-2 flex items-center gap-4">
            <GoogleSignInButton
              onClick={signInWithGoogle}
              disabled={isLoggingIn}
              label={isLoggingIn ? 'Signing in...' : 'Sign in with Google'}
            />
          </div>
        </article>
      </main>
    );
  }

  const folderTabs: Array<{ key: FolderKey; label: string; icon: string }> = [
    { key: 'INBOX', label: 'Inbox', icon: 'inbox' },
    { key: 'SENT', label: 'Sent', icon: 'send' },
    { key: 'DRAFT', label: 'Drafts', icon: 'drafts' },
    { key: 'STARRED', label: 'Starred', icon: 'star' },
    { key: 'ALL', label: 'All Mail', icon: 'mail' },
  ];

  const customLabelCount = labels.filter((l) => l.type === 'user').length;

  return (
    <div className="flex-1 flex flex-col min-w-0">
      {/* Mailroom Toolbar */}
      <div className="bg-light-surface-container-lowest border-b border-light-outline-variant px-6 py-3.5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          {folderTabs.map((tab) => {
            const active = folder === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setFolder(tab.key)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-label text-label-md transition-colors cursor-pointer ${
                  active
                    ? 'bg-light-primary text-light-on-primary'
                    : 'bg-light-surface-container-low text-light-on-surface-variant hover:bg-light-surface-container'
                }`}
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  {tab.icon}
                </span>
                <span>{tab.label}</span>
              </button>
            );
          })}
          {customLabelCount > 0 && (
            <span className="font-body text-label-sm text-light-on-surface-variant pl-2">
              {customLabelCount} custom labels synced
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <form onSubmit={handleSearchSubmit} className="flex items-center gap-2">
            <div className="relative flex items-center">
              <span
                className="material-symbols-outlined text-[17px] text-light-on-surface-variant absolute left-2.5 pointer-events-none"
                aria-hidden="true"
              >
                search
              </span>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search Gmail (e.g. invoice, client)..."
                className="pl-8 pr-3 py-1.5 w-64 rounded border border-light-outline-variant bg-light-surface-container-lowest text-body-sm text-light-on-surface focus:outline-none focus:border-light-primary focus:ring-1 focus:ring-light-primary"
              />
            </div>
            <button
              type="submit"
              className="px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface-container-lowest font-label text-label-md text-light-on-surface hover:bg-light-surface-container-low cursor-pointer"
            >
              Search
            </button>
          </form>

          <button
            type="button"
            onClick={() => void loadMailbox()}
            title="Refresh Gmail"
            aria-label="Refresh Gmail"
            className="inline-flex items-center justify-center w-9 h-9 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface hover:bg-light-surface-container-low cursor-pointer"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              refresh
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setComposeTo('');
              setComposeCc('');
              setComposeSubject('');
              setComposeBody('');
              setComposeOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container cursor-pointer"
          >
            <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
              edit
            </span>
            <span>Compose</span>
          </button>
        </div>
      </div>

      {(errorMsg || statusBanner) && (
        <div className="px-6 pt-4 flex flex-col gap-2">
          {errorMsg && (
            <div className="rounded p-3 bg-light-error-container text-light-on-error-container font-body text-body-sm flex items-center justify-between">
              <span>{errorMsg}</span>
              <button
                type="button"
                onClick={() => setErrorMsg(null)}
                className="font-label text-label-sm underline cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}
          {statusBanner && (
            <div className="rounded p-3 bg-success-container text-on-success-container font-label text-label-md flex items-center justify-between">
              <span>{statusBanner}</span>
              <button
                type="button"
                onClick={() => setStatusBanner(null)}
                className="font-label text-label-sm underline cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}
        </div>
      )}

      {/* Split-Pane Mailbox */}
      <div className="flex-1 flex flex-col xl:flex-row min-w-0 p-6 gap-5">
        {/* Left Message List */}
        <section className="w-full xl:w-[440px] shrink-0 rounded-md border border-light-outline-variant bg-light-surface-container-lowest overflow-hidden flex flex-col max-h-[72vh]">
          <div className="px-4 py-3 bg-light-surface-container-low border-b border-light-outline-variant flex items-center justify-between">
            <span className="font-label text-label-md text-light-on-surface">
              {profile?.emailAddress || 'Connected Mailbox'}
            </span>
            <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
              {messages.length} shown
            </span>
          </div>

          <div className="divide-y divide-light-outline-variant/70 overflow-y-auto flex-1">
            {loading ? (
              <div className="p-6 flex flex-col gap-3">
                {[1, 2, 3, 4].map((n) => (
                  <div
                    key={n}
                    className="h-16 rounded bg-light-surface-container-low animate-pulse"
                  />
                ))}
              </div>
            ) : messages.length === 0 ? (
              <div className="p-8 text-center font-body text-body-sm text-light-on-surface-variant">
                No Gmail messages found for this filter.
              </div>
            ) : (
              messages.map((msg) => {
                const isSelected = msg.id === selectedMessage?.id;
                return (
                  <button
                    key={msg.id}
                    type="button"
                    onClick={() => setSelectedId(msg.id)}
                    className={`w-full text-left px-4 py-3.5 flex flex-col gap-1 transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-light-secondary-container/35'
                        : 'hover:bg-light-surface-container-low/70'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-body-sm truncate ${
                          msg.isUnread
                            ? 'font-label font-semibold text-light-on-surface'
                            : 'text-light-on-surface-variant'
                        }`}
                      >
                        {folder === 'SENT' ? `To: ${msg.to || '(Unknown)'}` : msg.from}
                      </span>
                      <span className="font-mono text-mono-sm text-light-on-surface-variant shrink-0">
                        {msg.internalDateMs
                          ? new Date(msg.internalDateMs).toLocaleDateString('en-US', {
                              month: 'short',
                              day: 'numeric',
                            })
                          : ''}
                      </span>
                    </div>
                    <div
                      className={`text-body-md truncate ${
                        msg.isUnread
                          ? 'font-label font-semibold text-light-primary'
                          : 'font-body text-light-on-surface'
                      }`}
                    >
                      {msg.subject}
                    </div>
                    <div className="font-body text-body-sm text-light-on-surface-variant truncate">
                      {msg.snippet}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </section>

        {/* Right Reading Pane */}
        <section className="flex-1 min-w-0 rounded-md border border-light-outline-variant bg-light-surface-container-lowest flex flex-col overflow-hidden">
          {selectedMessage ? (
            <>
              <div className="p-5 border-b border-light-outline-variant flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <h2 className="font-headline text-headline-sm text-light-on-surface break-words">
                    {selectedMessage.subject}
                  </h2>
                  <div className="mt-1.5 flex flex-col gap-0.5 font-body text-body-sm text-light-on-surface-variant">
                    <div>
                      <span className="font-label text-light-on-surface">From:</span>{' '}
                      {selectedMessage.from}
                    </div>
                    {selectedMessage.to && (
                      <div>
                        <span className="font-label text-light-on-surface">To:</span>{' '}
                        {selectedMessage.to}
                      </div>
                    )}
                    <div className="font-mono text-mono-sm">
                      {selectedMessage.date}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleReply(selectedMessage)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                      reply
                    </span>
                    <span>Reply</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleStar(selectedMessage)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-light-outline-variant bg-light-surface-container-lowest font-label text-label-md text-light-on-surface hover:bg-light-surface-container-low cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                      {selectedMessage.isStarred ? 'star' : 'star_outline'}
                    </span>
                    <span>{selectedMessage.isStarred ? 'Unstar' : 'Star'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleUnread(selectedMessage)}
                    className="px-2.5 py-1.5 rounded border border-light-outline-variant bg-light-surface-container-lowest font-label text-label-md text-light-on-surface hover:bg-light-surface-container-low cursor-pointer"
                  >
                    {selectedMessage.isUnread ? 'Mark Read' : 'Mark Unread'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleTrash(selectedMessage)}
                    className="px-2.5 py-1.5 rounded border border-light-outline-variant bg-light-surface-container-lowest font-label text-label-md text-light-on-surface hover:bg-light-error-container hover:text-light-on-error-container cursor-pointer"
                  >
                    Trash
                  </button>
                  <button
                    type="button"
                    onClick={() => handlePermanentDelete(selectedMessage)}
                    className="px-2.5 py-1.5 rounded bg-light-error-container text-light-on-error-container font-label text-label-md hover:bg-light-error hover:text-light-on-error cursor-pointer"
                  >
                    Delete
                  </button>
                </div>
              </div>

              <div className="p-6 flex-1 overflow-y-auto whitespace-pre-wrap font-body text-body-md text-light-on-surface leading-relaxed">
                {selectedMessage.bodyText}
              </div>

              <div className="p-4 border-t border-light-outline-variant bg-light-surface-container-low flex flex-wrap items-center justify-between gap-3">
                <span className="font-mono text-mono-sm text-light-on-surface-variant">
                  Message ID: {selectedMessage.id}
                </span>
                <button
                  type="button"
                  onClick={() => handleRouteToWorkCompletion(selectedMessage)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface-container-lowest font-label text-label-md text-light-primary hover:bg-light-surface-container cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                    assignment_turned_in
                  </span>
                  <span>Attach to Work Completion Request</span>
                </button>
              </div>
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center p-8 text-light-on-surface-variant font-body text-body-md">
              Select an email message to read or compose a new message.
            </div>
          )}
        </section>
      </div>

      {/* Compose Email Modal */}
      {composeOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="compose-modal-title"
          className="fixed inset-0 z-40 bg-light-scrim/40 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-xl bg-light-surface-container-lowest rounded-lg border border-light-outline-variant shadow-xl overflow-hidden flex flex-col">
            <div className="p-5 border-b border-light-outline-variant flex items-center justify-between">
              <h3
                id="compose-modal-title"
                className="font-headline text-headline-sm text-light-on-surface"
              >
                Compose Email via Gmail
              </h3>
              <button
                type="button"
                onClick={() => setComposeOpen(false)}
                aria-label="Close compose dialog"
                className="inline-flex items-center justify-center w-8 h-8 rounded text-light-on-surface-variant hover:bg-light-surface-container-low cursor-pointer"
              >
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                  close
                </span>
              </button>
            </div>

            <div className="p-5 flex flex-col gap-3.5">
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-md text-light-on-surface">
                  To
                </span>
                <input
                  type="email"
                  value={composeTo}
                  onChange={(e) => setComposeTo(e.target.value)}
                  placeholder="client@company.com"
                  className="px-3 py-2 rounded border border-light-outline-variant bg-light-surface-container-lowest text-body-md text-light-on-surface focus:outline-none focus:border-light-primary focus:ring-1 focus:ring-light-primary"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-label text-label-md text-light-on-surface">
                  Cc (optional)
                </span>
                <input
                  type="text"
                  value={composeCc}
                  onChange={(e) => setComposeCc(e.target.value)}
                  placeholder="finance@company.com"
                  className="px-3 py-2 rounded border border-light-outline-variant bg-light-surface-container-lowest text-body-md text-light-on-surface focus:outline-none focus:border-light-primary focus:ring-1 focus:ring-light-primary"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-label text-label-md text-light-on-surface">
                  Subject
                </span>
                <input
                  type="text"
                  value={composeSubject}
                  onChange={(e) => setComposeSubject(e.target.value)}
                  placeholder="Invoice or billing inquiry subject"
                  className="px-3 py-2 rounded border border-light-outline-variant bg-light-surface-container-lowest text-body-md text-light-on-surface focus:outline-none focus:border-light-primary focus:ring-1 focus:ring-light-primary"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-label text-label-md text-light-on-surface">
                  Message
                </span>
                <textarea
                  rows={7}
                  value={composeBody}
                  onChange={(e) => setComposeBody(e.target.value)}
                  placeholder="Write your message..."
                  className="px-3 py-2 rounded border border-light-outline-variant bg-light-surface-container-lowest text-body-md text-light-on-surface focus:outline-none focus:border-light-primary focus:ring-1 focus:ring-light-primary"
                />
              </label>
            </div>

            <div className="p-4 border-t border-light-outline-variant bg-light-surface-container-low flex items-center justify-between gap-3">
              <button
                type="button"
                disabled={sending}
                onClick={handleSaveDraft}
                className="px-3.5 py-2 rounded border border-light-outline-variant bg-light-surface-container-lowest font-label text-label-md text-light-on-surface hover:bg-light-surface-container cursor-pointer"
              >
                Save Gmail Draft
              </button>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setComposeOpen(false)}
                  className="px-4 py-2 rounded border border-light-outline-variant bg-light-surface-container-lowest font-label text-label-md text-light-on-surface hover:bg-light-surface-container cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={sending}
                  onClick={handleSendCompose}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container disabled:opacity-50 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                    send
                  </span>
                  <span>Send via Gmail</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
