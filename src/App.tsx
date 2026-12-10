import React from 'react';
import { FinOpsProvider, useFinOps } from './context/FinOpsContext';
import { PortalShell } from './components/PortalShell';
import { WorkCompletionView } from './components/WorkCompletionView';
import { ApprovalQueueView } from './components/ApprovalQueueView';
import { InvoicesCollectionsView } from './components/InvoicesCollectionsView';
import { ContractorTaxView } from './components/ContractorTaxView';
import { AuditLogView } from './components/AuditLogView';

const PortalRouter: React.FC = () => {
  const { activeTab } = useFinOps();

  return (
    <PortalShell>
      {activeTab === 'work-completion' && <WorkCompletionView />}
      {activeTab === 'approval-queue' && <ApprovalQueueView />}
      {activeTab === 'invoices' && <InvoicesCollectionsView />}
      {activeTab === 'contractors' && <ContractorTaxView />}
      {activeTab === 'audit-log' && <AuditLogView />}
    </PortalShell>
  );
};

export default function App() {
  return (
    <FinOpsProvider>
      <PortalRouter />
    </FinOpsProvider>
  );
}
