import React from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Droplets,
  Info,
  Wrench,
  XCircle,
} from 'lucide-react';
import {
  Language,
  PriorityLevel,
  WaterPointStatus,
  WaterQualityStatus,
  WorkflowStatus,
} from '../types/jalmitra';
import {
  PRIORITY_LABELS,
  QUALITY_STATUS_LABELS,
  WATER_POINT_STATUS_LABELS,
  WORKFLOW_STATUS_LABELS,
} from '../i18n/translations';

export const PriorityBadge: React.FC<{ level: PriorityLevel; lang: Language }> = ({
  level,
  lang,
}) => {
  const styles: Record<PriorityLevel, string> = {
    CRITICAL: 'bg-red-50 text-red-800 border-red-200',
    HIGH: 'bg-orange-50 text-orange-800 border-orange-200',
    MEDIUM: 'bg-amber-50 text-amber-800 border-amber-200',
    LOW: 'bg-slate-100 text-slate-700 border-slate-200',
  };
  const Icon =
    level === 'CRITICAL'
      ? AlertOctagon
      : level === 'HIGH'
        ? AlertTriangle
        : level === 'MEDIUM'
          ? Clock
          : Info;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-xs font-semibold whitespace-nowrap ${styles[level]}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" />
      <span>{PRIORITY_LABELS[level][lang]}</span>
    </span>
  );
};

export const WaterPointStatusTag: React.FC<{
  status: WaterPointStatus;
  lang: Language;
}> = ({ status, lang }) => {
  const styles: Record<WaterPointStatus, string> = {
    working: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    not_working: 'bg-red-50 text-red-800 border-red-200',
    under_maintenance: 'bg-amber-50 text-amber-800 border-amber-200',
    quality_concern: 'bg-orange-50 text-orange-800 border-orange-200',
  };
  const Icon =
    status === 'working'
      ? CheckCircle2
      : status === 'not_working'
        ? XCircle
        : status === 'under_maintenance'
          ? Wrench
          : Droplets;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-xs font-medium whitespace-nowrap ${styles[status]}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" />
      <span>{WATER_POINT_STATUS_LABELS[status][lang]}</span>
    </span>
  );
};

export const WorkflowStatusTag: React.FC<{
  status: WorkflowStatus;
  lang: Language;
}> = ({ status, lang }) => {
  const styles: Record<WorkflowStatus, string> = {
    Submitted: 'bg-slate-100 text-slate-700 border-slate-200',
    'Under Verification': 'bg-amber-50 text-amber-800 border-amber-200',
    Verified: 'bg-sky-50 text-sky-800 border-sky-200',
    Assigned: 'bg-teal-50 text-teal-800 border-teal-200',
    Accepted: 'bg-indigo-50 text-indigo-800 border-indigo-200',
    'In Progress': 'bg-amber-50 text-amber-900 border-amber-300',
    'Awaiting Community Verification': 'bg-blue-50 text-blue-800 border-blue-200',
    Resolved: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    Rejected: 'bg-rose-50 text-rose-800 border-rose-200',
    Duplicate: 'bg-slate-100 text-slate-600 border-slate-200',
    Reopened: 'bg-red-50 text-red-800 border-red-300',
  };

  return (
    <span
      className={`inline-flex items-center rounded border px-2 py-0.5 text-xs font-medium whitespace-nowrap ${styles[status]}`}
    >
      {WORKFLOW_STATUS_LABELS[status][lang]}
    </span>
  );
};

export const QualityStatusTag: React.FC<{
  status: WaterQualityStatus;
  lang: Language;
}> = ({ status, lang }) => {
  const styles: Record<WaterQualityStatus, string> = {
    'Not Tested': 'bg-slate-100 text-slate-700 border-slate-200',
    'Test Due': 'bg-amber-50 text-amber-800 border-amber-200',
    'Community Quality Concern': 'bg-orange-50 text-orange-800 border-orange-200',
    'Verified Test Result': 'bg-emerald-50 text-emerald-800 border-emerald-200',
    'Requires Further Testing': 'bg-red-50 text-red-800 border-red-200',
  };

  return (
    <span
      className={`inline-flex items-center rounded border px-2 py-0.5 text-xs font-medium whitespace-nowrap ${styles[status]}`}
    >
      {QUALITY_STATUS_LABELS[status][lang]}
    </span>
  );
};

