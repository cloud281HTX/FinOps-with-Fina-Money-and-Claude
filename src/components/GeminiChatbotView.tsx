import React, { useEffect, useMemo, useRef, useState } from 'react';
import { formatCurrency, useFinOps } from '../context/FinOpsContext';
import {
  appendChatMessages,
  createChatSessionDoc,
  loadChatMessages,
  loadChatSessions,
  updateChatSessionMeta,
} from '../lib/finopsFirestore';
import type {
  ChatMessageItem,
  ChatSessionMeta,
  FinOpsChatRole,
  GeminiChatModel,
} from '../types/finops';

const MODEL_OPTIONS: Array<{
  id: GeminiChatModel;
  label: string;
  tier: string;
  summary: string;
}> = [
  {
    id: 'gemini-4-carbon',
    label: 'Gemini 4 Carbon',
    tier: 'Deep Reasoning',
    summary: 'Best for multi-line margin variance audits & GL reconciliation.',
  },
  {
    id: 'gemini-4-neon',
    label: 'Gemini 4 Neon',
    tier: 'Complex Interactive',
    summary: 'Best for multi-step collections & workflow planning.',
  },
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen',
    tier: 'General Tasks',
    summary: 'Balanced FinOps Q&A, policy checks & client drafting.',
  },
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash-Lite',
    tier: 'Fast Tasks',
    summary: 'Low-latency status lookups & concise summaries.',
  },
];

const ROLE_PRESETS: Array<{
  id: FinOpsChatRole;
  label: string;
  defaultModel: GeminiChatModel;
  description: string;
}> = [
  {
    id: 'margin-auditor',
    label: 'Margin & Risk Auditor',
    defaultModel: 'gemini-4-carbon',
    description: 'Evaluates gross margin, COGS ratios, and approval readiness.',
  },
  {
    id: 'collections-strategist',
    label: 'Collections Strategist',
    defaultModel: 'gemini-4-neon',
    description: 'Plans Sent-Proof cadence & overdue AR escalation outreach.',
  },
  {
    id: 'compliance-advisor',
    label: 'Tax & W-9 Compliance Advisor',
    defaultModel: 'gemini-4-hydrogen',
    description: 'Audits 1099 W-9 / W-8BEN blocks and ACH payout holds.',
  },
  {
    id: 'finops-copilot',
    label: 'General FinOps Copilot',
    defaultModel: 'gemini-3.5-flash-lite',
    description: 'Fast answers across Fina Money sync logs, invoices, and drafts.',
  },
];

const QUICK_PROMPTS = [
  'Audit gross margins across all pending approval requests and flag any below 40%.',
  'Which invoices are overdue or blocked at the Sent-Proof Gate, and what is our next step?',
  'Summarize all contractor tax holds blocking Fina Money ACH payouts right now.',
  'Draft a polite +15d overdue follow-up email for Meridian Cloud Systems (INV-2026-0182).',
];

