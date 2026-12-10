# FinOps Portal Firestore Security Specification

## 1. Data Invariants
1. **Strict Tenant & Owner Isolation**: Every FinOps workspace document (`contractors`, `requests`, `invoices`, `auditLogs`, `workDrafts`, `chatSessions`, `messages`, `workspaceMeta`, `private/profile`) lives under `/users/{userId}/...` and carries `ownerId == request.auth.uid`.
2. **Email Verification Mandate**: All mutations and user-scoped reads require `request.auth != null && request.auth.token.email_verified == true`.
3. **PII Isolation**: User email lives exclusively in `/users/{userId}/private/profile`, never in `/users/{userId}`.
4. **Relational & Referential Integrity**:
   - Creating an `ApprovalRequest` requires the referenced `contractorId` to exist under `/users/{userId}/contractors/{contractorId}` (`existsAfter`).
   - Creating or reading a `ChatMessage` under `/users/{userId}/chatSessions/{sessionId}/messages/{messageId}` requires the parent `ChatSession` to exist and be owned by `request.auth.uid` (`get(...)`).
5. **Temporal & Identity Immutability**: `createdAt` must equal `request.time` on `create` and remain immutable on `update`; `updatedAt` must equal `request.time` on `create` and `update`; `ownerId` is immutable after creation.
6. **Terminal State Locking**:
   - `ApprovalRequest` documents cannot be modified once `status` becomes `approved` or `rejected`.
   - `InvoiceRecord` documents cannot be modified once `status` becomes `paid`.
   - `AuditLogEntry` documents are immutable once created (no `update` or `delete`).
7. **Schema & Payload Bounds**: Every string has explicit `.size()` bounds, arrays (`lines`) are capped at `<= 20` items with element type guards, base64 image payloads are forbidden from Firestore, and `hasOnly` / `affectedKeys().hasOnly` blocks shadow fields.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Cross-Tenant Read**: User B (`uid: "user-b"`) reads `/users/user-a/private/profile`.
2. **Identity Spoofing on Create**: User A sets `ownerId: "user-b"` on `/users/user-a/contractors/c1`.
3. **Unverified Email Bypass**: Request has `email_verified: false` while attempting to write `/users/user-a/contractors/c1`.
4. **Shadow / Ghost Field Injection**: User A creates contractor with unexpected field `isVerifiedAdmin: true`.
5. **ID Poisoning**: Document ID contains spaces/slashes or exceeds 128 chars (e.g., `bad/id?x=1` or 200-char string).
6. **Unbounded Array / Denial-of-Wallet**: `ApprovalRequest.lines` contains 25 items (`> 20`) or non-map element `[123]`.
7. **Orphaned Approval Request**: `ApprovalRequest` references non-existent `contractorId: "ghost_contractor"`.
8. **Client Timestamp Forgery**: `create` sends `createdAt: Timestamp(2020-01-01)` instead of `request.time`.
9. **Immutable Field Mutation**: `update` attempts to mutate `ownerId` or `createdAt` on an invoice.
10. **Terminal State Bypass**: `update` modifies a settled `paid` invoice back to `awaiting`, or modifies an `approved` request.
11. **Action-Update Escalation**: `update` on `Contractor` tries to overwrite `pendingPayout` or `classification` during a tax-form upload.
12. **Blanket List Query Scraping**: Unscoped or cross-owner `list` query on `/users/{userId}/invoices` without `ownerId == request.auth.uid`.