export function formatShortDate(ts: number, lang: Language): string {
  return new Date(ts).toLocaleDateString(lang === 'hi' ? 'hi-IN' : 'en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateTime(ts: number, lang: Language): string {
  return new Date(ts).toLocaleString(lang === 'hi' ? 'hi-IN' : 'en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

const STAGE_STEPS: Array<{
  key: 'submitted' | 'verified' | 'assigned' | 'progress' | 'resolved';
  en: string;
  hi: string;
}> = [
  { key: 'submitted', en: 'Submitted', hi: 'दर्ज' },
  { key: 'verified', en: 'Verified', hi: 'सत्यापित' },
  { key: 'assigned', en: 'Assigned', hi: 'सौंपा गया' },
  { key: 'progress', en: 'In Progress', hi: 'मरम्मत जारी' },
  { key: 'resolved', en: 'Resolved', hi: 'हल हो गया' },
];

function getStageIndex(status: WorkflowStatus): number {
  switch (status) {
    case 'Submitted':
    case 'Under Verification':
      return 0;
    case 'Verified':
      return 1;
    case 'Assigned':
    case 'Accepted':
      return 2;
    case 'In Progress':
    case 'Awaiting Community Verification':
    case 'Reopened':
      return 3;
    case 'Resolved':
      return 4;
    default:
      return 0;
  }
}

export const ComplaintStatusStepper: React.FC<{
  status: WorkflowStatus;
  overdue?: boolean;
  daysOverdue?: number;
  lang: Language;
}> = ({ status, overdue = false, daysOverdue = 0, lang }) => {
  if (status === 'Rejected' || status === 'Duplicate') {
    return (
      <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600 flex items-center justify-between">
        <span>
          {status === 'Duplicate'
            ? lang === 'hi'
              ? 'स्थिति: डुप्लिकेट के रूप में मूल शिकायत से जोड़ा गया'
              : 'Status: Linked to original complaint as supporting report'
            : lang === 'hi'
              ? 'स्थिति: सत्यापन के बाद अस्वीकृत'
              : 'Status: Closed as Rejected after review'}
        </span>
      </div>
    );
  }

  const currentIdx = getStageIndex(status);

  return (
    <div className="rounded-lg border border-slate-200/80 bg-slate-50/70 px-3 py-2.5 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1 sm:gap-2 overflow-x-auto w-full">
          {STAGE_STEPS.map((st, idx) => {
            const done = status === 'Resolved' ? true : idx < currentIdx;
            const current = status !== 'Resolved' && idx === currentIdx;
            const isReopenStep = status === 'Reopened' && current;
            const isWaitVerify =
              status === 'Awaiting Community Verification' && current;

            return (
              <React.Fragment key={st.key}>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span
                    className={`flex h-5 w-5 items-center justify-center rounded-md text-[10px] font-bold ${
                      done
                        ? 'bg-emerald-600 text-white'
                        : isReopenStep
                          ? 'bg-red-600 text-white'
                          : isWaitVerify
                            ? 'bg-blue-600 text-white'
                            : current
                              ? 'bg-teal-700 text-white'
                              : 'bg-slate-200 text-slate-500'
                    }`}
                  >
                    {done ? '✓' : idx + 1}
                  </span>
                  <span
                    className={`text-[11px] whitespace-nowrap ${
                      done
                        ? 'font-semibold text-emerald-800'
                        : isReopenStep
                          ? 'font-bold text-red-700'
                          : isWaitVerify
                            ? 'font-bold text-blue-800'
                            : current
                              ? 'font-bold text-teal-900'
                              : 'text-slate-500'
                    }`}
                  >
                    {isReopenStep
                      ? lang === 'hi'
                        ? 'पुनः खोला गया'
                        : 'Reopened'
                      : isWaitVerify
                        ? lang === 'hi'
                          ? 'सत्यापन प्रतीक्षा'
                          : 'Verify Repair'
                        : lang === 'hi'
                          ? st.hi
                          : st.en}
                  </span>
                </div>
                {idx < STAGE_STEPS.length - 1 && (
                  <div
                    className={`h-0.5 flex-1 min-w-[10px] ${
                      done ? 'bg-emerald-500' : 'bg-slate-200'
                    }`}
                  />
                )}
              </React.Fragment>
            );
          })}
        </div>
      </div>

      {overdue && (
        <div className="flex items-center gap-1.5 text-[11px] font-bold text-red-700 bg-red-50 border border-red-200 rounded px-2.5 py-1">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          <span>
            {lang === 'hi'
              ? `चेतावनी: मरम्मत की समय सीमा ${Math.max(1, daysOverdue)} दिन पहले समाप्त हो चुकी है!`
              : `Deadline Alert: Target repair deadline exceeded by ${Math.max(1, daysOverdue)} day(s)!`}
          </span>
        </div>
      )}
    </div>
  );
};
