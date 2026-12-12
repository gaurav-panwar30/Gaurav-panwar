import {
  Complaint,
  PriorityAssessment,
  PriorityLevel,
  WaterPoint,
  WaterQualityRecord,
  WaterQualityStatus,
} from '../types/jalmitra';

const DAY_MS = 24 * 60 * 60 * 1000;

export function getWaterPointQualityPendingInfo(
  wpId: string,
  allQualityRecords: WaterQualityRecord[],
  currentTime: number
): {
  pending: boolean;
  reason: string;
  reasonHi: string;
  latestStatus: WaterQualityStatus | 'Not Tested';
  latestDate?: number;
} {
  const records = allQualityRecords
    .filter((q) => q.waterPointId === wpId)
    .sort((a, b) => b.date - a.date);

  const latest = records[0];
  const latestVerified = records.find(
    (q) =>
      q.status === 'Verified Test Result' ||
      q.status === 'Requires Further Testing'
  );

  if (!latest) {
    return {
      pending: true,
      reason: 'No water quality test recorded yet',
      reasonHi: 'अभी तक कोई जल गुणवत्ता परीक्षण दर्ज नहीं हुआ',
      latestStatus: 'Not Tested',
    };
  }

  if (latest.status === 'Requires Further Testing' || latest.seriousFail) {
    return {
      pending: true,
      reason: 'Re-test required after failed lab/field parameter',
      reasonHi: 'पिछला परीक्षण विफल — पुनः परीक्षण आवश्यक',
      latestStatus: latest.status,
      latestDate: latest.date,
    };
  }

  if (latest.status === 'Community Quality Concern') {
    return {
      pending: true,
      reason: 'Community concern logged — awaiting PHED test',
      reasonHi: 'ग्रामीण गुणवत्ता चिंता — PHED परीक्षण शेष',
      latestStatus: latest.status,
      latestDate: latest.date,
    };
  }

  if (latest.status === 'Test Due') {
    return {
      pending: true,
      reason: 'Scheduled 180-day quality test is due',
      reasonHi: 'नियमित 180-दिवसीय परीक्षण लंबित है',
      latestStatus: latest.status,
      latestDate: latest.date,
    };
  }

  if (!latestVerified || currentTime - latestVerified.date > 180 * DAY_MS) {
    return {
      pending: true,
      reason: 'Over 180 days since last verified test',
      reasonHi: 'अंतिम सत्यापित परीक्षण को 180 दिन से अधिक हो गए',
      latestStatus: 'Test Due',
      latestDate: latest.date,
    };
  }

  return {
    pending: false,
    reason: 'Verified within 180-day cycle',
    reasonHi: '180 दिनों के भीतर सत्यापित',
    latestStatus: latestVerified.status,
    latestDate: latestVerified.date,
  };
}

export const PRIORITY_RANK: Record<PriorityLevel, number> = {
  CRITICAL: 4,
  HIGH: 3,
  MEDIUM: 2,
  LOW: 1,
};

export function isComplaintActive(c: Complaint): boolean {
  return c.status !== 'Resolved' && c.status !== 'Rejected' && c.status !== 'Duplicate';
}

export function isComplaintOverdue(c: Complaint, currentTime: number): boolean {
  if (!isComplaintActive(c)) return false;
  if (!c.targetDate) return false;
  return currentTime > c.targetDate;
}

/**
 * Deterministic rule-based Priority Engine (NOT AI).
 * Ordered rules per water point — first match wins.
 * Unknown values are explicitly flagged as "Unknown - needs verification" and never treated as confirmed.
 */
