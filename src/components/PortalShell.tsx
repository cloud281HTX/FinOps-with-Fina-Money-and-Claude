import React, { useState } from 'react';
import { useFinOps } from '../context/FinOpsContext';
import { useGmail } from '../context/GmailContext';
import type { PortalTab } from '../types/finops';
import { GoogleSignInButton } from './GoogleSignInButton';

const PAGE_META: Record<
  PortalTab,
  { section: string; title: string; roleLabel: string }
> = {
  'work-completion': {
    section: 'Requester View',
    title: 'Work Completion Request Form',
    roleLabel: 'Delivery Ops Lead',
  },
  'approval-queue': {
    section: 'Admin View',
    title: 'Admin Margin & Invoice Approval Queue',
    roleLabel: 'Finance Ops Lead',
  },
  invoices: {
    section: 'Billing & AR',
    title: 'Invoices, Sent-Proof Gate & Collections Tracker',
    roleLabel: 'Finance Ops Lead',
  },
  contractors: {
    section: 'Compliance',
    title: 'Contractor Tax & W-9 Directory',
    roleLabel: 'Finance Ops Lead',
  },
  'audit-log': {
    section: 'Integrations',
    title: 'Fina Money & Claude Pro Sync Audit Log',
    roleLabel: 'Finance Ops Lead',
  },
  gmail: {
    section: 'Communications',
    title: 'Gmail Billing Mailroom',
    roleLabel: 'Finance Ops Lead',
  },
  workspace: {
    section: 'Google Workspace',
    title: 'Google Drive, Sheets & Contacts Hub',
    roleLabel: 'Finance Ops Lead',
  },
  assistant: {
    section: 'AI Intelligence',
    title: 'FinOps Gemini Assistant',
    roleLabel: 'Finance Ops Lead',
  },
  'smart-match': {
    section: 'Semantic Discovery',
    title: 'Smart Search & Multimodal Match',
    roleLabel: 'Finance Ops Lead',
  },
  'csv-import': {
    section: 'Data Import',
    title: 'QuickBooks & Xero CSV Import & Mapping',
    roleLabel: 'Finance Ops Lead',
  },
  'mcp-handoff': {
    section: 'Developer Handoff',
    title: 'Claude Code MCP Server & Debugger',
    roleLabel: 'Finance Ops Lead',
  },
};

