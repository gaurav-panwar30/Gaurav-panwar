import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  FilePlus2,
  FlaskConical,
  History,
  MapPin,
  RotateCcw,
  Users,
  Wrench,
} from 'lucide-react';
import { useJalMitra } from '../context/JalMitraContext';
import {
  CATEGORY_LABELS,
  t,
  WATER_POINT_TYPE_LABELS,
} from '../i18n/translations';
import { QrCodeBox } from '../components/QrCodeBox';
import {
  ComplaintStatusStepper,
  formatDateTime,
  formatShortDate,
  PriorityBadge,
  QualityStatusTag,
  WaterPointStatusTag,
  WorkflowStatusTag,
} from '../components/StatusVisuals';
import {
  getWaterPointQualityPendingInfo,
  isComplaintActive,
  isComplaintOverdue,
} from '../utils/priorityEngine';

interface WaterPointPageProps {
  waterPointId: string;
  onNavigate: (hash: string) => void;
}

export const WaterPointPage: React.FC<WaterPointPageProps> = ({
  waterPointId,
  onNavigate,
}) => {
  const {
    state,
    currentUser,
    portalAuthenticated,
    currentTime,
    priorityMap,
    updateWaterPointDetails,
    performTransition,
  } = useJalMitra();
  const lang = state.language;

  const wp = state.waterPoints.find((w) => w.id === waterPointId);
  const [editingFields, setEditingFields] = useState(false);
  const [altDraft, setAltDraft] = useState<'unknown' | 'none' | 'available'>(
    wp?.alternativeSource || 'unknown'
  );
  const [peopleDraft, setPeopleDraft] = useState<string>(
    wp?.peopleServed !== null && wp?.peopleServed !== undefined ? String(wp.peopleServed) : ''
  );

  const [reopenNote, setReopenNote] = useState('');
  const [verifyingComplaintId, setVerifyingComplaintId] = useState<string | null>(null);

  React.useEffect(() => {
    setEditingFields(false);
    setVerifyingComplaintId(null);
    setReopenNote('');
    setAltDraft(wp?.alternativeSource || 'unknown');
    setPeopleDraft(
      wp?.peopleServed !== null && wp?.peopleServed !== undefined ? String(wp.peopleServed) : ''
    );
  }, [waterPointId, wp?.alternativeSource, wp?.peopleServed]);

  const complaints = useMemo(
    () =>
      state.complaints
        .filter((c) => c.waterPointId === waterPointId)
        .sort((a, b) => b.createdAt - a.createdAt),
    [state.complaints, waterPointId]
  );

  const qualityRecords = useMemo(
    () =>
      state.qualityRecords
        .filter((q) => q.waterPointId === waterPointId)
        .sort((a, b) => b.date - a.date),
    [state.qualityRecords, waterPointId]
  );

  const allRepairAttempts = useMemo(() => {
    const items: Array<{
      complaintId: string;
      category: string;
      attempt: (typeof complaints)[0]['repairHistory'][0];
    }> = [];
    for (const c of complaints) {
      for (const r of c.repairHistory) {
        items.push({ complaintId: c.id, category: c.category, attempt: r });
      }
    }
    return items.sort((a, b) => b.attempt.completedAt - a.attempt.completedAt);
  }, [complaints]);

  if (!wp) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-10 text-center space-y-3">
        <p className="text-base font-semibold text-slate-900">
          {lang === 'hi'
            ? `जल स्रोत ${waterPointId} नहीं मिला।`
            : `Water point ${waterPointId} not found.`}
        </p>
        <button
          onClick={() => onNavigate('#/map')}
          className="inline-flex items-center gap-2 rounded-lg bg-[#1565C0] px-4 py-2.5 min-h-[42px] text-sm font-semibold text-white hover:bg-[#0D47A1]"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>{t(lang, 'navMap')}</span>
        </button>
      </div>
    );
  }

  const assessment = priorityMap[wp.id];
  const activeComplaintsCount = complaints.filter(isComplaintActive).length;
  const resolvedComplaintsCount = complaints.filter((c) => c.status === 'Resolved').length;
  const overdueComplaintsList = complaints.filter((c) =>
    isComplaintOverdue(c, currentTime)
  );
  const qualityPendingInfo = getWaterPointQualityPendingInfo(
    wp.id,
    state.qualityRecords,
    currentTime
  );
  const shareUrl = `${window.location.origin}${window.location.pathname}#/wp/${wp.id}`;
  const canEditInfo =
    portalAuthenticated &&
    (currentUser.role === 'admin' || currentUser.role === 'volunteer');
  const canCommunityVerify =
    portalAuthenticated &&
    (currentUser.role === 'community' || currentUser.role === 'volunteer');

  const handleSaveInfo = (e: React.FormEvent) => {
    e.preventDefault();
    updateWaterPointDetails(wp.id, {
      alternativeSource: altDraft,
      peopleServed: peopleDraft.trim() ? Number(peopleDraft) : null,
    });
    setEditingFields(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          onClick={() => onNavigate('#/map')}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-[#1565C0] min-h-[40px]"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>{t(lang, 'navMap')}</span>
        </button>

        <button
          onClick={() => onNavigate(`#/report?wp=${wp.id}`)}
          className="inline-flex items-center gap-2 rounded-lg bg-orange-500 px-4 py-2.5 min-h-[42px] text-sm font-semibold text-white hover:bg-orange-600 whitespace-nowrap"
        >
          <FilePlus2 className="h-4 w-4" />
          <span>{t(lang, 'reportProblem')}</span>
        </button>
      </div>

      {/* Overdue Deadline Alert Banner for this Water Point */}
      {overdueComplaintsList.length > 0 && (
        <div className="rounded-xl border-2 border-red-300 bg-red-50 px-4 py-3 flex items-center gap-2.5 text-xs sm:text-sm text-red-900">
          <AlertTriangle className="h-5 w-5 text-red-700 shrink-0" />
          <span>
            <strong>
              {lang === 'hi'
                ? 'मरम्मत समय सीमा समाप्त चेतावनी:'
                : 'Maintenance Deadline Exceeded:'}
            </strong>{' '}
            {overdueComplaintsList.map((c) => c.id).join(', ')}{' '}
            {lang === 'hi'
              ? 'के लिए लक्ष्य तिथि पार हो चुकी है।'
              : 'passed its target repair completion date.'}
          </span>
        </div>
      )}

      {/* Top Overview + QR Card */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-9 rounded-xl border border-slate-200 bg-white p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 font-mono-tabular">
                <span className="font-semibold text-slate-800">{wp.id}</span>
                <span>·</span>
                <span>{WATER_POINT_TYPE_LABELS[wp.type][lang]}</span>
                <span>·</span>
                <span>{wp.ward}</span>
                <span>·</span>
                <span>
                  {wp.lat.toFixed(4)}, {wp.lng.toFixed(4)}
                </span>
              </div>
              <h1 className="mt-1 font-display text-2xl font-bold text-slate-900">
                {lang === 'hi' ? wp.nameHi : wp.name}
              </h1>
              <p className="text-sm text-slate-600 mt-0.5 flex items-center gap-1.5">
                <MapPin className="h-4 w-4 text-slate-400" />
                <span>{wp.landmark}</span>
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <WaterPointStatusTag status={wp.status} lang={lang} />
              <PriorityBadge level={assessment.effectiveLevel} lang={lang} />
            </div>
          </div>

          {/* Per-Point 4-Metric Summary Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-100">
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
              <p className="text-[11px] font-medium text-slate-500">
                {lang === 'hi' ? 'कुल शिकायतें' : 'Total Complaints'}
              </p>
              <p className="font-mono-tabular text-lg font-bold text-slate-900">
                {complaints.length}{' '}
                <span className="text-xs font-medium text-slate-500">
                  ({activeComplaintsCount} {lang === 'hi' ? 'खुली' : 'open'})
                </span>
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
              <p className="text-[11px] font-medium text-slate-500">
                {lang === 'hi' ? 'हल हुई शिकायतें' : 'Resolved Complaints'}
              </p>
              <p className="font-mono-tabular text-lg font-bold text-emerald-700">
                {resolvedComplaintsCount}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
              <p className="text-[11px] font-medium text-slate-500">
                {lang === 'hi' ? 'मरम्मत इतिहास' : 'Maintenance History'}
              </p>
              <p className="font-mono-tabular text-lg font-bold text-slate-900">
                {allRepairAttempts.length}{' '}
                <span className="text-xs font-medium text-slate-500">
                  {lang === 'hi' ? 'बार' : 'repairs'}
                </span>
              </p>
            </div>
            <div
              className={`rounded-lg border p-3 ${
                qualityPendingInfo.pending
                  ? 'border-amber-200 bg-amber-50/70'
                  : 'border-emerald-200 bg-emerald-50/60'
              }`}
            >
              <p className="text-[11px] font-medium text-slate-600 mb-1">
                {lang === 'hi' ? 'जल गुणवत्ता परीक्षण' : 'Water Quality Test'}
              </p>
              <QualityStatusTag status={qualityPendingInfo.latestStatus} lang={lang} />
            </div>
          </div>

          {/* Alternative Source & People Served */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-slate-100">
            <div>
              <p className="text-xs font-medium text-slate-500">
                {lang === 'hi' ? 'वैकल्पिक जल स्रोत' : 'Alternative Water Source'}
              </p>
              <p className="mt-1 text-sm font-semibold text-slate-900">
                {wp.alternativeSource === 'unknown' ? (
                  <span className="text-amber-700">{t(lang, 'unknownNeedsVerification')}</span>
                ) : wp.alternativeSource === 'none' ? (
                  <span className="text-red-700">
                    {lang === 'hi' ? 'कोई अन्य स्रोत नहीं (Verified None)' : 'Verified None Nearby'}
                  </span>
                ) : (
                  <span className="text-emerald-700">
                    {lang === 'hi' ? 'निकट उपलब्ध (Available)' : 'Confirmed Available Nearby'}
                  </span>
                )}
              </p>
            </div>

            <div>
              <p className="text-xs font-medium text-slate-500">
                {lang === 'hi' ? 'लाभान्वित जनसंख्या' : 'People Served'}
              </p>
              <p className="mt-1 text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                <Users className="h-4 w-4 text-slate-400" />
                {wp.peopleServed !== null && wp.peopleServed !== undefined ? (
                  <span className="font-mono-tabular">~{wp.peopleServed} villagers</span>
                ) : (
                  <span className="text-amber-700">{t(lang, 'unknownNeedsVerification')}</span>
                )}
              </p>
            </div>

            <div className="flex items-end justify-between sm:justify-end">
              {canEditInfo && !editingFields && (
                <button
                  onClick={() => {
                    setAltDraft(wp.alternativeSource);
                    setPeopleDraft(
                      wp.peopleServed !== null && wp.peopleServed !== undefined
                        ? String(wp.peopleServed)
                        : ''
                    );
                    setEditingFields(true);
                  }}
                  className="text-xs font-semibold text-[#1565C0] hover:underline min-h-[36px]"
                >
                  {lang === 'hi' ? 'फ़ील्ड जानकारी अपडेट करें' : 'Update field verification info'}
                </button>
              )}
            </div>
          </div>

          {editingFields && (
            <form
              onSubmit={handleSaveInfo}
              className="rounded-lg border border-slate-200 bg-slate-50 p-4 grid grid-cols-1 sm:grid-cols-3 gap-3 items-end"
            >
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Alternative Source
                </label>
                <select
                  value={altDraft}
                  onChange={(e) =>
                    setAltDraft(e.target.value as 'unknown' | 'none' | 'available')
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                >
                  <option value="unknown">Unknown</option>
                  <option value="none">Verified None</option>
                  <option value="available">Confirmed Available</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  People Served
                </label>
                <input
                  type="number"
                  min={1}
                  value={peopleDraft}
                  onChange={(e) => setPeopleDraft(e.target.value)}
                  placeholder="Blank = Unknown"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                />
              </div>
              <div className="flex gap-2">
                <button
                  type="submit"
                  className="px-3.5 py-2 min-h-[38px] rounded-lg bg-[#1565C0] hover:bg-[#0D47A1] text-xs font-semibold text-white"
                >
                  Save
                </button>
                <button
                  type="button"
                  onClick={() => setEditingFields(false)}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}

          {/* Priority Engine Transparency Panel */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-slate-800">
                {lang === 'hi'
                  ? 'नियम-आधारित प्राथमिकता मूल्यांकन (Rule-Based)'
                  : 'Rule-Based Priority Assessment'}
              </p>
              <span className="font-mono-tabular text-xs text-slate-500">
                {assessment.activeReportCount} active report(s) · {assessment.breakdowns90d}{' '}
                breakdowns (90d)
              </span>
            </div>

            {assessment.override && (
              <p className="text-xs text-indigo-800 font-medium">
                Admin Override: {assessment.override.originalComputed} →{' '}
                {assessment.override.level} ({assessment.override.reason})
              </p>
            )}

            <ul className="space-y-1 text-xs text-slate-700 list-disc list-inside">
              {assessment.reasons.map((r, i) => (
                <li key={i}>{r}</li>
              ))}
            </ul>

            {assessment.missingInfo.length > 0 && (
              <div className="pt-2 border-t border-slate-200 space-y-1">
                <p className="text-xs font-semibold text-amber-800">
                  {lang === 'hi' ? 'अधूरी जानकारी (पुष्टि आवश्यक):' : 'Missing Information:'}
                </p>
                <ul className="space-y-0.5 text-xs text-amber-800">
                  {assessment.missingInfo.map((m, idx) => (
                    <li key={idx}>• {m}</li>
                  ))}
                </ul>
              </div>
            )}

            <p className="text-xs text-slate-600 pt-1">
              <span className="font-semibold text-slate-800">Recommended Action:</span>{' '}
              {assessment.recommendedAction}
            </p>
          </div>
        </div>

        {/* Shareable QR Code */}
        <div className="lg:col-span-3 flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <div>
            <h2 className="font-display text-sm font-bold text-slate-900">
              {lang === 'hi' ? 'शेयर करने योग्य QR कोड' : 'Shareable Point QR'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {lang === 'hi'
                ? 'इस जल स्रोत को सीधे खोलने के लिए स्कैन करें।'
                : 'Print and attach near water point for instant reporting.'}
            </p>
          </div>
          <QrCodeBox url={shareUrl} label={wp.id} />
        </div>
      </div>

      {/* Complaints List for this Water Point */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-bold text-slate-900">
            {lang === 'hi' ? 'शिकायत सूची' : 'Complaints & Community Verification'} (
            {complaints.length})
          </h2>
        </div>

        {complaints.length === 0 ? (
          <p className="text-sm text-slate-500 py-4">
            {lang === 'hi'
              ? 'इस जल स्रोत के लिए कोई शिकायत दर्ज नहीं है।'
              : 'No complaints recorded for this water point.'}
          </p>
        ) : (
          <div className="divide-y divide-slate-200">
            {complaints.map((c) => {
              const overdue = isComplaintOverdue(c, currentTime);
              const supporters = state.supportingReports.filter(
                (sr) => sr.complaintId === c.id
              );
              return (
                <div key={c.id} className="py-4 space-y-3 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-mono-tabular font-semibold text-slate-900">
                          {c.id}
                        </span>
                        <span>·</span>
                        <span>{CATEGORY_LABELS[c.category][lang]}</span>
                        <span>·</span>
                        <span>{formatShortDate(c.createdAt, lang)}</span>
                        <span>·</span>
                        <span className="font-mono-tabular">
                          {c.independentReportCount} report(s)
                        </span>
                        {c.filedOnBehalfOfVillager && (
                          <>
                            <span>·</span>
                            <span className="text-[#1565C0] font-medium">
                              {t(lang, 'filedOnBehalf')} ({c.villagerName || 'Villager'})
                            </span>
                          </>
                        )}
                      </div>
                      <p className="text-sm text-slate-800">{c.description}</p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <WorkflowStatusTag status={c.status} lang={lang} />
                      {overdue && (
                        <span className="inline-flex items-center gap-1 rounded border border-red-300 bg-red-50 px-2 py-0.5 text-xs font-bold text-red-700">
                          <AlertCircle className="h-3.5 w-3.5" />
                          {t(lang, 'overdueFlag')}
                        </span>
                      )}
                    </div>
                  </div>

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

                  {c.photoDataUrl && (
                    <img
                      src={c.photoDataUrl}
                      alt={`Evidence for ${c.id}`}
                      referrerPolicy="no-referrer"
                      className="h-32 w-44 rounded-lg border border-slate-200 object-cover"
                    />
                  )}

                  {c.duplicateOfId && (
                    <p className="text-xs text-slate-600">
                      Linked as duplicate of{' '}
                      <span className="font-mono-tabular font-semibold">
                        {c.duplicateOfId}
                      </span>
                    </p>
                  )}

                  {c.rejectionReason && (
                    <p className="text-xs text-rose-700">
                      Rejection reason: {c.rejectionReason}
                    </p>
                  )}

                  {supporters.length > 0 && (
                    <div className="text-xs text-slate-600 bg-slate-50 rounded-lg p-2.5 border border-slate-100">
                      <span className="font-semibold text-slate-700">
                        Supporting reports ({supporters.length}):
                      </span>{' '}
                      {supporters.map((s) => `${s.userName} ("${s.note}")`).join(' · ')}
                    </div>
                  )}

                  {/* Community Verification Action */}
                  {c.status === 'Awaiting Community Verification' && !portalAuthenticated && (
                    <div className="rounded-lg border border-blue-200 bg-blue-50/70 p-4 flex flex-wrap items-center justify-between gap-3">
                      <p className="text-xs font-medium text-blue-950">
                        {lang === 'hi'
                          ? 'मरम्मत पूर्ण — सामुदायिक सत्यापन के लिए पोर्टल में लॉग इन करें।'
                          : 'Repair completed — sign in to a Community or Jal Mitra portal to verify.'}
                      </p>
                      <button
                        onClick={() => onNavigate('#/login')}
                        className="rounded-lg bg-[#1565C0] px-3.5 py-2 min-h-[38px] text-xs font-semibold text-white hover:bg-[#0D47A1]"
                      >
                        {t(lang, 'navLogin')}
                      </button>
                    </div>
                  )}
                  {c.status === 'Awaiting Community Verification' && canCommunityVerify && (
                    <div className="rounded-lg border border-blue-200 bg-blue-50/70 p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-sm font-semibold text-blue-950">
                            {lang === 'hi'
                              ? 'मरम्मत पूर्ण — क्या अब पानी सही आ रहा है?'
                              : 'Repair Completed — Community Verification Needed'}
                          </p>
                          <p className="text-xs text-blue-900 mt-0.5">
                            Completion report: {c.completionReport}
                            {c.partsReplaced && c.partsReplaced.length > 0
                              ? ` · Parts: ${c.partsReplaced.join(', ')}`
                              : ''}
                          </p>
                        </div>
                      </div>

                      {verifyingComplaintId === c.id ? (
                        <div className="space-y-2">
                          <input
                            value={reopenNote}
                            onChange={(e) => setReopenNote(e.target.value)}
                            placeholder="Describe what is still not working..."
                            className="w-full rounded-lg border border-blue-300 bg-white px-3 py-2 text-xs"
                          />
                          <div className="flex flex-wrap gap-2">
                            <button
                              onClick={() => {
                                performTransition({
                                  complaintId: c.id,
                                  toStatus: 'Reopened',
                                  actionLabel: 'Community marked Still Not Working',
                                  note:
                                    reopenNote.trim() ||
                                    'Water point still not working after repair attempt.',
                                });
                                setVerifyingComplaintId(null);
                                setReopenNote('');
                              }}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              <span>Confirm Reopen</span>
                            </button>
                            <button
                              onClick={() => setVerifyingComplaintId(null)}
                              className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-wrap gap-2">
                          <button
                            onClick={() =>
                              performTransition({
                                complaintId: c.id,
                                toStatus: 'Resolved',
                                actionLabel: 'Community Verified Working',
                                note: 'Confirmed working properly by community.',
                              })
                            }
                            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                          >
                            <CheckCircle2 className="h-4 w-4" />
                            <span>{t(lang, 'verifiedWorking')}</span>
                          </button>
                          <button
                            onClick={() => setVerifyingComplaintId(c.id)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-white px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-50"
                          >
                            <RotateCcw className="h-4 w-4" />
                            <span>{t(lang, 'stillNotWorking')}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Repair History & Water Quality Two-Column Split */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Repair History Timeline */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <div className="flex items-center gap-2">
            <History className="h-5 w-5 text-[#1565C0]" />
            <h2 className="font-display text-lg font-bold text-slate-900">
              {lang === 'hi' ? 'मरम्मत इतिहास' : 'Repair History Timeline'} (
              {allRepairAttempts.length})
            </h2>
          </div>

          {allRepairAttempts.length === 0 ? (
            <p className="text-sm text-slate-500">
              {lang === 'hi'
                ? 'अभी तक कोई मरम्मत रिकॉर्ड दर्ज नहीं है।'
                : 'No completed repair attempts logged yet.'}
            </p>
          ) : (
            <div className="space-y-4">
              {allRepairAttempts.map((item, idx) => (
                <div
                  key={`${item.complaintId}-${item.attempt.attemptNumber}-${idx}`}
                  className="rounded-lg border border-slate-200 p-4 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono-tabular font-semibold text-slate-900">
                      {item.complaintId} · Attempt #{item.attempt.attemptNumber}
                    </span>
                    <span className="font-mono-tabular text-slate-500">
                      {formatDateTime(item.attempt.completedAt, lang)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 flex items-center gap-1.5">
                    <Wrench className="h-3.5 w-3.5 text-slate-400" />
                    <span>
                      Technician: <strong>{item.attempt.workerName}</strong>
                    </span>
                  </p>
                  <p className="text-sm text-slate-800">{item.attempt.completionReport}</p>
                  {item.attempt.partsReplaced.length > 0 && (
                    <p className="text-xs text-slate-600">
                      Parts replaced: {item.attempt.partsReplaced.join(', ')}
                    </p>
                  )}
                  {item.attempt.completionPhotoDataUrl && (
                    <img
                      src={item.attempt.completionPhotoDataUrl}
                      alt="Repair completion"
                      referrerPolicy="no-referrer"
                      className="h-24 w-36 rounded border border-slate-200 object-cover"
                    />
                  )}
                  {item.attempt.communityOutcome && (
                    <p
                      className={`text-xs font-semibold ${
                        item.attempt.communityOutcome === 'Verified Working'
                          ? 'text-emerald-700'
                          : 'text-red-700'
                      }`}
                    >
                      Community Outcome: {item.attempt.communityOutcome} (
                      {item.attempt.communityOutcomeBy})
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Water Quality Records */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FlaskConical className="h-5 w-5 text-[#1565C0]" />
              <h2 className="font-display text-lg font-bold text-slate-900">
                {lang === 'hi' ? 'जल गुणवत्ता रिकॉर्ड' : 'Water Quality Records'}
              </h2>
            </div>
            <button
              onClick={() => onNavigate('#/quality')}
              className="text-xs font-semibold text-[#1565C0] hover:underline"
            >
              {lang === 'hi' ? 'सभी परीक्षण देखें' : 'Manage tests'}
            </button>
          </div>

          {qualityRecords.length === 0 ? (
            <p className="text-sm text-slate-500">
              {lang === 'hi'
                ? 'कोई परीक्षण रिकॉर्ड उपलब्ध नहीं है।'
                : 'No water quality records logged for this point yet.'}
            </p>
          ) : (
            <div className="space-y-3">
              {qualityRecords.map((q) => (
                <div
                  key={q.id}
                  className="rounded-lg border border-slate-200 p-4 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <QualityStatusTag status={q.status} lang={lang} />
                    <span className="font-mono-tabular text-xs text-slate-500">
                      {formatShortDate(q.date, lang)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600">
                    {q.testerName} ({q.testerRole}) · {q.method}
                  </p>
                  {(q.pH !== undefined || q.tds !== undefined || q.bacterialResult) && (
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-1 font-mono-tabular text-xs">
                      {q.pH !== undefined && (
                        <div>
                          <span className="text-slate-500">pH:</span> <strong>{q.pH}</strong>
                        </div>
                      )}
                      {q.tds !== undefined && (
                        <div>
                          <span className="text-slate-500">TDS:</span> <strong>{q.tds}</strong>
                        </div>
                      )}
                      {q.turbidity !== undefined && (
                        <div>
                          <span className="text-slate-500">Turb:</span>{' '}
                          <strong>{q.turbidity}</strong>
                        </div>
                      )}
                      {q.fluoride !== undefined && (
                        <div>
                          <span className="text-slate-500">F:</span>{' '}
                          <strong>{q.fluoride}</strong>
                        </div>
                      )}
                      {q.bacterialResult && (
                        <div>
                          <span className="text-slate-500">Bact:</span>{' '}
                          <strong
                            className={
                              q.bacterialResult === 'Fail'
                                ? 'text-red-700'
                                : 'text-emerald-700'
                            }
                          >
                            {q.bacterialResult}
                          </strong>
                        </div>
                      )}
                    </div>
                  )}
                  {q.notes && <p className="text-xs text-slate-600">{q.notes}</p>}
                </div>
              ))}
            </div>
          )}

          <p className="text-[11px] text-slate-500 pt-1">
            {lang === 'hi'
              ? 'नोट: परीक्षण सीमाएं केवल डेमो उदाहरण मान हैं, कोई नियामक दावा नहीं।'
              : 'Note: Displayed thresholds are demo sample reference values, not regulatory claims.'}
          </p>
        </section>
      </div>
    </div>
  );
};
