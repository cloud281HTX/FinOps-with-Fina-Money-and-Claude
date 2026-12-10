/**
 * Phase 0 Adversarial Security Rule Verification Suite ("Dirty Dozen")
 * Targets @firebase/rules-unit-testing when run against a Firestore emulator.
 */

export interface DirtyDozenCase {
  id: string;
  name: string;
  path: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
  auth: { uid: string; email?: string; email_verified?: boolean } | null;
  payload?: Record<string, unknown>;
}

export const DIRTY_DOZEN_TESTS: DirtyDozenCase[] = [
  {
    id: 'DD-01',
    name: 'Cross-Tenant PII Read',
    path: '/users/user-a/private/profile',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'user-b', email: 'b@example.com', email_verified: true },
  },
  {
    id: 'DD-02',
    name: 'Identity Spoofing on Create',
    path: '/users/user-a/contractors/c1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'user-a', email: 'a@example.com', email_verified: true },
    payload: {
      ownerId: 'user-b',
      id: 'c1',
      name: 'Spoofed',
      email: 'spoof@example.com',
      classification: 'US 1099',
      taxStatus: 'W-9 Missing',
      lastVerified: '—',
      pendingPayout: 100,
      tinLast4: 'Pending',
    },
  },
  {
    id: 'DD-03',
    name: 'Unverified Email Token Write',
    path: '/users/user-a/contractors/c1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'user-a', email: 'a@example.com', email_verified: false },
    payload: { ownerId: 'user-a', id: 'c1' },
  },
  {
    id: 'DD-04',
    name: 'Shadow Field Injection',
    path: '/users/user-a/contractors/c1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'user-a', email: 'a@example.com', email_verified: true },
    payload: { ownerId: 'user-a', id: 'c1', isAdminOverride: true },
  },
  {
    id: 'DD-05',
    name: 'ID Poisoning (>128 chars)',
    path: `/users/user-a/contractors/${'x'.repeat(140)}`,
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'user-a', email: 'a@example.com', email_verified: true },
    payload: { ownerId: 'user-a', id: 'x'.repeat(140) },
  },
  {
    id: 'DD-06',
    name: 'Unbounded Lines Array (>20)',
    path: '/users/user-a/requests/PRJ-999',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'user-a', email: 'a@example.com', email_verified: true },
    payload: {
      ownerId: 'user-a',
      id: 'PRJ-999',
      contractorId: 'marcus',
      lines: Array.from({ length: 25 }, (_, i) => ({
        id: `l-${i}`,
        description: 'Spam line',
        clientAmount: 1,
        costAmount: 1,
      })),
    },
  },
  {
    id: 'DD-07',
    name: 'Orphaned Approval Request (Missing Contractor)',
    path: '/users/user-a/requests/PRJ-998',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'user-a', email: 'a@example.com', email_verified: true },
    payload: {
      ownerId: 'user-a',
      id: 'PRJ-998',
      contractorId: 'nonexistent-contractor',
    },
  },
  {
    id: 'DD-08',
    name: 'Client Timestamp Forgery',
    path: '/users/user-a/auditLogs/log-forged',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'user-a', email: 'a@example.com', email_verified: true },
    payload: {
      ownerId: 'user-a',
      id: 'log-forged',
      createdAt: '2020-01-01T00:00:00Z',
    },
  },
  {
    id: 'DD-09',
    name: 'Immutable Owner Mutation on Update',
    path: '/users/user-a/invoices/INV-2026-0194',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'user-a', email: 'a@example.com', email_verified: true },
    payload: { ownerId: 'user-b', status: 'verified' },
  },
  {
    id: 'DD-10',
    name: 'Terminal Paid Invoice Reversal',
    path: '/users/user-a/invoices/INV-2026-0179',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'user-a', email: 'a@example.com', email_verified: true },
    payload: { status: 'awaiting' },
  },
  {
    id: 'DD-11',
    name: 'Action-Scope Escalation on Contractor Tax Update',
    path: '/users/user-a/contractors/marcus',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'user-a', email: 'a@example.com', email_verified: true },
    payload: { taxStatus: 'W-9 Verified', pendingPayout: 9999999 },
  },
  {
    id: 'DD-12',
    name: 'Cross-User List Scraping on Invoices',
    path: '/users/user-a/invoices',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'user-b', email: 'b@example.com', email_verified: true },
  },
];
