import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Languages,
  RotateCcw,
  Search,
  ShieldAlert,
  Sparkles,
  Wrench,
} from 'lucide-react';
import { useJalMitra } from '../context/JalMitraContext';
import { DEPARTMENTS } from '../data/seedData';
import { CATEGORY_LABELS, t } from '../i18n/translations';
import { Complaint, PriorityLevel, WorkflowStatus } from '../types/jalmitra';
import {
  ComplaintStatusStepper,
  formatDateTime,
  formatShortDate,
  PriorityBadge,
  WorkflowStatusTag,
} from '../components/StatusVisuals';
import {
  isComplaintActive,
  isComplaintOverdue,
  PRIORITY_RANK,
} from '../utils/priorityEngine';
import { runAiTranslateAndSummarize } from '../services/aiClient';
import { resizeImageToDataUrl } from '../utils/evidence';

interface QueuePageProps {
  onNavigate: (hash: string) => void;
}

type ActionType =
  | 'assign'
  | 'reject'
  | 'duplicate'
  | 'more_info'
  | 'accept'
  | 'complete'
  | 'override'
  | 'reopen';

export const QueuePage: React.FC<QueuePageProps> = ({ onNavigate }) => {
  const {
    state,
    currentUser,
    currentTime,
    priorityMap,
    performTransition,
    performTransitionChain,
    requestMoreInformation,
    overridePriority,
    clearPriorityOverride,
    saveComplaintTranslation,
  } = useJalMitra();
  const lang = state.language;

  const [tab, setTab] = useState<'active' | 'suspicious' | 'all'>('active');
  const [priorityFilter, setPriorityFilter] = useState<'ALL' | PriorityLevel>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const [activeAction, setActiveAction] = useState<{
    complaintId: string;
    type: ActionType;
  } | null>(null);

  const [deptId, setDeptId] = useState(DEPARTMENTS[0].id);
  const [targetDays, setTargetDays] = useState('2');
  const [adminInstructions, setAdminInstructions] = useState('');
  const [rejectReason, setRejectReason] = useState('');
  const [dupTargetId, setDupTargetId] = useState('');
  const [moreInfoNote, setMoreInfoNote] = useState('');
  const [workerName, setWorkerName] = useState(DEPARTMENTS[0].workers[0]);
  const [partsText, setPartsText] = useState('');
  const [completionReport, setCompletionReport] = useState('');
  const [completionPhoto, setCompletionPhoto] = useState<string | undefined>();
  const [overrideLevel, setOverrideLevel] = useState<PriorityLevel>('HIGH');
  const [overrideReason, setOverrideReason] = useState('');
  const [reopenReason, setReopenReason] = useState('');

  const [aiTranslatingId, setAiTranslatingId] = useState<string | null>(null);
  const [aiErrorNotice, setAiErrorNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  const roleScopedComplaints = useMemo(() => {
    if (currentUser.role === 'community') {
      return state.complaints.filter(
        (c) =>
          c.createdByUserId === currentUser.id ||
          c.status === 'Awaiting Community Verification' ||
          state.supportingReports.some(
            (sr) => sr.complaintId === c.id && sr.userId === currentUser.id
          )
      );
    }
    if (currentUser.role === 'authority' && currentUser.departmentId) {
      return state.complaints.filter(
        (c) => c.assignedDepartmentId === currentUser.departmentId
      );
    }
    return state.complaints;
  }, [state.complaints, state.supportingReports, currentUser]);

  const tabCounts = useMemo(() => {
    const active = roleScopedComplaints.filter(isComplaintActive).length;
    const resolved = roleScopedComplaints.filter((c) => c.status === 'Resolved').length;
    const overdue = roleScopedComplaints.filter((c) =>
      isComplaintOverdue(c, currentTime)
    ).length;
    const suspicious = roleScopedComplaints.filter(
      (c) =>
        c.suspiciousFlags.length > 0 ||
        c.status === 'Under Verification' ||
        c.evidenceStatus === 'Needs More Information'
    ).length;
    return {
      active,
      resolved,
      overdue,
      suspicious,
      all: roleScopedComplaints.length,
    };
  }, [roleScopedComplaints, currentTime]);

  const overdueScopedList = useMemo(
    () => roleScopedComplaints.filter((c) => isComplaintOverdue(c, currentTime)),
    [roleScopedComplaints, currentTime]
  );

  const filteredComplaints = useMemo(() => {
    let list = [...roleScopedComplaints];

    if (tab === 'active') {
      list = list.filter(isComplaintActive);
    } else if (tab === 'suspicious') {
      list = list.filter(
        (c) =>
          c.suspiciousFlags.length > 0 ||
          c.status === 'Under Verification' ||
          c.evidenceStatus === 'Needs More Information'
      );
    }

    if (priorityFilter !== 'ALL') {
      list = list.filter(
        (c) => (priorityMap[c.waterPointId]?.effectiveLevel || 'LOW') === priorityFilter
      );
    }

    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      list = list.filter((c) => {
        const wp = state.waterPoints.find((w) => w.id === c.waterPointId);
        return (
          c.id.toLowerCase().includes(q) ||
          c.waterPointId.toLowerCase().includes(q) ||
          c.description.toLowerCase().includes(q) ||
          c.category.toLowerCase().includes(q) ||
          (wp && (wp.name.toLowerCase().includes(q) || wp.nameHi.toLowerCase().includes(q)))
        );
      });
    }

    return list.sort((a, b) => {
      const pa = priorityMap[a.waterPointId];
      const pb = priorityMap[b.waterPointId];
      const rankDiff =
        PRIORITY_RANK[pb?.effectiveLevel || 'LOW'] -
        PRIORITY_RANK[pa?.effectiveLevel || 'LOW'];
      if (rankDiff !== 0) return rankDiff;
      const repDiff = b.independentReportCount - a.independentReportCount;
      if (repDiff !== 0) return repDiff;
      return a.createdAt - b.createdAt;
    });
  }, [
    roleScopedComplaints,
    tab,
    priorityFilter,
    searchQuery,
    priorityMap,
    state.waterPoints,
  ]);

  const handleTranslate = async (c: Complaint) => {
    setAiTranslatingId(c.id);
    setAiErrorNotice(null);
    const targetLang = lang === 'hi' ? 'hi' : 'en';
    const res = await runAiTranslateAndSummarize(c.description, targetLang);
    setAiTranslatingId(null);
    if (res.ok) {
      saveComplaintTranslation(c.id, res.data);
    } else {
      setAiErrorNotice(res.notice);
    }
  };

  const openActionPanel = (complaint: Complaint, type: ActionType) => {
    setActionError(null);
    setActionSuccess(null);
    setActiveAction({ complaintId: complaint.id, type });
    if (type === 'assign') {
      setDeptId(complaint.assignedDepartmentId || DEPARTMENTS[0].id);
      setTargetDays('2');
      setAdminInstructions(complaint.adminInstructions || '');
    } else if (type === 'accept') {
      const dept =
        DEPARTMENTS.find((d) => d.id === complaint.assignedDepartmentId) || DEPARTMENTS[0];
      setWorkerName(dept.workers[0]);
    } else if (type === 'override') {
      setOverrideLevel(priorityMap[complaint.waterPointId]?.effectiveLevel || 'HIGH');
      setOverrideReason('');
    } else if (type === 'duplicate') {
      const candidates = state.complaints.filter(
        (o) => o.id !== complaint.id && o.status !== 'Duplicate' && o.status !== 'Rejected'
      );
      const sameWp = candidates.find((o) => o.waterPointId === complaint.waterPointId);
      setDupTargetId(sameWp?.id || candidates[0]?.id || '');
    } else if (type === 'reject') {
      setRejectReason('');
    } else if (type === 'more_info') {
      setMoreInfoNote('');
    } else if (type === 'reopen') {
      setReopenReason('');
    }
  };

  const handleVerifyStep = (c: Complaint) => {
    setActionError(null);
    setActionSuccess(null);
    const steps: Array<{ toStatus: WorkflowStatus; actionLabel: string }> = [];
    if (c.status === 'Submitted') {
      steps.push({ toStatus: 'Under Verification', actionLabel: 'Started verification' });
    }
    if (c.status === 'Submitted' || c.status === 'Under Verification' || c.status === 'Reopened') {
      steps.push({ toStatus: 'Verified', actionLabel: 'Verified complaint evidence' });
    }
    const res = performTransitionChain(c.id, steps);
    if (!res.ok) {
      setActionError(res.error);
      return;
    }
    setActionSuccess(`${c.id} verified and ready for department assignment.`);
  };

  const submitActionForm = (c: Complaint) => {
    if (!activeAction) return;
    setActionError(null);
    setActionSuccess(null);

    if (activeAction.type === 'assign') {
      const daysNum = Math.max(1, Number(targetDays) || 2);
      const targetTs = currentTime + daysNum * 24 * 60 * 60 * 1000;
      const deptShort = DEPARTMENTS.find((d) => d.id === deptId)?.shortName || deptId;

      const steps: Array<{
        toStatus: WorkflowStatus;
        actionLabel: string;
        assignedDepartmentId?: string;
        targetDate?: number;
        adminInstructions?: string;
      }> = [];

      if (c.status === 'Submitted') {
        steps.push({ toStatus: 'Under Verification', actionLabel: 'Started verification' });
        steps.push({ toStatus: 'Verified', actionLabel: 'Verified complaint' });
      } else if (c.status === 'Under Verification') {
        steps.push({ toStatus: 'Verified', actionLabel: 'Verified complaint' });
      }

      steps.push({
        toStatus: 'Assigned',
        actionLabel:
          c.status === 'Assigned'
            ? `Reassigned to ${deptShort}`
            : `Assigned to ${deptShort}`,
        assignedDepartmentId: deptId,
        targetDate: targetTs,
        adminInstructions: adminInstructions.trim() || undefined,
      });

      const res = performTransitionChain(c.id, steps);
      if (!res.ok) return setActionError(res.error);
      setActionSuccess(
        `${c.id} assigned to ${deptShort} (target ${formatShortDate(targetTs, lang)}).`
      );
    } else if (activeAction.type === 'reject') {
      const res = performTransition({
        complaintId: c.id,
        toStatus: 'Rejected',
        actionLabel: 'Rejected with reason',
        rejectionReason: rejectReason,
      });
      if (!res.ok) return setActionError(res.error);
      setRejectReason('');
      setActionSuccess(`${c.id} marked as Rejected.`);
    } else if (activeAction.type === 'duplicate') {
      const res = performTransition({
        complaintId: c.id,
        toStatus: 'Duplicate',
        actionLabel: `Linked as duplicate of ${dupTargetId}`,
        duplicateOfId: dupTargetId,
      });
      if (!res.ok) return setActionError(res.error);
      setActionSuccess(`${c.id} linked as duplicate of ${dupTargetId}.`);
      setDupTargetId('');
    } else if (activeAction.type === 'more_info') {
      const res = requestMoreInformation(c.id, moreInfoNote);
      if (!res.ok) return setActionError(res.error);
      setMoreInfoNote('');
      setActionSuccess(`Requested more information on ${c.id}.`);
    } else if (activeAction.type === 'accept') {
      const res = performTransition({
        complaintId: c.id,
        toStatus: 'Accepted',
        actionLabel: `Accepted task (Worker: ${workerName})`,
        assignedWorkerName: workerName,
      });
      if (!res.ok) return setActionError(res.error);
      setActionSuccess(`${c.id} accepted (Worker: ${workerName}).`);
    } else if (activeAction.type === 'complete') {
      const parts = partsText
        .split(',')
        .map((p) => p.trim())
        .filter(Boolean);
      const res = performTransition({
        complaintId: c.id,
        toStatus: 'Awaiting Community Verification',
        actionLabel: 'Submitted completion report',
        partsReplaced: parts,
        completionReport,
        completionPhotoDataUrl: completionPhoto,
      });
      if (!res.ok) return setActionError(res.error);
      setPartsText('');
      setCompletionReport('');
      setCompletionPhoto(undefined);
      setActionSuccess(`${c.id} submitted for community verification.`);
    } else if (activeAction.type === 'override') {
      const res = overridePriority(c.id, overrideLevel, overrideReason);
      if (!res.ok) return setActionError(res.error);
      setActionSuccess(`Priority for ${c.id} updated to ${overrideLevel}.`);
    } else if (activeAction.type === 'reopen') {
      const res = performTransition({
        complaintId: c.id,
        toStatus: 'Reopened',
        actionLabel: 'Community marked Still Not Working',
        note: reopenReason.trim() || 'Still not working after repair attempt.',
      });
      if (!res.ok) return setActionError(res.error);
      setReopenReason('');
      setActionSuccess(`${c.id} reopened.`);
    }

    setActiveAction(null);
  };

  const actionTitle: Record<ActionType, string> = {
    assign: 'Assign Department & Target Date',
    reject: 'Reject Complaint (Reason Required)',
    duplicate: 'Mark as Duplicate & Link Original',
    more_info: 'Request More Information',
    accept: 'Accept Task & Assign Field Worker',
    complete: 'Submit Repair Completion Report',
    override: 'Override Priority Level',
    reopen: 'Reopen Complaint (Still Not Working)',
  };

  return (
    <div className="space-y-5">
      {/* Clean Header & Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            {currentUser.role === 'admin' || currentUser.role === 'authority'
              ? t(lang, 'navQueue')
              : t(lang, 'navMyReports')}
          </h1>
          <p className="text-sm text-slate-600">
            {currentUser.role === 'admin'
              ? 'Ordered by priority (Critical first). Click any action or expand Details.'
              : currentUser.role === 'authority'
                ? `Tasks assigned to ${DEPARTMENTS.find((d) => d.id === currentUser.departmentId)?.shortName || 'Department'}.`
                : 'Track your complaints and verify completed repairs.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg self-start max-w-full">
          <button
            onClick={() => setTab('active')}
            className={`px-3 py-2 min-h-[36px] rounded-md text-xs font-semibold whitespace-nowrap ${
              tab === 'active'
                ? 'bg-white text-[#1565C0] shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {lang === 'hi' ? 'सक्रिय' : 'Active'} ({tabCounts.active})
          </button>
          {(currentUser.role === 'admin' || currentUser.role === 'authority') && (
            <button
              onClick={() => setTab('suspicious')}
              className={`px-3 py-2 min-h-[36px] rounded-md text-xs font-semibold whitespace-nowrap ${
                tab === 'suspicious'
                  ? 'bg-white text-[#1565C0] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {lang === 'hi' ? 'समीक्षा' : 'Review'} ({tabCounts.suspicious})
            </button>
          )}
          <button
            onClick={() => setTab('all')}
            className={`px-3 py-2 min-h-[36px] rounded-md text-xs font-semibold whitespace-nowrap ${
              tab === 'all'
                ? 'bg-white text-[#1565C0] shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {lang === 'hi' ? 'सभी' : 'All'} ({tabCounts.all})
          </button>
        </div>
      </div>

      {/* All-Portal Status Summary & Deadline Alert */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
          <p className="text-[11px] font-medium text-slate-500">
            {lang === 'hi' ? 'कुल शिकायतें' : 'Total in View'}
          </p>
          <p className="font-mono-tabular text-xl font-bold text-slate-900">
            {tabCounts.all}
          </p>
        </div>
        <div className="rounded-xl border border-blue-200 bg-blue-50/40 px-4 py-3">
          <p className="text-[11px] font-medium text-[#1565C0]">
            {lang === 'hi' ? 'सक्रिय / प्रगति पर' : 'Active / In Progress'}
          </p>
          <p className="font-mono-tabular text-xl font-bold text-[#1565C0]">
            {tabCounts.active}
          </p>
        </div>
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 px-4 py-3">
          <p className="text-[11px] font-medium text-emerald-800">
            {lang === 'hi' ? 'हल हो चुकी' : 'Resolved'}
          </p>
          <p className="font-mono-tabular text-xl font-bold text-emerald-700">
            {tabCounts.resolved}
          </p>
        </div>
        <div
          className={`rounded-xl border px-4 py-3 ${
            tabCounts.overdue > 0
              ? 'border-red-300 bg-red-50'
              : 'border-slate-200 bg-white'
          }`}
        >
          <p
            className={`text-[11px] font-medium ${
              tabCounts.overdue > 0 ? 'text-red-800' : 'text-slate-500'
            }`}
          >
            {lang === 'hi' ? 'समय सीमा समाप्त' : 'Deadline Exceeded'}
          </p>
          <p
            className={`font-mono-tabular text-xl font-bold ${
              tabCounts.overdue > 0 ? 'text-red-700' : 'text-slate-900'
            }`}
          >
            {tabCounts.overdue}
          </p>
        </div>
      </div>

      {overdueScopedList.length > 0 && (
        <div className="rounded-xl border-2 border-red-300 bg-red-50 px-4 py-3 flex items-start gap-2.5 text-xs text-red-900">
          <AlertTriangle className="h-4 w-4 text-red-700 shrink-0 mt-0.5" />
          <div>
            <strong>
              {lang === 'hi'
                ? `चेतावनी: ${overdueScopedList.length} शिकायत की मरम्मत समय सीमा समाप्त हो चुकी है!`
                : `Deadline Exceeded Alert (${overdueScopedList.length} overdue):`}
            </strong>{' '}
            {overdueScopedList.map((o) => `${o.id} (${o.waterPointId})`).join(', ')}
          </div>
        </div>
      )}

      {/* Compact Filter & Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-slate-200 bg-white p-2.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={
              lang === 'hi'
                ? 'ID या जल स्रोत खोजें (जैसे HP-004)...'
                : 'Search ID or water point (e.g. HP-004)...'
            }
            className="w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-3 py-1.5 text-xs text-slate-900"
          />
        </div>

        <select
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value as 'ALL' | PriorityLevel)}
          className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700"
          aria-label="Filter by priority"
        >
          <option value="ALL">Priority: ALL</option>
          <option value="CRITICAL">CRITICAL</option>
          <option value="HIGH">HIGH</option>
          <option value="MEDIUM">MEDIUM</option>
          <option value="LOW">LOW</option>
        </select>
      </div>

      {actionSuccess && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-900 flex items-center justify-between gap-2">
          <span>{actionSuccess}</span>
          <button onClick={() => setActionSuccess(null)} className="hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {aiErrorNotice && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900">
          {aiErrorNotice}
        </div>
      )}

      {filteredComplaints.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center space-y-3">
          <p className="text-sm text-slate-600">
            {lang === 'hi' ? 'इस कतार में कोई शिकायत नहीं है।' : 'No complaints in this view.'}
          </p>
          <button
            onClick={() => {
              setPriorityFilter('ALL');
              setSearchQuery('');
              setTab('all');
            }}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 mr-2"
          >
            Show All
          </button>
          <button
            onClick={() => onNavigate('#/report')}
            className="rounded-lg bg-orange-500 hover:bg-orange-600 px-4 py-2 min-h-[40px] text-xs font-semibold text-white"
          >
            {t(lang, 'reportProblem')}
          </button>
        </div>
      ) : (
        <div className="space-y-3.5">
          {filteredComplaints.map((c) => {
            const wp = state.waterPoints.find((w) => w.id === c.waterPointId);
            const assessment = priorityMap[c.waterPointId];
            const overdue = isComplaintOverdue(c, currentTime);
            const dept = DEPARTMENTS.find((d) => d.id === c.assignedDepartmentId);
            const isExpanded = expandedId === c.id;
            const isEditingThis = activeAction?.complaintId === c.id;

            return (
              <article
                key={c.id}
                className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 space-y-3"
              >
                {/* Clean Header */}
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="font-mono-tabular font-bold text-slate-900">
                        {c.id}
                      </span>
                      <span>·</span>
                      <button
                        onClick={() => onNavigate(`#/wp/${c.waterPointId}`)}
                        className="font-semibold text-[#1565C0] hover:underline"
                      >
                        {c.waterPointId} ({wp ? (lang === 'hi' ? wp.nameHi : wp.name) : ''})
                      </button>
                      <span>·</span>
                      <span>{CATEGORY_LABELS[c.category][lang]}</span>
                    </div>

                    <p className="text-sm text-slate-900 font-medium leading-relaxed">
                      {c.description}
                    </p>

                    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
                      <span>{formatShortDate(c.createdAt, lang)}</span>
                      <span className="font-mono-tabular">
                        {c.independentReportCount} report(s)
                      </span>
                      {c.filedOnBehalfOfVillager && (
                        <span className="text-[#1565C0] font-medium">
                          On behalf of {c.villagerName || 'Villager'}
                        </span>
                      )}
                      {dept && (
                        <span>
                          Dept: <strong className="text-slate-700">{dept.shortName}</strong>
                        </span>
                      )}
                      {c.assignedWorkerName && (
                        <span>
                          Worker: <strong className="text-slate-700">{c.assignedWorkerName}</strong>
                        </span>
                      )}
                      {c.targetDate && (
                        <span className="font-mono-tabular">
                          Due:{' '}
                          <strong className={overdue ? 'text-red-700' : 'text-slate-700'}>
                            {formatShortDate(c.targetDate, lang)}
                          </strong>
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {assessment && (
                      <PriorityBadge level={assessment.effectiveLevel} lang={lang} />
                    )}
                    <WorkflowStatusTag status={c.status} lang={lang} />
                    {overdue && (
                      <span className="inline-flex items-center gap-1 rounded border border-red-300 bg-red-50 px-2 py-0.5 text-[11px] font-bold text-red-700">
                        <AlertCircle className="h-3 w-3" />
                        {t(lang, 'overdueFlag')}
                      </span>
                    )}
                  </div>
                </div>

                {/* Visual Workflow Stage Progress (All Roles) */}
                <ComplaintStatusStepper
                  status={c.status}
                  overdue={overdue}
                  daysOverdue={
                    overdue && c.targetDate
                      ? Math.max(
                          1,
                          Math.ceil((currentTime - c.targetDate) / (24 * 60 * 60 * 1000))
                        )
                      : 0
                  }
                  lang={lang}
                />

                {/* Compact Suspicious Flag Alert */}
                {c.suspiciousFlags.length > 0 && (
                  <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950 flex items-center gap-2">
                    <ShieldAlert className="h-4 w-4 text-amber-800 shrink-0" />
                    <span>{c.suspiciousFlags[0]}</span>
                  </div>
                )}

                {c.rejectionReason && (
                  <p className="text-xs text-rose-700">
                    <strong>Rejection Reason:</strong> {c.rejectionReason}
                  </p>
                )}

                {c.aiResults?.translation && (
                  <div className="rounded-lg border border-blue-200 bg-blue-50/50 px-3 py-2 text-xs text-slate-800">
                    <strong className="text-[#1565C0] inline-flex items-center gap-1 mr-1">
                      <Sparkles className="h-3 w-3" />
                      Translated:
                    </strong>
                    {c.aiResults.translation.translatedText}
                  </div>
                )}

                {/* Action Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {currentUser.role === 'admin' && (
                      <>
                        {(c.status === 'Submitted' ||
                          c.status === 'Under Verification' ||
                          c.status === 'Reopened') && (
                          <button
                            onClick={() => handleVerifyStep(c)}
                            className="rounded-lg bg-sky-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-800"
                          >
                            Verify
                          </button>
                        )}
                        {(c.status === 'Submitted' ||
                          c.status === 'Under Verification' ||
                          c.status === 'Verified' ||
                          c.status === 'Assigned' ||
                          c.status === 'Reopened') && (
                          <button
                            onClick={() => openActionPanel(c, 'assign')}
                            className="rounded-lg bg-orange-500 px-3 py-1.5 min-h-[36px] text-xs font-semibold text-white hover:bg-orange-600"
                          >
                            {c.status === 'Assigned' ? 'Reassign Dept' : 'Assign Dept'}
                          </button>
                        )}
                        {(c.status === 'Submitted' ||
                          c.status === 'Under Verification' ||
                          c.status === 'Verified' ||
                          c.status === 'Assigned' ||
                          c.status === 'Reopened') && (
                          <>
                            <button
                              onClick={() => openActionPanel(c, 'duplicate')}
                              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            >
                              Mark Duplicate
                            </button>
                            <button
                              onClick={() => openActionPanel(c, 'reject')}
                              className="rounded-lg border border-rose-300 bg-white px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50"
                            >
                              Reject
                            </button>
                          </>
                        )}
                        {(c.status === 'Submitted' ||
                          c.status === 'Under Verification' ||
                          c.status === 'Verified') && (
                          <button
                            onClick={() => openActionPanel(c, 'more_info')}
                            className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs font-medium text-amber-900 hover:bg-amber-100"
                          >
                            Request Info
                          </button>
                        )}
                        {isComplaintActive(c) && (
                          <button
                            onClick={() => openActionPanel(c, 'override')}
                            className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-medium text-indigo-800 hover:bg-indigo-100"
                          >
                            Override Priority
                          </button>
                        )}
                      </>
                    )}

                    {currentUser.role === 'authority' &&
                      c.assignedDepartmentId === currentUser.departmentId && (
                        <>
                          {c.status === 'Assigned' && (
                            <>
                              <button
                                onClick={() => openActionPanel(c, 'accept')}
                                className="rounded-lg bg-orange-500 px-3 py-1.5 min-h-[36px] text-xs font-semibold text-white hover:bg-orange-600"
                              >
                                Accept & Assign Worker
                              </button>
                              <button
                                onClick={() => openActionPanel(c, 'reject')}
                                className="rounded-lg border border-rose-300 bg-white px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50"
                              >
                                Reject
                              </button>
                            </>
                          )}
                          {c.status === 'Accepted' && (
                            <button
                              onClick={() => {
                                const res = performTransition({
                                  complaintId: c.id,
                                  toStatus: 'In Progress',
                                  actionLabel: `Started repair (${c.assignedWorkerName || 'Field Worker'})`,
                                });
                                if (res.ok) {
                                  setActionSuccess(`${c.id} repair started.`);
                                }
                              }}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
                            >
                              <Wrench className="h-3.5 w-3.5" />
                              <span>Start Repair</span>
                            </button>
                          )}
                          {c.status === 'In Progress' && (
                            <button
                              onClick={() => openActionPanel(c, 'complete')}
                              className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                            >
                              Submit Completion
                            </button>
                          )}
                        </>
                      )}

                    {(currentUser.role === 'community' ||
                      currentUser.role === 'volunteer') &&
                      c.status === 'Awaiting Community Verification' && (
                        <>
                          <button
                            onClick={() => {
                              const res = performTransition({
                                complaintId: c.id,
                                toStatus: 'Resolved',
                                actionLabel: 'Community Verified Working',
                                note: 'Confirmed working properly.',
                              });
                              if (res.ok) {
                                setActionSuccess(`${c.id} verified working!`);
                              }
                            }}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>{t(lang, 'verifiedWorking')}</span>
                          </button>
                          <button
                            onClick={() => openActionPanel(c, 'reopen')}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            <span>{t(lang, 'stillNotWorking')}</span>
                          </button>
                        </>
                      )}
                  </div>

                  <button
                    onClick={() => setExpandedId(isExpanded ? null : c.id)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-slate-900"
                  >
                    <span>{isExpanded ? 'Hide Details' : 'Details & History'}</span>
                    {isExpanded ? (
                      <ChevronUp className="h-4 w-4" />
                    ) : (
                      <ChevronDown className="h-4 w-4" />
                    )}
                  </button>
                </div>

                {/* Inline Action Panel */}
                {isEditingThis && activeAction && (
                  <div className="rounded-lg border-2 border-[#1565C0]/60 bg-blue-50/50 p-4 space-y-3">
                    <p className="text-xs font-bold text-slate-900">
                      {c.id} · {actionTitle[activeAction.type]}
                    </p>

                    {actionError && (
                      <p className="rounded border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700">
                        {actionError}
                      </p>
                    )}

                    {activeAction.type === 'assign' && (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Department
                          </label>
                          <select
                            value={deptId}
                            onChange={(e) => setDeptId(e.target.value)}
                            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                          >
                            {DEPARTMENTS.map((d) => (
                              <option key={d.id} value={d.id}>
                                {d.name}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Target Days
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={30}
                            value={targetDays}
                            onChange={(e) => setTargetDays(e.target.value)}
                            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Instructions
                          </label>
                          <input
                            value={adminInstructions}
                            onChange={(e) => setAdminInstructions(e.target.value)}
                            placeholder="Optional instructions"
                            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                          />
                        </div>
                      </div>
                    )}

                    {activeAction.type === 'reject' && (
                      <input
                        autoFocus
                        value={rejectReason}
                        onChange={(e) => setRejectReason(e.target.value)}
                        placeholder="Enter required rejection reason..."
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                      />
                    )}

                    {activeAction.type === 'more_info' && (
                      <input
                        autoFocus
                        value={moreInfoNote}
                        onChange={(e) => setMoreInfoNote(e.target.value)}
                        placeholder="Specify what additional information is needed..."
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                      />
                    )}

                    {activeAction.type === 'duplicate' && (
                      <select
                        value={dupTargetId}
                        onChange={(e) => setDupTargetId(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                      >
                        <option value="">Select original complaint...</option>
                        {state.complaints
                          .filter(
                            (o) =>
                              o.id !== c.id &&
                              o.status !== 'Duplicate' &&
                              o.status !== 'Rejected'
                          )
                          .map((o) => (
                            <option key={o.id} value={o.id}>
                              {o.id} ({o.waterPointId} · {o.status}) — {o.description.slice(0, 50)}
                            </option>
                          ))}
                      </select>
                    )}

                    {activeAction.type === 'accept' && (
                      <select
                        value={workerName}
                        onChange={(e) => setWorkerName(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                      >
                        {(
                          DEPARTMENTS.find((d) => d.id === c.assignedDepartmentId)?.workers ||
                          DEPARTMENTS[0].workers
                        ).map((w) => (
                          <option key={w} value={w}>
                            {w}
                          </option>
                        ))}
                      </select>
                    )}

                    {activeAction.type === 'complete' && (
                      <div className="space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <input
                            value={partsText}
                            onChange={(e) => setPartsText(e.target.value)}
                            placeholder="Parts replaced (comma-separated)"
                            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                          />
                          <input
                            type="file"
                            accept="image/*"
                            onChange={async (e) => {
                              const file = e.target.files?.[0];
                              if (file) {
                                const resized = await resizeImageToDataUrl(file, 480);
                                setCompletionPhoto(resized);
                              }
                            }}
                            className="text-xs"
                          />
                        </div>
                        <textarea
                          rows={2}
                          value={completionReport}
                          onChange={(e) => setCompletionReport(e.target.value)}
                          placeholder="Completion report (required)..."
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                        />
                      </div>
                    )}

                    {activeAction.type === 'override' && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <select
                          value={overrideLevel}
                          onChange={(e) => setOverrideLevel(e.target.value as PriorityLevel)}
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                        >
                          <option value="CRITICAL">CRITICAL</option>
                          <option value="HIGH">HIGH</option>
                          <option value="MEDIUM">MEDIUM</option>
                          <option value="LOW">LOW</option>
                        </select>
                        <input
                          autoFocus
                          value={overrideReason}
                          onChange={(e) => setOverrideReason(e.target.value)}
                          placeholder="Override reason (required)..."
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                        />
                      </div>
                    )}

                    {activeAction.type === 'reopen' && (
                      <input
                        autoFocus
                        value={reopenReason}
                        onChange={(e) => setReopenReason(e.target.value)}
                        placeholder="Why is it still not working?"
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                      />
                    )}

                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setActiveAction(null);
                          setActionError(null);
                        }}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => submitActionForm(c)}
                        className="rounded-lg bg-[#1565C0] px-3.5 py-2 min-h-[38px] text-xs font-semibold text-white hover:bg-[#0D47A1]"
                      >
                        Confirm
                      </button>
                    </div>
                  </div>
                )}

                {/* Expandable Details, Priority Reasoning, Translation & Audit Log */}
                {isExpanded && (
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-3 text-xs">
                    {assessment && (
                      <div className="space-y-1">
                        <p className="text-slate-800">
                          <strong>Priority Basis:</strong> {assessment.reasons.join(' ')}
                        </p>
                        <p className="text-slate-600">
                          <strong>Recommended:</strong> {assessment.recommendedAction}
                        </p>
                        {c.priorityOverride && (
                          <div className="flex flex-wrap items-center justify-between gap-2 text-indigo-800 font-medium">
                            <span>
                              Override: {c.priorityOverride.originalComputed} →{' '}
                              {c.priorityOverride.level} ({c.priorityOverride.reason})
                            </span>
                            {currentUser.role === 'admin' && (
                              <button
                                onClick={() => {
                                  clearPriorityOverride(c.id);
                                  setActionSuccess(`Restored computed priority for ${c.id}.`);
                                }}
                                className="underline"
                              >
                                Restore Computed
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        onClick={() => void handleTranslate(c)}
                        disabled={aiTranslatingId === c.id}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 min-h-[34px] text-xs font-medium text-slate-700 hover:bg-slate-100"
                      >
                        <Languages className="h-3.5 w-3.5 text-[#1565C0]" />
                        <span>
                          {aiTranslatingId === c.id
                            ? 'Translating...'
                            : t(lang, 'aiTranslateSummary')}
                        </span>
                      </button>
                    </div>

                    {c.photoDataUrl && (
                      <img
                        src={c.photoDataUrl}
                        alt="Complaint evidence"
                        referrerPolicy="no-referrer"
                        className="h-28 w-40 rounded border border-slate-200 object-cover"
                      />
                    )}

                    {c.repairHistory.length > 0 && (
                      <div className="space-y-1.5">
                        <p className="font-semibold text-slate-800">
                          Repair History ({c.repairHistory.length}):
                        </p>
                        {c.repairHistory.map((r) => (
                          <div
                            key={r.attemptNumber}
                            className="rounded border border-slate-200 bg-white p-2.5"
                          >
                            <p className="font-semibold">
                              Attempt #{r.attemptNumber} · {r.workerName} (
                              {formatDateTime(r.completedAt, lang)})
                            </p>
                            <p>{r.completionReport}</p>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="space-y-1">
                      <p className="font-semibold text-slate-800">Audit Log:</p>
                      {c.auditLog.map((aud) => (
                        <div
                          key={aud.id}
                          className="flex flex-wrap items-center justify-between gap-2 text-slate-600 border-b border-slate-200/60 pb-1 last:border-b-0"
                        >
                          <span>
                            <strong className="text-slate-800">{aud.actorName}</strong> —{' '}
                            {aud.action}
                            {aud.note ? `: "${aud.note}"` : ''}
                          </span>
                          <span className="font-mono-tabular text-[11px] text-slate-400">
                            {formatDateTime(aud.timestamp, lang)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
