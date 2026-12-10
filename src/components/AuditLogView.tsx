import React, { useState } from 'react';
import { useFinOps } from '../context/FinOpsContext';
import type { AuditLogEntry, AuditLogKind } from '../types/finops';

type LogFilter = 'all' | AuditLogKind;

export const AuditLogView: React.FC = () => {
  const { auditLogs } = useFinOps();
  const [filter, setFilter] = useState<LogFilter>('all');
  const [selectedLog, setSelectedLog] = useState<AuditLogEntry | null>(null);

  const filteredLogs = auditLogs.filter(
    (entry) => filter === 'all' || entry.kind === filter
  );

  const filterButtons: Array<{
    key: LogFilter;
    label: string;
    pillClass: string;
  }> = [
    {
      key: 'all',
      label: `All Events (${auditLogs.length})`,
      pillClass: 'bg-light-primary text-light-on-primary',
    },
    {
      key: 'invoice',
      label: 'Invoice Sync',
      pillClass: 'bg-info-container text-on-info-container',
    },
    {
      key: 'claude',
      label: 'Claude Pro GL',
      pillClass: 'bg-light-secondary-container text-light-on-secondary-container',
    },
    {
      key: 'payout',
      label: 'Payout Hold',
      pillClass: 'bg-warning-container text-on-warning-container',
    },
    {
      key: 'settled',
      label: 'Settled',
      pillClass: 'bg-success-container text-on-success-container',
    },
  ];

  const getStatusClass = (tone: AuditLogEntry['statusTone']) => {
    switch (tone) {
      case 'success':
        return 'bg-success-container text-on-success-container';
      case 'info':
        return 'bg-info-container text-on-info-container';
      case 'warning':
        return 'bg-warning-container text-on-warning-container';
      case 'error':
        return 'bg-light-error-container text-light-on-error-container';
    }
  };

  return (
    <main className="flex-1 p-6 sm:p-8 flex flex-col gap-6">
      {/* Integration Health Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <article className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-5 flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <span className="font-label text-label-md text-light-on-surface">
              Fina Money API
            </span>
            <span className="px-2 py-0.5 rounded-full bg-success-container text-on-success-container font-label text-label-sm">
              Healthy
            </span>
          </div>
          <span className="font-body text-body-sm text-light-on-surface-variant">
            Last invoice push: 2 mins ago · 99.98% uptime
          </span>
        </article>

        <article className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-5 flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <span className="font-label text-label-md text-light-on-surface">
              Claude Pro Bookkeeping
            </span>
            <span className="px-2 py-0.5 rounded-full bg-info-container text-on-info-container font-label text-label-sm">
              Active
            </span>
          </div>
          <span className="font-body text-body-sm text-light-on-surface-variant">
            GL auto-categorization (4100-SVC / 5200-CON)
          </span>
        </article>

        <article className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-5 flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <span className="font-label text-label-md text-light-on-surface">
              Webhook Listener
            </span>
            <span className="px-2 py-0.5 rounded-full bg-success-container text-on-success-container font-label text-label-sm">
              Listening
            </span>
          </div>
          <span className="font-body text-body-sm text-light-on-surface-variant">
            Auto-cancels reminders on payment.settled
          </span>
        </article>
      </div>

      {/* Event Filter Pills */}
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

      {/* Audit Log Table */}
      <div className="overflow-x-auto rounded-md border border-light-outline-variant bg-light-surface-container-lowest">
        <table className="w-full border-collapse text-left">
          <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
            <tr>
              <th scope="col" className="px-4 py-3 text-light-on-surface-variant">
                <span className="font-label text-label-md">Timestamp</span>
              </th>
              <th scope="col" className="px-4 py-3 text-light-on-surface-variant">
                <span className="font-label text-label-md">
                  Idempotency / Event ID
                </span>
              </th>
              <th scope="col" className="px-4 py-3 text-light-on-surface-variant">
                <span className="font-label text-label-md">Entity</span>
              </th>
              <th scope="col" className="px-4 py-3 text-light-on-surface-variant">
                <span className="font-label text-label-md">Pipeline Step</span>
              </th>
              <th scope="col" className="px-4 py-3 text-light-on-surface-variant">
                <span className="font-label text-label-md">GL / Ledger</span>
              </th>
              <th scope="col" className="px-4 py-3 text-light-on-surface-variant">
                <span className="font-label text-label-md">Status</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-light-outline-variant/70">
            {filteredLogs.map((entry) => {
              const isSelected = selectedLog?.id === entry.id;
              return (
                <tr
                  key={entry.id}
                  onClick={() =>
                    setSelectedLog(isSelected ? null : entry)
                  }
                  className={`cursor-pointer transition-colors duration-state-change ${
                    isSelected
                      ? 'bg-light-secondary-container/25'
                      : 'hover:bg-light-surface-container-low/70'
                  }`}
                >
                  <td className="px-4 py-3.5 font-mono text-mono-sm text-light-on-surface-variant tabular-nums whitespace-nowrap">
                    {entry.timestamp}
                  </td>
                  <td className="px-4 py-3.5 font-mono text-mono-sm text-light-on-surface whitespace-nowrap">
                    {entry.eventId}
                  </td>
                  <td className="px-4 py-3.5 font-mono text-mono-md text-light-primary font-semibold whitespace-nowrap">
                    {entry.entity}
                  </td>
                  <td className="px-4 py-3.5 font-body text-body-md text-light-on-surface">
                    <div>{entry.pipelineStep}</div>
                    {isSelected && entry.payloadSummary && (
                      <div className="mt-1 font-mono text-mono-sm text-light-on-surface-variant">
                        {entry.payloadSummary}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3.5 font-mono text-mono-sm text-light-on-surface-variant whitespace-nowrap">
                    {entry.glLedger}
                  </td>
                  <td className="px-4 py-3.5 whitespace-nowrap">
                    <span
                      className={`px-2.5 py-0.5 rounded-full font-label text-label-sm ${getStatusClass(
                        entry.statusTone
                      )}`}
                    >
                      {entry.statusLabel}
                    </span>
                  </td>
                </tr>
              );
            })}
            {filteredLogs.length === 0 && (
              <tr>
                <td
                  colSpan={6}
                  className="px-4 py-10 text-center font-body text-body-sm text-light-on-surface-variant"
                >
                  No audit events match this filter.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </main>
  );
};
