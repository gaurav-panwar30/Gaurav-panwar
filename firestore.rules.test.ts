/**
 * Adversarial Firestore Security Rules Test Specification for JalMitra ("Dirty Dozen").
 * Designed for execution with @firebase/rules-unit-testing against the Firestore Emulator.
 */
export interface DirtyDozenCase {
  id: number;
  name: string;
  collection: string;
  operation: 'get' | 'list' | 'create' | 'update';
  expected: 'PERMISSION_DENIED';
  description: string;
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Unverified Email Spoof',
    collection: 'complaints',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Reject writes when email_verified is false even if email matches bootstrapped admin.',
  },
  {
    id: 2,
    name: 'Owner UID Spoofing',
    collection: 'complaints',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Reject complaint creation when ownerUid !== request.auth.uid.',
  },
  {
    id: 3,
    name: 'Shadow Field Injection on Create',
    collection: 'complaints',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Reject complaint creation containing undeclared ghost fields via hasOnly().',
  },
  {
    id: 4,
    name: 'Shadow Field Injection on Update',
    collection: 'complaints',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    description: 'Reject updates that mutate immutable ownerUid or unallowed fields.',
  },
  {
    id: 5,
    name: 'Document ID Poisoning',
    collection: 'complaints',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Reject document IDs exceeding 128 characters or containing invalid symbols.',
  },
  {
    id: 6,
    name: 'Value Type/Size Poisoning',
    collection: 'complaints',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    description: 'Reject updates setting description > 2000 chars or wrong field types.',
  },
  {
    id: 7,
    name: 'Orphaned Complaint Creation',
    collection: 'complaints',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Reject complaint referencing non-existent waterPointId.',
  },
  {
    id: 8,
    name: 'Non-Atomic Supporting Report',
    collection: 'supportingReports',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Reject SupportingReport unless parent complaint independentReportCount increments atomically.',
  },
  {
    id: 9,
    name: 'Client Timestamp Forgery',
    collection: 'waterPoints',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Reject documents where createdAt != request.time or updatedAt != request.time.',
  },
  {
    id: 10,
    name: 'PII Blanket Read Attempt',
    collection: 'users',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    description: 'Reject non-owner non-admin get() on /users/{otherUserId}.',
  },
  {
    id: 11,
    name: 'Terminal Status Tampering',
    collection: 'complaints',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    description: 'Reject non-admin modification of Rejected or Duplicate complaints.',
  },
  {
    id: 12,
    name: 'Unscoped Collection List',
    collection: 'complaints',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
    description: 'Reject queries that do not constrain villageId == "rampur".',
  },
];
