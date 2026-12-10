import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import type { User } from 'firebase/auth';
import {
  clearCachedToken,
  getAccessToken,
  googleSignIn,
  initAuth,
  logout,
} from '../lib/googleAuth';
import {
  createGmailDraft,
  deleteGmailMessagePermanently,
  getGmailProfile,
  listGmailLabels,
  listGmailMessages,
  modifyGmailMessageLabels,
  sendGmailMessage,
  trashGmailMessage,
  type GmailLabel,
  type GmailMessage,
  type GmailProfile,
} from '../lib/gmailApi';

export interface GmailConfirmRequest {
  title: string;
  description: string;
  details?: Array<{ label: string; value: string }>;
  confirmLabel: string;
  tone?: 'primary' | 'destructive';
}

interface GmailContextValue {
  user: User | null;
  profile: GmailProfile | null;
  needsAuth: boolean;
  isLoggingIn: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<string | null>;
  signOutGoogle: () => Promise<void>;
  ensureAccessToken: () => Promise<string | null>;
  fetchMessages: (opts?: {
    q?: string;
    labelIds?: string[];
    maxResults?: number;
  }) => Promise<GmailMessage[]>;
  fetchLabels: () => Promise<GmailLabel[]>;
  confirmAndSendEmail: (params: {
    to: string;
    subject: string;
    body: string;
    cc?: string;
    actionSummary?: string;
  }) => Promise<{ id: string; threadId: string } | null>;
  confirmAndSaveDraft: (params: {
    to: string;
    subject: string;
    body: string;
    cc?: string;
  }) => Promise<{ id: string } | null>;
  confirmAndModifyLabels: (
    message: GmailMessage,
    opts: {
      title: string;
      description: string;
      confirmLabel: string;
      addLabelIds?: string[];
      removeLabelIds?: string[];
    }
  ) => Promise<boolean>;
  confirmAndTrashMessage: (message: GmailMessage) => Promise<boolean>;
  confirmAndDeleteMessage: (message: GmailMessage) => Promise<boolean>;
}

const GmailContext = createContext<GmailContextValue | null>(null);

