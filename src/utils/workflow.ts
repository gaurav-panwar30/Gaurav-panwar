import {
  AuditEntry,
  Complaint,
  EvidenceStatus,
  Role,
  WorkflowStatus,
} from '../types/jalmitra';

export const ALLOWED_TRANSITIONS: Record<WorkflowStatus, WorkflowStatus[]> = {
  Submitted: ['Under Verification', 'Verified', 'Rejected', 'Duplicate'],
  'Under Verification': ['Verified', 'Rejected', 'Duplicate'],
  Verified: ['Assigned', 'Rejected', 'Duplicate'],
  Assigned: ['Accepted', 'Assigned', 'Rejected', 'Duplicate'],
  Accepted: ['In Progress', 'Rejected'],
  'In Progress': ['Awaiting Community Verification'],
  'Awaiting Community Verification': ['Resolved', 'Reopened'],
  Reopened: ['Assigned', 'Under Verification', 'Verified', 'Rejected', 'Duplicate'],
  Resolved: [],
  Rejected: [],
  Duplicate: [],
};

export interface TransitionParams {
  complaint: Complaint;
  toStatus: WorkflowStatus;
  actorId: string;
  actorName: string;
  actorRole: Role;
  currentTime: number;
  actionLabel: string;
  note?: string;
  evidenceStatus?: EvidenceStatus;
  rejectionReason?: string;
  duplicateOfId?: string;
  assignedDepartmentId?: string;
  assignedWorkerName?: string;
  targetDate?: number;
  adminInstructions?: string;
  partsReplaced?: string[];
  completionReport?: string;
  completionPhotoDataUrl?: string;
}

export function canTransition(from: WorkflowStatus, to: WorkflowStatus): boolean {
  return ALLOWED_TRANSITIONS[from]?.includes(to) ?? false;
}

/**
 * Single centralized state-machine transition function.
 * Enforces allowed transitions and writes an immutable audit log entry for every transition.
 */
export function transitionComplaintStatus(params: TransitionParams): {
  ok: true;
  complaint: Complaint;
} | {
  ok: false;
  error: string;
} {
  const { complaint, toStatus, actorId, actorName, actorRole, currentTime, actionLabel } = params;

  if (!canTransition(complaint.status, toStatus)) {
    return {
      ok: false,
      error: `Transition from "${complaint.status}" to "${toStatus}" is not allowed.`,
    };
  }

  if (toStatus === 'Rejected' && (!params.rejectionReason || !params.rejectionReason.trim())) {
    return {
      ok: false,
      error: 'A rejection reason is required.',
    };
  }

  if (toStatus === 'Duplicate' && !params.duplicateOfId) {
    return {
      ok: false,
      error: 'Linked original complaint ID is required for duplicate status.',
    };
  }

  if (
    toStatus === 'Awaiting Community Verification' &&
    (!params.completionReport || !params.completionReport.trim())
  ) {
    return {
      ok: false,
      error: 'A completion report is required before submitting for community verification.',
    };
  }

  const auditEntry: AuditEntry = {
    id: `AUD-${currentTime}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: currentTime,
    actorId,
    actorName,
    actorRole,
    action: actionLabel,
    fromStatus: complaint.status,
    toStatus,
    note: params.note || params.rejectionReason || params.completionReport,
  };

  const next: Complaint = {
    ...complaint,
    status: toStatus,
    updatedAt: currentTime,
    evidenceStatus:
      params.evidenceStatus ??
      (toStatus === 'Verified'
        ? 'Verified'
        : toStatus === 'Rejected'
          ? 'Rejected - Invalid Evidence'
          : toStatus === 'Duplicate'
            ? 'Duplicate'
            : toStatus === 'Under Verification'
              ? 'Under Verification'
              : complaint.evidenceStatus),
    auditLog: [...complaint.auditLog, auditEntry],
  };

  if (params.rejectionReason) {
    next.rejectionReason = params.rejectionReason.trim();
  }
  if (params.duplicateOfId) {
    next.duplicateOfId = params.duplicateOfId;
  }
  if (toStatus === 'Assigned') {
    next.assignedDepartmentId = params.assignedDepartmentId ?? complaint.assignedDepartmentId;
    next.targetDate = params.targetDate ?? complaint.targetDate;
    next.adminInstructions = params.adminInstructions ?? complaint.adminInstructions;
    if (params.assignedWorkerName) {
      next.assignedWorkerName = params.assignedWorkerName;
    }
  }
  if (toStatus === 'Accepted') {
    next.acceptedAt = currentTime;
    if (params.assignedWorkerName) {
      next.assignedWorkerName = params.assignedWorkerName;
    }
  }
  if (toStatus === 'In Progress') {
    next.startedAt = currentTime;
    if (params.assignedWorkerName) {
      next.assignedWorkerName = params.assignedWorkerName;
    }
  }
  if (toStatus === 'Awaiting Community Verification') {
    next.completedAt = currentTime;
    next.partsReplaced = params.partsReplaced ?? [];
    next.completionReport = params.completionReport?.trim();
    next.completionPhotoDataUrl = params.completionPhotoDataUrl;

    const attemptNumber = (complaint.repairHistory?.length ?? 0) + 1;
    next.repairHistory = [
      ...(complaint.repairHistory ?? []),
      {
        attemptNumber,
        departmentId: next.assignedDepartmentId || 'dept-phed',
        workerName: next.assignedWorkerName || 'Field Technician',
        startedAt: next.startedAt || currentTime,
        completedAt: currentTime,
        partsReplaced: next.partsReplaced,
        completionReport: next.completionReport || '',
        completionPhotoDataUrl: next.completionPhotoDataUrl,
      },
    ];
  }
  if (toStatus === 'Resolved') {
    next.resolvedAt = currentTime;
    if (next.repairHistory.length > 0) {
      const updatedHistory = [...next.repairHistory];
      const lastIdx = updatedHistory.length - 1;
      updatedHistory[lastIdx] = {
        ...updatedHistory[lastIdx],
        communityOutcome: 'Verified Working',
        communityOutcomeAt: currentTime,
        communityOutcomeBy: actorName,
      };
      next.repairHistory = updatedHistory;
    }
  }
  if (toStatus === 'Reopened') {
    if (next.repairHistory.length > 0) {
      const updatedHistory = [...next.repairHistory];
      const lastIdx = updatedHistory.length - 1;
      updatedHistory[lastIdx] = {
        ...updatedHistory[lastIdx],
        communityOutcome: 'Still Not Working',
        communityOutcomeAt: currentTime,
        communityOutcomeBy: actorName,
      };
      next.repairHistory = updatedHistory;
    }
    // Keep previous repair record in repairHistory, reset active repair fields for next round
    next.assignedWorkerName = undefined;
    next.acceptedAt = undefined;
    next.startedAt = undefined;
    next.completedAt = undefined;
  }

  return { ok: true, complaint: next };
}