function nowTimeLabel(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

export const GeminiChatbotView: React.FC = () => {
  const { firebaseUser, requests, invoices, contractors, auditLogs } = useFinOps();

  const [sessions, setSessions] = useState<ChatSessionMeta[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string>(() => `sess_${Date.now()}`);
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [rolePreset, setRolePreset] = useState<FinOpsChatRole>('margin-auditor');
  const [selectedModel, setSelectedModel] = useState<GeminiChatModel>('gemini-4-carbon');
  const [inputText, setInputText] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const threadEndRef = useRef<HTMLDivElement | null>(null);
  const sessionCreatedInDbRef = useRef<Set<string>>(new Set());

  const finopsContextSnapshot = useMemo(() => {
    const reqLines = requests.slice(0, 15).map((r) => {
      const billable = r.lines.reduce((s, l) => s + l.clientAmount, 0);
      const cost = r.lines.reduce((s, l) => s + l.costAmount, 0);
      const margin = billable > 0 ? (((billable - cost) / billable) * 100).toFixed(1) : '0.0';
      return `- Request ${r.id} (${r.clientName}): status=${r.status}, contractor=${r.contractorId}, billable=${formatCurrency(billable)}, cost=${formatCurrency(cost)}, margin=${margin}%, finaSync=${r.finaSyncStatus}`;
    });
    const invLines = invoices.slice(0, 15).map(
      (i) =>
        `- Invoice ${i.id} (${i.clientName}, ${i.projectId}): amount=${formatCurrency(i.amount)}, status=${i.status}, due=${i.dueDate}, stage=${i.collectionStage}, sentProof=${i.sentProof?.verified ? 'verified' : 'missing'}`
    );
    const conLines = contractors.slice(0, 15).map(
      (c) =>
        `- Contractor ${c.name} (${c.id}): classification=${c.classification}, taxStatus=${c.taxStatus}, pendingPayout=${formatCurrency(c.pendingPayout)}`
    );
    const logLines = auditLogs
      .slice(0, 10)
      .map((l) => `- [${l.timestamp}] ${l.entity}: ${l.pipelineStep} (${l.statusLabel})`);

    return [
      'APPROVAL REQUESTS:',
      ...reqLines,
      '',
      'INVOICES & SENT-PROOF GATE:',
      ...invLines,
      '',
      'CONTRACTORS & TAX COMPLIANCE:',
      ...conLines,
      '',
      'RECENT FINA SYNC LOGS:',
      ...logLines,
    ].join('\n');
  }, [requests, invoices, contractors, auditLogs]);

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isSending]);

  useEffect(() => {
    if (!firebaseUser) {
      setSessions([]);
      sessionCreatedInDbRef.current.clear();
      return;
    }

    let cancelled = false;
    setIsLoadingHistory(true);
    loadChatSessions(firebaseUser.uid)
      .then(async (list) => {
        if (cancelled) return;
        setSessions(list);
        list.forEach((s) => sessionCreatedInDbRef.current.add(s.id));
        if (list.length > 0) {
          const latest = list[0];
          setActiveSessionId(latest.id);
          setSelectedModel(latest.model);
          setRolePreset(latest.rolePreset);
          const loadedMsgs = await loadChatMessages(firebaseUser.uid, latest.id);
          if (!cancelled) {
            setMessages(loadedMsgs);
          }
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setErrorMsg(err instanceof Error ? err.message : 'Unable to load saved chats.');
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoadingHistory(false);
      });

    return () => {
      cancelled = true;
    };
  }, [firebaseUser]);

  const handleSelectSession = async (session: ChatSessionMeta) => {
    setActiveSessionId(session.id);
    setSelectedModel(session.model);
    setRolePreset(session.rolePreset);
    setErrorMsg(null);

    if (!firebaseUser) return;
    setIsLoadingHistory(true);
    try {
      const loaded = await loadChatMessages(firebaseUser.uid, session.id);
      setMessages(loaded);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load messages.');
    } finally {
      setIsLoadingHistory(false);
    }
  };

  const handleNewConversation = () => {
    const newId = `sess_${Date.now()}`;
    setActiveSessionId(newId);
    setMessages([]);
    setErrorMsg(null);
  };

  const handleRoleChange = (nextRole: FinOpsChatRole) => {
    setRolePreset(nextRole);
    const preset = ROLE_PRESETS.find((r) => r.id === nextRole);
    if (preset) {
      setSelectedModel(preset.defaultModel);
      if (firebaseUser && sessionCreatedInDbRef.current.has(activeSessionId)) {
        updateChatSessionMeta(firebaseUser.uid, activeSessionId, {
          model: preset.defaultModel,
          rolePreset: nextRole,
        }).catch(() => {});
      }
    }
  };

  const handleModelChange = (nextModel: GeminiChatModel) => {
    setSelectedModel(nextModel);
    if (firebaseUser && sessionCreatedInDbRef.current.has(activeSessionId)) {
      updateChatSessionMeta(firebaseUser.uid, activeSessionId, {
        model: nextModel,
        rolePreset,
      }).catch(() => {});
    }
  };

  const handleSendMessage = async (overrideText?: string) => {
    const text = (overrideText ?? inputText).trim();
    if (!text || isSending) return;

    setErrorMsg(null);
    if (!overrideText) setInputText('');

    const userMsg: ChatMessageItem = {
      id: `msg_u_${Date.now()}`,
      sessionId: activeSessionId,
      role: 'user',
      text,
      model: selectedModel,
      timestampLabel: nowTimeLabel(),
    };

    const historyForApi = messages.map((m) => ({ role: m.role, text: m.text }));
    const nextTitle =
      messages.length === 0 ? text.slice(0, 64) : sessions.find((s) => s.id === activeSessionId)?.title || text.slice(0, 64);

    setMessages((prev) => [...prev, userMsg]);
    setIsSending(true);

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: selectedModel,
          rolePreset,
          messages: historyForApi,
          message: text,
          finopsContext: finopsContextSnapshot,
        }),
      });

      const payload = (await res.json()) as { text?: string; error?: string; model?: GeminiChatModel };
      if (!res.ok) {
        throw new Error(payload.error || 'Assistant request failed.');
      }

      const modelMsg: ChatMessageItem = {
        id: `msg_m_${Date.now() + 1}`,
        sessionId: activeSessionId,
        role: 'model',
        text: payload.text || 'No response received.',
        model: payload.model || selectedModel,
        timestampLabel: nowTimeLabel(),
      };

      setMessages((prev) => [...prev, modelMsg]);

      if (firebaseUser) {
        const meta: ChatSessionMeta = {
          id: activeSessionId,
          title: nextTitle,
          model: selectedModel,
          rolePreset,
        };
        if (!sessionCreatedInDbRef.current.has(activeSessionId)) {
          await createChatSessionDoc(firebaseUser.uid, meta);
          sessionCreatedInDbRef.current.add(activeSessionId);
          setSessions((prev) => [meta, ...prev]);
        }
        await appendChatMessages(firebaseUser.uid, activeSessionId, [userMsg, modelMsg], {
          title: nextTitle,
          model: selectedModel,
          rolePreset,
        });
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to send message.');
    } finally {
      setIsSending(false);
    }
  };

  return (
    <main className="flex-1 p-4 sm:p-8 max-w-7xl w-full mx-auto flex flex-col gap-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Configuration & Session Sidebar */}
        <aside className="lg:col-span-4 flex flex-col gap-4">
          <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-5 flex flex-col gap-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-headline text-title-lg text-light-on-surface">
                Assistant Role & Model
              </h2>
              <button
                type="button"
                onClick={handleNewConversation}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container cursor-pointer"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  add
                </span>
                <span>New Chat</span>
              </button>
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="finops-role-select"
                className="font-label text-label-md text-light-on-surface"
              >
                System Role Instruction
              </label>
              <select
                id="finops-role-select"
                value={rolePreset}
                onChange={(e) => handleRoleChange(e.target.value as FinOpsChatRole)}
                className="w-full px-3 py-2 rounded border border-light-outline-variant bg-light-surface-container-lowest font-body text-body-md text-light-on-surface focus:outline-none focus:border-light-primary"
              >
                {ROLE_PRESETS.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label}
                  </option>
                ))}
              </select>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                {ROLE_PRESETS.find((r) => r.id === rolePreset)?.description}
              </p>
            </div>

            <div className="flex flex-col gap-2">
              <span className="font-label text-label-md text-light-on-surface">
                Gemini Model Routing
              </span>
              <div className="flex flex-col gap-2">
                {MODEL_OPTIONS.map((m) => {
                  const active = selectedModel === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => handleModelChange(m.id)}
                      className={`text-left p-3 rounded border transition-colors cursor-pointer ${
                        active
                          ? 'border-light-primary bg-light-primary-container/10'
                          : 'border-light-outline-variant bg-light-surface-container-lowest hover:bg-light-surface-container-low'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-label text-label-md text-light-on-surface">
                          {m.label}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-light-secondary-container text-light-on-secondary-container font-label text-label-sm">
                          {m.tier}
                        </span>
                      </div>
                      <p className="font-body text-body-sm text-light-on-surface-variant mt-1">
                        {m.summary}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {firebaseUser && (
            <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-5 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h3 className="font-headline text-title-md text-light-on-surface">
                  Saved Conversations
                </h3>
                <span className="font-mono text-mono-sm text-light-on-surface-variant">
                  Firestore
                </span>
              </div>
              {sessions.length === 0 ? (
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Send a message to save this conversation to your workspace.
                </p>
              ) : (
                <div className="flex flex-col gap-1.5 max-h-56 overflow-y-auto">
                  {sessions.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => handleSelectSession(s)}
                      className={`w-full text-left px-3 py-2 rounded border transition-colors cursor-pointer ${
                        s.id === activeSessionId
                          ? 'border-light-primary bg-light-surface-container-low'
                          : 'border-transparent hover:bg-light-surface-container-low'
                      }`}
                    >
                      <div className="font-label text-label-md text-light-on-surface truncate">
                        {s.title}
                      </div>
                      <div className="font-mono text-mono-sm text-light-on-surface-variant truncate">
                        {s.model}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </section>
          )}
        </aside>

        {/* Scrollable Multi-Turn Conversation Thread */}
        <section className="lg:col-span-8 bg-light-surface-container-lowest border border-light-outline-variant rounded-lg flex flex-col h-[72vh] min-h-[540px] overflow-hidden">
          <div className="px-5 py-4 border-b border-light-outline-variant flex flex-wrap items-center justify-between gap-2 bg-light-surface-container-low/50">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded bg-light-primary text-light-on-primary flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                  smart_toy
                </span>
              </div>
              <div>
                <div className="font-headline text-title-md text-light-on-surface">
                  {ROLE_PRESETS.find((r) => r.id === rolePreset)?.label}
                </div>
                <div className="font-body text-body-sm text-light-on-surface-variant">
                  Grounded with live FinOps approvals, invoices, contractors & audit logs
                </div>
              </div>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-info-container text-on-info-container font-mono text-mono-sm">
              {selectedModel}
            </span>
          </div>

          <div className="flex-1 overflow-y-auto p-5 flex flex-col gap-4">
            {isLoadingHistory ? (
              <div className="py-12 text-center font-body text-body-md text-light-on-surface-variant">
                Loading conversation history...
              </div>
            ) : messages.length === 0 ? (
              <div className="my-auto flex flex-col items-center text-center max-w-xl mx-auto gap-4 py-6">
                <div className="w-12 h-12 rounded-full bg-light-surface-container-low border border-light-outline-variant flex items-center justify-center text-light-primary">
                  <span className="material-symbols-outlined text-[24px]" aria-hidden="true">
                    auto_awesome
                  </span>
                </div>
                <div>
                  <h3 className="font-headline text-headline-sm text-light-on-surface">
                    Ask your FinOps Operations Assistant
                  </h3>
                  <p className="font-body text-body-sm text-light-on-surface-variant mt-1">
                    Multi-turn reasoning powered by Gemini 4 & 3.5 Flash-Lite with real-time awareness of your ledger queues.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full text-left mt-2">
                  {QUICK_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => handleSendMessage(prompt)}
                      className="p-3 rounded border border-light-outline-variant bg-light-surface-container-lowest hover:bg-light-surface-container-low font-body text-body-sm text-light-on-surface transition-colors cursor-pointer"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg) => {
                const isUser = msg.role === 'user';
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col gap-1 max-w-[85%] ${
                      isUser ? 'self-end items-end' : 'self-start items-start'
                    }`}
                  >
                    <div className="flex items-center gap-2 px-1">
                      <span className="font-label text-label-sm text-light-on-surface-variant">
                        {isUser ? 'You' : 'FinOps Assistant'}
                      </span>
                      {!isUser && (
                        <span className="font-mono text-mono-sm text-light-on-surface-variant">
                          {msg.model}
                        </span>
                      )}
                      <span className="font-mono text-mono-sm text-light-on-surface-variant/75">
                        {msg.timestampLabel}
                      </span>
                    </div>
                    <div
                      className={`px-4 py-3 rounded-lg font-body text-body-md whitespace-pre-wrap break-words ${
                        isUser
                          ? 'bg-light-primary text-light-on-primary'
                          : 'bg-light-surface-container-low border border-light-outline-variant text-light-on-surface'
                      }`}
                    >
                      {msg.text}
                    </div>
                  </div>
                );
              })
            )}

            {isSending && (
              <div className="self-start flex items-center gap-2 px-4 py-3 rounded-lg bg-light-surface-container-low border border-light-outline-variant font-body text-body-sm text-light-on-surface-variant">
                <span className="material-symbols-outlined text-[18px] animate-spin" aria-hidden="true">
                  progress_activity
                </span>
                <span>Thinking with {selectedModel}...</span>
              </div>
            )}
            <div ref={threadEndRef} />
          </div>

          {errorMsg && (
            <div className="mx-5 mb-2 px-3 py-2 rounded bg-light-error-container text-light-on-error-container font-body text-body-sm">
              {errorMsg}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSendMessage();
            }}
            className="p-4 border-t border-light-outline-variant bg-light-surface-container-low/40 flex items-end gap-3"
          >
            <textarea
              rows={2}
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSendMessage();
                }
              }}
              placeholder="Ask about margin approvals, overdue collections, W-9 blocks, or draft a client email..."
              className="flex-1 px-3.5 py-2.5 rounded border border-light-outline-variant bg-light-surface-container-lowest font-body text-body-md text-light-on-surface resize-none focus:outline-none focus:border-light-primary"
            />
            <button
              type="submit"
              disabled={!inputText.trim() || isSending}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container disabled:opacity-50 cursor-pointer shrink-0"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                send
              </span>
              <span>Send</span>
            </button>
          </form>
        </section>
      </div>
    </main>
  );
};