export const GmailProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<GmailProfile | null>(null);
  const [needsAuth, setNeedsAuth] = useState<boolean>(true);
  const [isLoggingIn, setIsLoggingIn] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [pendingConfirm, setPendingConfirm] = useState<{
    req: GmailConfirmRequest;
    resolve: (ok: boolean) => void;
  } | null>(null);

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    const unsubscribe = initAuth(
      (authedUser, token) => {
        if (!mountedRef.current) return;
        setUser(authedUser);
        setNeedsAuth(false);
        getGmailProfile(token)
          .then((p) => {
            if (mountedRef.current) setProfile(p);
          })
          .catch(() => {
            // ignore profile error
          });
      },
      () => {
        if (!mountedRef.current) return;
        setUser(null);
        setProfile(null);
        setNeedsAuth(true);
      }
    );

    return () => {
      mountedRef.current = false;
      unsubscribe();
    };
  }, []);

  const requestConfirmation = useCallback((req: GmailConfirmRequest) => {
    return new Promise<boolean>((resolve) => {
      setPendingConfirm({ req, resolve });
    });
  }, []);

  const handleConfirmDecision = (ok: boolean) => {
    if (!pendingConfirm) return;
    pendingConfirm.resolve(ok);
    setPendingConfirm(null);
  };

  const signInWithGoogle = useCallback(async (): Promise<string | null> => {
    setIsLoggingIn(true);
    setAuthError(null);
    try {
      const result = await googleSignIn();
      if (result) {
        setUser(result.user);
        if (result.accessToken) {
          setNeedsAuth(false);
          try {
            const p = await getGmailProfile(result.accessToken);
            setProfile(p);
          } catch {
            // ignore non-critical profile fetch failure
          }
        }
        return result.accessToken;
      }
      return null;
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Google Sign-In failed.';
      setAuthError(msg);
      return null;
    } finally {
      setIsLoggingIn(false);
    }
  }, []);

  const signOutGoogle = useCallback(async () => {
    await logout();
    setUser(null);
    setProfile(null);
    setNeedsAuth(true);
  }, []);

  const ensureAccessToken = useCallback(async (): Promise<string | null> => {
    const token = await getAccessToken();
    if (!token) {
      setNeedsAuth(true);
      return null;
    }
    return token;
  }, []);

  const handleApiError = useCallback((err: unknown) => {
    const status = (err as { status?: number })?.status;
    if (status === 401) {
      clearCachedToken();
      setNeedsAuth(true);
      setAuthError('Gmail session expired. Please sign in with Google again.');
    }
    throw err;
  }, []);

  const fetchMessages = useCallback(
    async (opts?: { q?: string; labelIds?: string[]; maxResults?: number }) => {
      const token = await ensureAccessToken();
      if (!token) throw new Error('Please sign in with Google to access Gmail.');
      try {
        return await listGmailMessages(token, opts);
      } catch (err) {
        return handleApiError(err);
      }
    },
    [ensureAccessToken, handleApiError]
  );

  const fetchLabels = useCallback(async () => {
    const token = await ensureAccessToken();
    if (!token) throw new Error('Please sign in with Google to access Gmail.');
    try {
      return await listGmailLabels(token);
    } catch (err) {
      return handleApiError(err);
    }
  }, [ensureAccessToken, handleApiError]);

  const confirmAndSendEmail = useCallback(
    async (params: {
      to: string;
      subject: string;
      body: string;
      cc?: string;
      actionSummary?: string;
    }) => {
      const token = await ensureAccessToken();
      if (!token) throw new Error('Please sign in with Google to send email.');

      const confirmed = await requestConfirmation({
        title: 'Send Email via Gmail?',
        description:
          params.actionSummary ||
          'This will send an email from your connected Gmail account.',
        details: [
          { label: 'To', value: params.to },
          ...(params.cc?.trim() ? [{ label: 'Cc', value: params.cc.trim() }] : []),
          { label: 'Subject', value: params.subject },
          {
            label: 'Message Preview',
            value:
              params.body.length > 180
                ? `${params.body.slice(0, 180)}...`
                : params.body,
          },
        ],
        confirmLabel: 'Confirm & Send Email',
        tone: 'primary',
      });

      if (!confirmed) return null;

      try {
        return await sendGmailMessage(token, params);
      } catch (err) {
        return handleApiError(err);
      }
    },
    [ensureAccessToken, handleApiError, requestConfirmation]
  );

  const confirmAndSaveDraft = useCallback(
    async (params: {
      to: string;
      subject: string;
      body: string;
      cc?: string;
    }) => {
      const token = await ensureAccessToken();
      if (!token) throw new Error('Please sign in with Google to save draft.');

      const confirmed = await requestConfirmation({
        title: 'Save Draft in Gmail?',
        description:
          'This will create a new draft email in your Gmail Drafts folder.',
        details: [
          { label: 'To', value: params.to || '(No recipient)' },
          { label: 'Subject', value: params.subject || '(No subject)' },
        ],
        confirmLabel: 'Confirm Save Draft',
        tone: 'primary',
      });

      if (!confirmed) return null;

      try {
        return await createGmailDraft(token, params);
      } catch (err) {
        return handleApiError(err);
      }
    },
    [ensureAccessToken, handleApiError, requestConfirmation]
  );

  const confirmAndModifyLabels = useCallback(
    async (
      message: GmailMessage,
      opts: {
        title: string;
        description: string;
        confirmLabel: string;
        addLabelIds?: string[];
        removeLabelIds?: string[];
      }
    ) => {
      const token = await ensureAccessToken();
      if (!token) throw new Error('Please sign in with Google to update Gmail.');

      const confirmed = await requestConfirmation({
        title: opts.title,
        description: opts.description,
        details: [
          { label: 'Subject', value: message.subject },
          { label: 'From', value: message.from },
        ],
        confirmLabel: opts.confirmLabel,
        tone: 'primary',
      });

      if (!confirmed) return false;

      try {
        await modifyGmailMessageLabels(token, message.id, {
          addLabelIds: opts.addLabelIds,
          removeLabelIds: opts.removeLabelIds,
        });
        return true;
      } catch (err) {
        handleApiError(err);
        return false;
      }
    },
    [ensureAccessToken, handleApiError, requestConfirmation]
  );

  const confirmAndTrashMessage = useCallback(
    async (message: GmailMessage) => {
      const token = await ensureAccessToken();
      if (!token) throw new Error('Please sign in with Google to trash email.');

      const confirmed = await requestConfirmation({
        title: 'Move Email to Gmail Trash?',
        description:
          'This will move the selected email message to your Gmail Trash folder.',
        details: [
          { label: 'Subject', value: message.subject },
          { label: 'From', value: message.from },
        ],
        confirmLabel: 'Move to Trash',
        tone: 'destructive',
      });

      if (!confirmed) return false;

      try {
        await trashGmailMessage(token, message.id);
        return true;
      } catch (err) {
        handleApiError(err);
        return false;
      }
    },
    [ensureAccessToken, handleApiError, requestConfirmation]
  );

  const confirmAndDeleteMessage = useCallback(
    async (message: GmailMessage) => {
      const token = await ensureAccessToken();
      if (!token) throw new Error('Please sign in with Google to delete email.');

      const confirmed = await requestConfirmation({
        title: 'Permanently Delete Email?',
        description:
          'This will permanently delete this email from Gmail. This action cannot be undone.',
        details: [
          { label: 'Subject', value: message.subject },
          { label: 'From', value: message.from },
        ],
        confirmLabel: 'Delete Permanently',
        tone: 'destructive',
      });

      if (!confirmed) return false;

      try {
        await deleteGmailMessagePermanently(token, message.id);
        return true;
      } catch (err) {
        handleApiError(err);
        return false;
      }
    },
    [ensureAccessToken, handleApiError, requestConfirmation]
  );

  return (
    <GmailContext.Provider
      value={{
        user,
        profile,
        needsAuth,
        isLoggingIn,
        authError,
        signInWithGoogle,
        signOutGoogle,
        ensureAccessToken,
        fetchMessages,
        fetchLabels,
        confirmAndSendEmail,
        confirmAndSaveDraft,
        confirmAndModifyLabels,
        confirmAndTrashMessage,
        confirmAndDeleteMessage,
      }}
    >
      {children}

      {/* Mandatory Confirmation Dialog for Mutating / Sending / Deleting Gmail Operations */}
      {pendingConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="gmail-confirm-title"
          className="fixed inset-0 z-50 bg-light-scrim/50 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md bg-light-surface-container-lowest rounded-lg border border-light-outline-variant shadow-xl overflow-hidden">
            <div className="p-5 border-b border-light-outline-variant flex items-start gap-3">
              <div
                className={`w-10 h-10 rounded flex items-center justify-center shrink-0 ${
                  pendingConfirm.req.tone === 'destructive'
                    ? 'bg-light-error-container text-light-on-error-container'
                    : 'bg-info-container text-on-info-container'
                }`}
              >
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                  {pendingConfirm.req.tone === 'destructive' ? 'warning' : 'mail'}
                </span>
              </div>
              <div>
                <h3
                  id="gmail-confirm-title"
                  className="font-headline text-headline-sm text-light-on-surface"
                >
                  {pendingConfirm.req.title}
                </h3>
                <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
                  {pendingConfirm.req.description}
                </p>
              </div>
            </div>

            {pendingConfirm.req.details && pendingConfirm.req.details.length > 0 && (
              <div className="p-5 flex flex-col gap-2.5 bg-light-surface-container-low/60">
                {pendingConfirm.req.details.map((item) => (
                  <div key={item.label} className="flex flex-col gap-0.5">
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      {item.label}
                    </span>
                    <span className="font-body text-body-sm text-light-on-surface break-words whitespace-pre-wrap">
                      {item.value}
                    </span>
                  </div>
                ))}
              </div>
            )}

            <div className="p-4 border-t border-light-outline-variant bg-light-surface-container-low flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => handleConfirmDecision(false)}
                className="px-4 py-2 rounded border border-light-outline-variant bg-light-surface-container-lowest font-label text-label-md text-light-on-surface hover:bg-light-surface-container-low cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleConfirmDecision(true)}
                className={`px-4 py-2 rounded font-label text-label-md cursor-pointer ${
                  pendingConfirm.req.tone === 'destructive'
                    ? 'bg-light-error text-light-on-error hover:opacity-90'
                    : 'bg-light-primary text-light-on-primary hover:bg-light-primary-container'
                }`}
              >
                {pendingConfirm.req.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </GmailContext.Provider>
  );
};

export function useGmail(): GmailContextValue {
  const ctx = useContext(GmailContext);
  if (!ctx) throw new Error('useGmail must be used within GmailProvider');
  return ctx;
}
