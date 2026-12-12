export type Language = 'en' | 'hi';

export type Role = 'community' | 'volunteer' | 'admin' | 'authority';

export type WaterPointType = 'hand_pump' | 'borewell' | 'public_well' | 'community_tap';

export type WaterPointStatus =
  | 'working'
  | 'not_working'
  | 'under_maintenance'
  | 'quality_concern';

export type AlternativeSourceStatus = 'unknown' | 'none' | 'available';

export type ComplaintCategory =
  | 'No Water'
  | 'Pump Damaged'
  | 'Leakage'
  | 'Low Supply'
  | 'Water Quality Concern'
  | 'Broken Tap'
  | 'Mechanical Failure'
  | 'Other';

export type WorkflowStatus =
  | 'Submitted'
  | 'Under Verification'
  | 'Verified'
  | 'Assigned'
  | 'Accepted'
  | 'In Progress'
  | 'Awaiting Community Verification'
  | 'Resolved'
  | 'Rejected'
  | 'Duplicate'
  | 'Reopened';

export type EvidenceStatus =
  | 'Submitted'
  | 'Under Verification'
  | 'Verified'
  | 'Needs More Information'
  | 'Rejected - Invalid Evidence'
  | 'Duplicate';

export type PriorityLevel = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';

export type WaterQualityStatus =
  | 'Not Tested'
  | 'Test Due'
  | 'Community Quality Concern'
  | 'Verified Test Result'
  | 'Requires Further Testing';

export interface UserAccount {
  id: string;
  loginId: string;
  password: string;
  name: string;
  nameHi: string;
  role: Role;
  ward: string;
  departmentId?: string;
  canVerifyWaterQuality?: boolean;
  subtitle: string;
  subtitleHi: string;
}

export interface Department {
  id: string;
  name: string;
  nameHi: string;
  shortName: string;
  workers: string[];
}

export interface WaterPoint {
  id: string;
  name: string;
  nameHi: string;
  type: WaterPointType;
  ward: string;
  landmark: string;
  lat: number;
  lng: number;
  status: WaterPointStatus;
  alternativeSource: AlternativeSourceStatus;
  peopleServed: number | null; // null means Unknown - needs verification
  installedYear: number;
  registeredBy: string;
  createdAt: number;
}

export interface SupportingReport {
  id: string;
  complaintId: string;
  waterPointId: string;
  userId: string;
  userName: string;
  note: string;
  createdAt: number;
}

export interface RepairAttempt {
  attemptNumber: number;
  departmentId: string;
  workerName: string;
  startedAt: number;
  completedAt: number;
  partsReplaced: string[];
  completionReport: string;
  completionPhotoDataUrl?: string;
  communityOutcome?: 'Verified Working' | 'Still Not Working';
  communityOutcomeAt?: number;
  communityOutcomeBy?: string;
}

export interface AuditEntry {
  id: string;
  timestamp: number;
  actorId: string;
  actorName: string;
  actorRole: Role;
  action: string;
  fromStatus?: WorkflowStatus;
  toStatus?: WorkflowStatus;
  note?: string;
}

export interface AiPhotoCheckResult {
  looksLikeWaterPoint: 'yes' | 'no' | 'unclear';
  visibleDamage: string;
  matchesDescription: 'yes' | 'no' | 'unclear';
  note: string;
  checkedAt: number;
}

export interface AiCategorySuggestion {
  suggestedCategory: ComplaintCategory;
  suggestedSeverity: 'low' | 'medium' | 'high';
  reasoning: string;
  checkedAt: number;
}

export interface AiDuplicateHint {
  likelySameProblem: boolean;
  matchedComplaintId: string | null;
  reason: string;
  checkedAt: number;
}

export interface AiTranslationResult {
  targetLang: Language;
  translatedText: string;
  oneLineSummary: string;
  checkedAt: number;
}