export function assessWaterPointPriority(
  wp: WaterPoint,
  allComplaints: Complaint[],
  allQualityRecords: WaterQualityRecord[],
  currentTime: number
): PriorityAssessment {
  const wpComplaints = allComplaints.filter((c) => c.waterPointId === wp.id);
  const activeComplaints = wpComplaints.filter(isComplaintActive);

  // Sum independent report counts across active complaints (excluding duplicates)
  const activeReportCount = activeComplaints.reduce(
    (sum, c) => sum + (c.independentReportCount || 1),
    0
  );

  // Breakdowns in the last 90 days (non-rejected, non-duplicate complaints + past reopened repair attempts)
  const recentComplaints = wpComplaints.filter(
    (c) =>
      c.status !== 'Rejected' &&
      c.status !== 'Duplicate' &&
      currentTime - c.createdAt <= 90 * DAY_MS
  );
  const failedRepairAttempts90d = wpComplaints.reduce((sum, c) => {
    const failed = c.repairHistory.filter(
      (r) =>
        r.communityOutcome === 'Still Not Working' &&
        currentTime - r.completedAt <= 90 * DAY_MS
    ).length;
    return sum + failed;
  }, 0);
  const breakdowns90d = recentComplaints.length + failedRepairAttempts90d;

  // Latest verified quality record
  const verifiedQuality = allQualityRecords
    .filter(
      (q) =>
        q.waterPointId === wp.id &&
        (q.status === 'Verified Test Result' || q.status === 'Requires Further Testing')
    )
    .sort((a, b) => b.date - a.date);
  const latestQuality = verifiedQuality[0];

  const hasOverdue = activeComplaints.some((c) => isComplaintOverdue(c, currentTime));
  const hasPartialOrLeak =
    wp.status === 'under_maintenance' ||
    wp.status === 'quality_concern' ||
    activeComplaints.some((c) =>
      ['Leakage', 'Low Supply', 'Mechanical Failure', 'Broken Tap', 'Water Quality Concern'].includes(
        c.category
      )
    );

  // Missing information (never treated as confirmed)
  const missingInfo: string[] = [];
  if (wp.alternativeSource === 'unknown') {
    missingInfo.push('Alternative water source: Unknown - needs verification');
  }
  if (wp.peopleServed === null || wp.peopleServed === undefined) {
    missingInfo.push('People served: Unknown - needs verification');
  }
  if (!latestQuality || currentTime - latestQuality.date > 180 * DAY_MS) {
    missingInfo.push('Water quality test: Test due or not recorded in last 180 days');
  }

  let computedLevel: PriorityLevel = 'LOW';
  const reasons: string[] = [];
  let recommendedAction = 'Continue routine preventive monitoring and periodic inspection.';

  // Rule 1: CRITICAL (first match wins)
  const critNoAlt = wp.status === 'not_working' && wp.alternativeSource === 'none';
  const critQuality = Boolean(latestQuality?.seriousFail);
  const critReportsNoAlt =
    wp.status === 'not_working' &&
    activeReportCount >= 3 &&
    wp.alternativeSource !== 'available';

  if (critNoAlt || critQuality || critReportsNoAlt) {
    computedLevel = 'CRITICAL';
    if (critNoAlt) {
      reasons.push('Water point is not working and alternative source is verified as none.');
    }
    if (critQuality) {
      reasons.push('Latest verified water quality test is a serious fail (sample threshold exceeded).');
    }
    if (critReportsNoAlt) {
      reasons.push(
        `Water point is not working with ${activeReportCount} independent reports and alternative source is not confirmed available.`
      );
    }
    recommendedAction =
      'Dispatch emergency repair team immediately, arrange temporary water supply if needed, and verify field details.';
  } else {
    // Rule 2: HIGH
    const highNotWorking = wp.status === 'not_working';
    const highRepeat = breakdowns90d >= 3;
    const highReports = activeReportCount >= 2;
    const highOverdue = hasOverdue;

    if (highNotWorking || highRepeat || highReports || highOverdue) {
      computedLevel = 'HIGH';
      if (highNotWorking) reasons.push('Water point is currently not working.');
      if (highRepeat) reasons.push(`Repeat failures: ${breakdowns90d} breakdowns/reopenings in last 90 days.`);
      if (highReports) reasons.push(`Multiple independent reports (${activeReportCount}) awaiting resolution.`);
      if (highOverdue) reasons.push('At least one active repair is past its target completion date.');
      recommendedAction =
        'Prioritize repair assignment within 24–48 hours and inspect root cause for repeat failures.';
    } else if (hasPartialOrLeak) {
      // Rule 3: MEDIUM
      computedLevel = 'MEDIUM';
      if (wp.status === 'under_maintenance') {
        reasons.push('Water point is currently under maintenance.');
      }
      if (wp.status === 'quality_concern') {
        reasons.push('Community water quality concern logged — testing needed.');
      }
      if (
        activeComplaints.some((c) =>
          ['Leakage', 'Low Supply', 'Mechanical Failure', 'Broken Tap'].includes(c.category)
        )
      ) {
        reasons.push('Partial function, leakage, broken tap, or low supply reported.');
      }
      recommendedAction =
        'Schedule routine maintenance crew and verify water quality if concern was raised.';
    } else {
      // Rule 4: LOW
      computedLevel = 'LOW';
      reasons.push(
        activeComplaints.length > 0
          ? 'Minor open issue with operational water flow.'
          : 'Operational with no urgent active disruption.'
      );
      recommendedAction = 'Monitor during regular village water audit.';
    }
  }

  // Check if any active complaint carries an admin priority override
  const activeOverride = activeComplaints
    .filter((c) => Boolean(c.priorityOverride))
    .sort((a, b) => (b.priorityOverride?.overriddenAt ?? 0) - (a.priorityOverride?.overriddenAt ?? 0))[0]
    ?.priorityOverride;

  const effectiveLevel = activeOverride ? activeOverride.level : computedLevel;

  const oldestActiveCreatedAt =
    activeComplaints.length > 0
      ? Math.min(...activeComplaints.map((c) => c.createdAt))
      : null;

  return {
    waterPointId: wp.id,
    computedLevel,
    effectiveLevel,
    reasons,
    missingInfo,
    recommendedAction,
    activeReportCount,
    breakdowns90d,
    oldestActiveCreatedAt,
    hasOverdue,
    override: activeOverride,
  };
}

export function sortAssessments(a: PriorityAssessment, b: PriorityAssessment): number {
  const rankDiff = PRIORITY_RANK[b.effectiveLevel] - PRIORITY_RANK[a.effectiveLevel];
  if (rankDiff !== 0) return rankDiff;
  const countDiff = b.activeReportCount - a.activeReportCount;
  if (countDiff !== 0) return countDiff;
  const ageA = a.oldestActiveCreatedAt ?? Number.MAX_SAFE_INTEGER;
  const ageB = b.oldestActiveCreatedAt ?? Number.MAX_SAFE_INTEGER;
  return ageA - ageB; // older (smaller timestamp) comes first
}
