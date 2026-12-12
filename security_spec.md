# JalMitra Firestore Security Specification

## 1. Data Invariants
1. **Default-Deny Safety Net**: Every unmatched path under `/databases/{database}/documents` is explicitly denied.
2. **Verified Auth Mandate**: Every read (on protected village collections) and write requires `request.auth != null && request.auth.token.email_verified == true`.
3. **Path Variable Hardening**: Every single-document `get`, `create`, `update`, `delete` validates `isValidId(docId)` (`^[a-zA-Z0-9_-]+$`, 1..128 chars).
4. **PII Isolation**: `/users/{userId}` is strictly isolated to `isOwner(userId)` or `isAdmin()`. Blanket `isSignedIn()` reads on `/users` are forbidden.
5. **Relational & Atomicity Integrity**:
   - A `Complaint` or `QualityRecord` cannot be created referencing a non-existent `waterPointId` (`exists(/databases/$(database)/documents/waterPoints/$(incoming().waterPointId))`), except during an atomic batch seed via `existsAfter(...)`.
   - A `SupportingReport` cannot be created without an existing `Complaint` (`exists(...)`) AND must atomically increment `independentReportCount` on that `Complaint` (`getAfter(...)`) in the same `writeBatch`.
6. **Temporal Integrity & Immortality**:
   - `createdAt` must equal `request.time` on `create` and remain unchanged on `update`.
   - `updatedAt` must equal `request.time` on `create` and `update`.
   - `ownerUid` must equal `request.auth.uid` on `create` and remain immutable on `update`.
7. **Action-Based Updates & Terminal State Locking**:
   - Updates on `/complaints/{complaintId}` are split into explicit action branches using `affectedKeys().hasOnly(...)` and always validate `isValidComplaint(incoming())`.
   - Terminal statuses `Rejected` and `Duplicate` cannot be overwritten by non-admin clients.
8. **Secure List Queries**:
   - Every `allow list` rule evaluates `resource.data.villageId == 'rampur'` directly in the rule instead of delegating filtering to the client.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unverified Email Spoof**: Write attempt where `request.auth.token.email == 'gp301252006@gmail.com'` but `request.auth.token.email_verified == false` -> `PERMISSION_DENIED`.
2. **Identity Spoofing on Create**: Creating a complaint with `ownerUid: 'someone-else'` -> `PERMISSION_DENIED`.
3. **Ghost Shadow Field on Create**: Creating a complaint with an unallowed extra key `isSuperAdmin: true` -> `PERMISSION_DENIED`.
4. **Ghost Shadow Field on Update**: Updating a complaint status while sneaking `ownerUid: 'hijacked'` into `affectedKeys()` -> `PERMISSION_DENIED`.
5. **1MB Poisoned Document ID**: Creating `/complaints/<1500-char string>` -> `PERMISSION_DENIED` via `isValidId()`.
6. **Value Poisoning on Update**: Updating `description` to a boolean or a 10,000-char string -> `PERMISSION_DENIED` via `isValidComplaint(incoming())`.
7. **Orphaned Complaint**: Creating a complaint with `waterPointId: 'NON_EXISTENT_999'` -> `PERMISSION_DENIED` via `exists()` / `existsAfter()`.
8. **Orphaned Supporting Report (Non-Atomic)**: Creating a `SupportingReport` without incrementing the parent complaint's `independentReportCount` in the same batch -> `PERMISSION_DENIED` via `getAfter()`.
9. **Client Timestamp Forgery**: Creating a complaint with `createdAt: '2020-01-01T00:00:00Z'` instead of `request.time` -> `PERMISSION_DENIED`.
10. **PII Snooping**: User B attempting `get(/users/userA)` -> `PERMISSION_DENIED`.
11. **Terminal State Overwrite**: Non-admin attempting to update a `Rejected` complaint back to `Assigned` -> `PERMISSION_DENIED`.
12. **Unbounded List Scrape**: Querying `/complaints` without `where('villageId', '==', 'rampur')` -> `PERMISSION_DENIED`.