export interface PriorityOverride {
  level: PriorityLevel;
  reason: string;
  overriddenBy: string;
  overriddenAt: number;
  originalComputed: PriorityLevel;
}

export interface Complaint {
  id: string;
  submissionId: string;
  waterPointId: string;
  category: ComplaintCategory;
  description: string;
  createdByUserId: string;
  createdByName: string;
  createdByRole: Role;
  filedOnBehalfOfVillager: boolean;
  villagerName?: string;
  createdAt: number;
  updatedAt: number;
  status: WorkflowStatus;
  evidenceStatus: EvidenceStatus;
  photoDataUrl?: string;
  photoHash?: string;
  gps?: {
    lat: number;
    lng: number;
    distanceMeters?: number;
  };
  suspiciousFlags: string[];
  independentReportCount: number;
  duplicateOfId?: string;
  assignedDepartmentId?: string;
  assignedWorkerName?: string;
  targetDate?: number;
  acceptedAt?: number;
  startedAt?: number;
  completedAt?: number;
  resolvedAt?: number;
  adminInstructions?: string;
  rejectionReason?: string;
  partsReplaced?: string[];
  completionReport?: string;
  completionPhotoDataUrl?: string;
  repairHistory: RepairAttempt[];
  auditLog: AuditEntry[];
  priorityOverride?: PriorityOverride;
  aiResults?: {
    photoCheck?: AiPhotoCheckResult;
    categorySuggestion?: AiCategorySuggestion;
    duplicateHint?: AiDuplicateHint;
    translation?: AiTranslationResult;
  };
}

export interface WaterQualityRecord {
  id: string;
  waterPointId: string;
  pH?: number;
  tds?: number;
  turbidity?: number;
  fluoride?: number;
  bacterialResult?: 'Pass' | 'Fail' | 'Pending';
  seriousFail?: boolean;
  date: number;
  testerName: string;
  testerRole: string;
  method: string;
  status: WaterQualityStatus;
  notes?: string;
}

export type NotificationType =
  | 'new_complaint'
  | 'duplicate'
  | 'suspicious_report'
  | 'assignment'
  | 'acceptance'
  | 'repair_start'
  | 'deadline_reminder'
  | 'overdue_escalation'
  | 'completion'
  | 'verification'
  | 'reopening'
  | 'quality_test_needed';

export interface AppNotification {
  id: string;
  targetRoles: Role[];
  targetUserId?: string;
  targetDeptId?: string;
  type: NotificationType;
  titleEn: string;
  titleHi: string;
  bodyEn: string;
  bodyHi: string;
  complaintId?: string;
  waterPointId?: string;
  createdAt: number;
  readByUserIds: string[];
}

export interface PriorityAssessment {
  waterPointId: string;
  computedLevel: PriorityLevel;
  effectiveLevel: PriorityLevel;
  reasons: string[];
  missingInfo: string[];
  recommendedAction: string;
  activeReportCount: number;
  breakdowns90d: number;
  oldestActiveCreatedAt: number | null;
  hasOverdue: boolean;
  override?: PriorityOverride;
}

export type OfflineSyncState =
  | 'Saved Offline'
  | 'Waiting to Sync'
  | 'Successfully Synced'
  | 'Sync Failed - Retry';

export interface OfflineSubmissionRecord {
  submissionId: string;
  payload: Omit<Complaint, 'id' | 'auditLog' | 'repairHistory' | 'independentReportCount'>;
  syncState: OfflineSyncState;
  savedAt: number;
  errorMsg?: string;
}

export interface JalMitraStoreState {
  version: number;
  clockOffsetMs: number;
  currentUserId: string;
  language: Language;
  simulateOffline: boolean;
  waterPoints: WaterPoint[];
  complaints: Complaint[];
  supportingReports: SupportingReport[];
  qualityRecords: WaterQualityRecord[];
  notifications: AppNotification[];
  nextComplaintSeq: number;
}