export const PortalShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    portalRole,
    setPortalRole,
    activeTab,
    setActiveTab,
    firebaseUser,
    dbStatus,
    dbError,
    pendingApprovalCount,
    invoiceAttentionCount,
    missingTaxCount,
    resetDemoState,
  } = useFinOps();
  const {
    needsAuth,
    isLoggingIn,
    profile,
    user,
    signInWithGoogle,
    signOutGoogle,
  } = useGmail();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const meta = PAGE_META[activeTab];

  const allNavItems: Array<{
    id: PortalTab;
    label: string;
    icon: string;
    adminOnly?: boolean;
    badge?: number;
    badgeText?: string;
    badgeVariant?: 'secondary' | 'error' | 'success';
  }> = [
    {
      id: 'work-completion',
      label: 'Work Completion',
      icon: 'assignment_turned_in',
    },
    {
      id: 'approval-queue',
      label: 'Approval Queue',
      icon: 'fact_check',
      adminOnly: true,
      badge: pendingApprovalCount,
      badgeVariant: 'secondary',
    },
    {
      id: 'invoices',
      label: 'Invoices & Collections',
      icon: 'receipt_long',
      badge: invoiceAttentionCount,
      badgeVariant: 'secondary',
    },
    {
      id: 'contractors',
      label: 'Contractor Tax & W-9',
      icon: 'badge',
      adminOnly: true,
      badge: missingTaxCount,
      badgeVariant: missingTaxCount > 0 ? 'error' : 'secondary',
    },
    {
      id: 'audit-log',
      label: 'Fina Sync Audit Log',
      icon: 'sync_alt',
      adminOnly: true,
    },
    {
      id: 'gmail',
      label: 'Gmail Mailroom',
      icon: 'mail',
      badgeText: needsAuth ? undefined : 'Live',
      badgeVariant: 'success',
    },
    {
      id: 'workspace',
      label: 'Drive, Sheets & Contacts',
      icon: 'cloud_sync',
      badgeText: needsAuth ? undefined : 'Live',
      badgeVariant: 'success',
    },
    {
      id: 'assistant',
      label: 'Gemini Copilot',
      icon: 'smart_toy',
    },
    {
      id: 'smart-match',
      label: 'Smart Search & Match',
      icon: 'manage_search',
    },
    {
      id: 'csv-import',
      label: 'QB & Xero CSV Import',
      icon: 'upload_file',
    },
    {
      id: 'mcp-handoff',
      label: 'Claude Code MCP',
      icon: 'terminal',
    },
  ];

  const navItems = allNavItems.filter(
    (item) => portalRole === 'admin' || !item.adminOnly
  );

  const handleSelectTab = (tab: PortalTab) => {
    setActiveTab(tab);
    setMobileMenuOpen(false);
  };

  const activeUser = firebaseUser || user;
  const connectedEmail = profile?.emailAddress || activeUser?.email;

  const sidebarContent = (
    <>
      <div className="p-5 flex flex-col gap-6">
        <div className="flex items-center justify-between px-2 py-1">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded bg-nav-surface-active flex items-center justify-center text-on-nav-surface-active shrink-0">
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                account_balance
              </span>
            </div>
            <div className="min-w-0">
              <div className="font-headline text-title-md text-on-nav-surface-active leading-tight">
                ai Book Keeper on Claude
              </div>
              <div className="font-body text-label-sm text-on-nav-surface/75 truncate">
                Fina Money · FinOps
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close navigation menu"
            className="lg:hidden inline-flex items-center justify-center w-8 h-8 rounded text-on-nav-surface/80 hover:bg-nav-surface-active"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
              close
            </span>
          </button>
        </div>

        <nav aria-label="Primary Navigation" className="flex flex-col gap-1.5">
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectTab(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded font-label text-label-lg transition-colors duration-state-change text-left cursor-pointer ${
                  isActive
                    ? 'bg-nav-surface-active text-on-nav-surface-active'
                    : 'text-on-nav-surface/85 hover:bg-nav-surface-active/60 hover:text-on-nav-surface-active'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <span className="material-symbols-outlined text-[19px] shrink-0" aria-hidden="true">
                    {item.icon}
                  </span>
                  <span className="truncate">{item.label}</span>
                </span>
                {typeof item.badge === 'number' && (
                  <span
                    className={`inline-flex items-center justify-center min-w-6 h-6 px-1.5 rounded-full tabular-nums font-label text-label-md shrink-0 ${
                      item.badgeVariant === 'error'
                        ? 'bg-light-error-container text-light-on-error-container'
                        : 'bg-light-secondary-container text-light-on-secondary-container'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
                {item.badgeText && (
                  <span className="inline-flex items-center justify-center px-2 h-5 rounded-full bg-success-container text-on-success-container font-label text-label-sm shrink-0">
                    {item.badgeText}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="p-4 border-t border-on-nav-surface/15 flex flex-col gap-3">
        <div className="px-2.5 py-2 rounded bg-nav-surface-active/70 flex flex-col gap-1.5">
          <span className="font-label text-label-sm text-on-nav-surface/75">
            Active Role View
          </span>
          <div className="grid grid-cols-2 gap-1 bg-nav-surface p-1 rounded border border-on-nav-surface/15">
            <button
              type="button"
              onClick={() => setPortalRole('admin')}
              className={`px-2 py-1 rounded font-label text-label-sm transition-colors cursor-pointer ${
                portalRole === 'admin'
                  ? 'bg-light-primary text-light-on-primary'
                  : 'text-on-nav-surface/80 hover:text-on-nav-surface-active'
              }`}
            >
              Admin
            </button>
            <button
              type="button"
              onClick={() => setPortalRole('requester')}
              className={`px-2 py-1 rounded font-label text-label-sm transition-colors cursor-pointer ${
                portalRole === 'requester'
                  ? 'bg-light-primary text-light-on-primary'
                  : 'text-on-nav-surface/80 hover:text-on-nav-surface-active'
              }`}
            >
              Requester
            </button>
          </div>
        </div>
        <div className="px-3 py-2.5 rounded bg-nav-surface-active/70 flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <span className="font-label text-label-md text-on-nav-surface/85">
              {firebaseUser ? 'Firestore Cloud' : 'Workspace Mode'}
            </span>
            <span className="inline-flex items-center gap-1.5 text-label-sm text-success-container">
              <span className="w-2 h-2 rounded-full bg-success-container" aria-hidden="true" />
              <span>
                {dbStatus === 'syncing'
                  ? 'Syncing'
                  : dbStatus === 'synced'
                  ? 'Synced'
                  : dbStatus === 'error'
                  ? 'Error'
                  : 'Local Preview'}
              </span>
            </span>
          </div>
          <div className="font-body text-label-sm text-on-nav-surface/70">
            {firebaseUser
              ? 'Persistent Google-authenticated ledger'
              : 'Sign in with Google to persist data'}
          </div>
        </div>
        <div className="flex items-center justify-between gap-2 px-2 py-1">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-full bg-light-secondary-container text-light-on-secondary-container flex items-center justify-center font-label text-label-md shrink-0">
              {(activeUser?.displayName || 'ER')
                .split(' ')
                .map((p) => p[0])
                .join('')
                .slice(0, 2)
                .toUpperCase()}
            </div>
            <div className="min-w-0">
              <div className="font-label text-label-md text-on-nav-surface-active truncate">
                {activeUser?.displayName || 'Elena Rostova'}
              </div>
              <div className="font-body text-label-sm text-on-nav-surface/70 truncate">
                {portalRole === 'admin' ? 'Admin · Finance Ops' : 'Requester / Worker'}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={resetDemoState}
            title="Reset workspace data"
            aria-label="Reset workspace data"
            className="inline-flex items-center justify-center w-8 h-8 rounded text-on-nav-surface/65 hover:text-on-nav-surface-active hover:bg-nav-surface-active/60 transition-colors shrink-0 cursor-pointer"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              restart_alt
            </span>
          </button>
        </div>
      </div>
    </>
  );

  return (
    <div className="min-h-screen flex bg-light-surface text-light-on-surface font-body">
      {/* Desktop Persistent Slate/Navy Navigation Rail */}
      <aside className="hidden lg:flex w-64 shrink-0 bg-nav-surface text-on-nav-surface min-h-screen flex-col justify-between border-r border-light-outline-variant/20 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-light-scrim/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 w-64 bg-nav-surface text-on-nav-surface min-h-screen flex flex-col justify-between">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 bg-light-surface-container-lowest border-b border-light-outline-variant px-4 sm:px-8 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden inline-flex items-center justify-center w-9 h-9 rounded border border-light-outline-variant text-light-on-surface hover:bg-light-surface-container-low shrink-0"
            >
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                menu
              </span>
            </button>
            <span className="hidden sm:inline font-body text-body-sm text-light-on-surface-variant whitespace-nowrap">
              {meta.section}
            </span>
            <span className="hidden sm:inline text-light-outline-variant" aria-hidden="true">
              /
            </span>
            <h1 className="font-headline text-title-lg text-light-on-surface truncate">
              {meta.title}
            </h1>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            {!activeUser ? (
              <GoogleSignInButton
                onClick={signInWithGoogle}
                disabled={isLoggingIn}
                label={isLoggingIn ? 'Signing in...' : 'Sign in with Google'}
              />
            ) : (
              <div className="flex items-center gap-2">
                {needsAuth ? (
                  <button
                    type="button"
                    onClick={signInWithGoogle}
                    disabled={isLoggingIn}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-light-outline-variant bg-light-surface-container-lowest font-label text-label-sm text-light-on-surface hover:bg-light-surface-container-low cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                      cloud_sync
                    </span>
                    <span className="max-w-44 truncate">
                      {connectedEmail ? `${connectedEmail} · Connect Google` : 'Connect Google'}
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setActiveTab('workspace')}
                    className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-info-container text-on-info-container font-label text-label-sm whitespace-nowrap hover:opacity-90 cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                      cloud_done
                    </span>
                    <span className="max-w-44 truncate">{connectedEmail || 'Workspace Connected'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={signOutGoogle}
                  className="px-2.5 py-1 rounded border border-light-outline-variant bg-light-surface-container-lowest font-label text-label-sm text-light-on-surface hover:bg-light-surface-container-low whitespace-nowrap cursor-pointer"
                >
                  Sign out
                </button>
              </div>
            )}
            <span className="hidden xl:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-success-container text-on-success-container font-label text-label-md whitespace-nowrap">
              <span className="w-2 h-2 rounded-full bg-success" aria-hidden="true" />
              <span>Fina Money Connected</span>
            </span>
            <span className="hidden sm:inline font-mono text-mono-sm text-light-on-surface-variant tabular-nums whitespace-nowrap">
              Dec 10, 2026
            </span>
          </div>
        </header>

        {dbError && (
          <div className="mx-4 sm:mx-8 mt-4 px-4 py-2.5 rounded border border-light-error bg-light-error-container text-light-on-error-container font-body text-body-sm flex items-center justify-between gap-2">
            <span className="truncate">Firestore sync notice: {dbError}</span>
          </div>
        )}

        {children}
      </div>
    </div>
  );
};
