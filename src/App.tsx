import React from 'react';
import { FinOpsProvider, useFinOps } from './context/FinOpsContext';
import { GmailProvider } from './context/GmailContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PortalShell } from './components/PortalShell';
import { WorkCompletionView } from './components/WorkCompletionView';
import { ApprovalQueueView } from './components/ApprovalQueueView';
import { InvoicesCollectionsView } from './components/InvoicesCollectionsView';
import { ContractorTaxView } from './components/ContractorTaxView';
import { AuditLogView } from './components/AuditLogView';
import { GmailMailroomView } from './components/GmailMailroomView';
import { WorkspaceHubView } from './components/WorkspaceHubView';
import { GeminiChatbotView } from './components/GeminiChatbotView';
import { SmartSearchView } from './components/SmartSearchView';
import { AccountingCsvImportView } from './components/AccountingCsvImportView';
import { McpHandoffView } from './components/McpHandoffView';

const PortalRouter: React.FC = () => {
  const { activeTab, portalRole, setActiveTab } = useFinOps();
  const isAdminOnlyTab =
    activeTab === 'approval-queue' ||
    activeTab === 'contractors' ||
    activeTab === 'audit-log';

  return (
    <PortalShell>
      {isAdminOnlyTab && portalRole !== 'admin' ? (
        <main className="flex-1 p-8 flex items-center justify-center">
          <div className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-8 text-center max-w-md flex flex-col gap-3">
            <h2 className="font-headline text-headline-sm text-light-on-surface">
              Admin Access Required
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Internal contractor payout costs, tax TIN compliance, and company-wide margin summaries are restricted to Admin roles.
            </p>
            <button
              type="button"
              onClick={() => setActiveTab('work-completion')}
              className="mt-2 px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-lg cursor-pointer self-center"
            >
              Return to Work Completion
            </button>
          </div>
        </main>
      ) : (
        <>
          {activeTab === 'work-completion' && <WorkCompletionView />}
          {activeTab === 'approval-queue' && <ApprovalQueueView />}
          {activeTab === 'invoices' && <InvoicesCollectionsView />}
          {activeTab === 'contractors' && <ContractorTaxView />}
          {activeTab === 'audit-log' && <AuditLogView />}
          {activeTab === 'gmail' && <GmailMailroomView />}
          {activeTab === 'workspace' && <WorkspaceHubView />}
          {activeTab === 'assistant' && <GeminiChatbotView />}
          {activeTab === 'smart-match' && <SmartSearchView />}
          {activeTab === 'csv-import' && <AccountingCsvImportView />}
          {activeTab === 'mcp-handoff' && <McpHandoffView />}
        </>
      )}
    </PortalShell>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <FinOpsProvider>
        <GmailProvider>
          <PortalRouter />
        </GmailProvider>
      </FinOpsProvider>
    </ErrorBoundary>
  );
}
