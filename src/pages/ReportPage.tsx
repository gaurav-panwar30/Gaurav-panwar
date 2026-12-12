import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Droplets,
  Gauge,
  HelpCircle,
  LocateFixed,
  RefreshCw,
  Send,
  ShieldAlert,
  Sparkles,
  UserPlus,
  Waves,
  WifiOff,
  Wrench,
  XCircle,
} from 'lucide-react';
import { useJalMitra } from '../context/JalMitraContext';
import { CATEGORY_LABELS, t } from '../i18n/translations';
import {
  AiCategorySuggestion,
  AiDuplicateHint,
  AiPhotoCheckResult,
  ComplaintCategory,
} from '../types/jalmitra';
import { findDuplicateCandidates } from '../utils/duplicateDetection';
import {
  calculateDistanceMeters,
  computeSha256Hex,
  resizeImageToDataUrl,
  urlToResizedDataUrl,
} from '../utils/evidence';
import {
  runAiDuplicateHint,
  runAiPhotoCheck,
  runAiSuggestCategory,
} from '../services/aiClient';
import { PriorityBadge, WorkflowStatusTag } from '../components/StatusVisuals';
import { VillagerVoiceAssistant } from '../components/VillagerVoiceAssistant';

interface ReportPageProps {
  initialWaterPointId?: string;
  onNavigate: (hash: string) => void;
}

const CATEGORY_CARDS: Array<{
  cat: ComplaintCategory;
  icon: React.FC<{ className?: string }>;
}> = [
  { cat: 'No Water', icon: XCircle },
  { cat: 'Pump Damaged', icon: Wrench },
  { cat: 'Leakage', icon: Waves },
  { cat: 'Low Supply', icon: Gauge },
  { cat: 'Water Quality Concern', icon: Droplets },
  { cat: 'Broken Tap', icon: AlertTriangle },
  { cat: 'Mechanical Failure', icon: RefreshCw },
  { cat: 'Other', icon: HelpCircle },
];

export const ReportPage: React.FC<ReportPageProps> = ({
  initialWaterPointId,
  onNavigate,
}) => {
  const {
    state,
    currentUser,
    isOnline,
    offlineQueue,
    currentTime,
    priorityMap,
    submitComplaint,
    supportExistingComplaint,
    syncOfflineQueue,
  } = useJalMitra();
  const lang = state.language;

  const [waterPointId, setWaterPointId] = useState<string>(
    initialWaterPointId && state.waterPoints.some((w) => w.id === initialWaterPointId)
      ? initialWaterPointId
      : 'HP-004'
  );
  const [category, setCategory] = useState<ComplaintCategory>('Pump Damaged');
  const [description, setDescription] = useState('');
  const [villagerName, setVillagerName] = useState('');

  const [photoDataUrl, setPhotoDataUrl] = useState<string | undefined>();
  const [photoHash, setPhotoHash] = useState<string | undefined>();
  const [gps, setGps] = useState<{ lat: number; lng: number } | undefined>();
  const [gpsStatus, setGpsStatus] = useState<string>('');
  const [showAdvancedEvidence, setShowAdvancedEvidence] = useState(false);

  const [aiLoadingCat, setAiLoadingCat] = useState(false);
  const [aiCatSuggestion, setAiCatSuggestion] = useState<AiCategorySuggestion | null>(null);
  const [aiCatNotice, setAiCatNotice] = useState<string | null>(null);

  const [aiLoadingPhoto, setAiLoadingPhoto] = useState(false);
  const [aiPhotoResult, setAiPhotoResult] = useState<AiPhotoCheckResult | null>(null);
  const [aiPhotoNotice, setAiPhotoNotice] = useState<string | null>(null);

  const [aiLoadingDup, setAiLoadingDup] = useState(false);
  const [aiDupHint, setAiDupHint] = useState<AiDuplicateHint | null>(null);
  const [aiDupNotice, setAiDupNotice] = useState<string | null>(null);

  const [dupCandidates, setDupCandidates] = useState<
    ReturnType<typeof findDuplicateCandidates>
  >([]);
  const [showDupPrompt, setShowDupPrompt] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [justSubmitted, setJustSubmitted] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error' | 'offline';
    message: string;
    wpId?: string;
  } | null>(null);

  const selectedWp = useMemo(
    () => state.waterPoints.find((w) => w.id === waterPointId),
    [state.waterPoints, waterPointId]
  );

  const hashMatchWarning = useMemo(() => {
    if (!photoHash) return null;
    const match = state.complaints.find((c) => c.photoHash === photoHash);
    return match ? match.id : null;
  }, [photoHash, state.complaints]);

  const gpsDistance = useMemo(() => {
    if (!gps || !selectedWp) return null;
    return calculateDistanceMeters(gps.lat, gps.lng, selectedWp.lat, selectedWp.lng);
  }, [gps, selectedWp]);

  const triggerPhotoCheck = async (dataUrl: string, descText: string) => {
    setAiLoadingPhoto(true);
    setAiPhotoNotice(null);
    const res = await runAiPhotoCheck(dataUrl, descText || category);
    setAiLoadingPhoto(false);
    if (res.ok) {
      setAiPhotoResult(res.data);
    } else {
      setAiPhotoResult(null);
      setAiPhotoNotice(res.notice);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const resized = await resizeImageToDataUrl(file, 480);
      const hash = await computeSha256Hex(resized);
      setPhotoDataUrl(resized);
      setPhotoHash(hash);
      await triggerPhotoCheck(resized, description);
    } catch {
      setAiPhotoNotice('Could not process image file.');
    }
  };

  const handleUseDemoPhoto = async () => {
    try {
      const resized = await urlToResizedDataUrl(
        '/src/assets/images/sample_pump_damage_1797005924965.jpg',
        480
      );
      const hash = await computeSha256Hex(resized);
      setPhotoDataUrl(resized);
      setPhotoHash(hash);
      await triggerPhotoCheck(resized, description);
    } catch {
      setAiPhotoNotice('Could not load sample demo photo.');
    }
  };

  const handleSuggestCategory = async () => {
    if (description.trim().length < 5) {
      setAiCatNotice('Please enter a short description first.');
      return;
    }
    setAiLoadingCat(true);
    setAiCatNotice(null);
    const res = await runAiSuggestCategory(description);
    setAiLoadingCat(false);
    if (res.ok) {
      setAiCatSuggestion(res.data);
    } else {
      setAiCatNotice(res.notice);
    }
  };

  const handleCaptureGps = () => {
    if (!navigator.geolocation) {
      setGpsStatus('Geolocation not supported; use Demo GPS below.');
      return;
    }
    setGpsStatus('Locating...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGps({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        });
        setGpsStatus('GPS attached.');
      },
      () => {
        setGpsStatus('GPS unavailable; use Demo GPS options if testing.');
      },
      { timeout: 6000 }
    );
  };

  const finalizeSubmit = async () => {
    setSubmitting(true);
    setJustSubmitted(false);
    setFeedback(null);
    const submissionId = `sub-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    try {
      const res = await submitComplaint({
        submissionId,
        waterPointId,
        category,
        description,
        villagerName: currentUser.role === 'volunteer' ? villagerName : undefined,
        photoDataUrl,
        photoHash,
        gps,
        aiResults: {
          photoCheck: aiPhotoResult || undefined,
          categorySuggestion: aiCatSuggestion || undefined,
          duplicateHint: aiDupHint || undefined,
        },
      });

      setShowDupPrompt(false);

      if (res.mode === 'offline') {
        setFeedback({
          type: 'offline',
          message: `Saved Offline (Waiting to Sync) — ID: ${res.record.submissionId}`,
        });
      } else {
        setFeedback({
          type: 'success',
          message:
            lang === 'hi'
              ? `${res.complaint.id} सफलतापूर्वक दर्ज हो गई (${res.complaint.status})`
              : `${res.complaint.id} submitted (${res.complaint.status})`,
          wpId: res.complaint.waterPointId,
        });
      }

      setJustSubmitted(true);
      setTimeout(() => setJustSubmitted(false), 3000);

      setDescription('');
      setVillagerName('');
      setPhotoDataUrl(undefined);
      setPhotoHash(undefined);
      setAiPhotoResult(null);
      setAiCatSuggestion(null);
      setAiDupHint(null);
    } catch (err) {
      setFeedback({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : lang === 'hi'
              ? 'शिकायत दर्ज करने में त्रुटि हुई। कृपया पुनः प्रयास करें।'
              : 'Could not complete submission. Please try again.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleInitialSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (!description.trim()) {
      setFeedback({
        type: 'error',
        message:
          lang === 'hi'
            ? 'कृपया समस्या का संक्षिप्त विवरण लिखें।'
            : 'Please enter a short description.',
      });
      return;
    }

    if (isOnline) {
      const matches = findDuplicateCandidates(
        waterPointId,
        category,
        description,
        state.complaints,
        currentTime
      );
      if (matches.length > 0) {
        setDupCandidates(matches);
        setShowDupPrompt(true);
        setAiLoadingDup(true);
        setAiDupNotice(null);
        runAiDuplicateHint(
          description,
          matches.map((m) => ({
            id: m.complaint.id,
            category: m.complaint.category,
            description: m.complaint.description,
          }))
        )
          .then((aiRes) => {
            setAiLoadingDup(false);
            if (aiRes.ok) {
              setAiDupHint(aiRes.data);
            } else {
              setAiDupNotice(aiRes.notice);
            }
          })
          .catch(() => setAiLoadingDup(false));
        return;
      }
    }

    await finalizeSubmit();
  };

  const handleSupportExisting = (complaintId: string) => {
    const res = supportExistingComplaint(complaintId, description);
    if (!res.ok) {
      setFeedback({ type: 'error', message: res.error });
      return;
    }
    setShowDupPrompt(false);
    setDescription('');
    setFeedback({
      type: 'success',
      message: `Supported ${complaintId}. Report count increased & Admin notified.`,
      wpId: waterPointId,
    });
  };

  const handleVoiceSubmit = async (draft: {
    waterPointId: string;
    category: ComplaintCategory;
    description: string;
  }) => {
    if (!draft.description.trim()) {
      return {
        outcome: 'error' as const,
        message:
          lang === 'hi'
            ? 'कृपया पहले समस्या बोलकर बताएं।'
            : 'Please describe the problem first.',
      };
    }

    if (isOnline) {
      const matches = findDuplicateCandidates(
        draft.waterPointId,
        draft.category,
        draft.description,
        state.complaints,
        currentTime
      );
      if (matches.length > 0) {
        setDupCandidates(matches);
        setShowDupPrompt(true);
        return {
          outcome: 'duplicate_found' as const,
          message: `Similar complaint ${matches[0].complaint.id} already exists.`,
          duplicate: matches[0].complaint,
        };
      }
    }

    const submissionId = `sub-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const res = await submitComplaint({
      submissionId,
      waterPointId: draft.waterPointId,
      category: draft.category,
      description: draft.description,
      photoDataUrl,
      photoHash,
      gps,
    });

    setShowDupPrompt(false);
    setDescription('');
    setPhotoDataUrl(undefined);
    setPhotoHash(undefined);

    if (res.mode === 'offline') {
      const msg = `Saved Offline (Waiting to Sync) — ID: ${res.record.submissionId}`;
      setFeedback({ type: 'offline', message: msg });
      return { outcome: 'offline' as const, message: msg };
    }

    const msg = `${res.complaint.id} submitted (${res.complaint.status})`;
    setFeedback({
      type: 'success',
      message: msg,
      wpId: res.complaint.waterPointId,
    });
    return { outcome: 'submitted' as const, message: msg };
  };

  const handleVoiceSupportDuplicate = async (complaintId: string, note: string) => {
    const res = supportExistingComplaint(complaintId, note || description);
    if (!res.ok) {
      setFeedback({ type: 'error', message: res.error });
      return { ok: false, message: res.error };
    }
    setShowDupPrompt(false);
    setDescription('');
    const msg = `Supported ${complaintId}. Report count increased & Admin notified.`;
    setFeedback({ type: 'success', message: msg, wpId: waterPointId });
    return { ok: true, message: msg };
  };

  const handleVoiceSubmitSeparate = async (draft: {
    waterPointId: string;
    category: ComplaintCategory;
    description: string;
  }) => {
    const submissionId = `sub-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const res = await submitComplaint({
      submissionId,
      waterPointId: draft.waterPointId,
      category: draft.category,
      description: draft.description,
      photoDataUrl,
      photoHash,
      gps,
    });
    setShowDupPrompt(false);
    setDescription('');
    if (res.mode === 'offline') {
      const msg = `Saved Offline — ID: ${res.record.submissionId}`;
      setFeedback({ type: 'offline', message: msg });
      return { ok: true, message: msg };
    }
    const msg = `${res.complaint.id} submitted (${res.complaint.status})`;
    setFeedback({
      type: 'success',
      message: msg,
      wpId: res.complaint.waterPointId,
    });
    return { ok: true, message: msg };
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            {t(lang, 'reportProblem')}
          </h1>
          <p className="text-sm text-slate-600">
            {currentUser.role === 'volunteer'
              ? lang === 'hi'
                ? 'जल मित्र मोड: ग्रामीण की ओर से आसान शिकायत दर्ज करें।'
                : 'Jal Mitra Mode: Filing on behalf of a villager.'
              : lang === 'hi'
                ? 'जल स्रोत चुनें, समस्या बताएं और भेजें।'
                : 'Select water point, pick problem type, and submit.'}
          </p>
        </div>

        {!isOnline && (
          <div className="inline-flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900">
            <WifiOff className="h-4 w-4" />
            <span>{t(lang, 'offlineMode')}</span>
          </div>
        )}
      </div>

      {/* Villager Voice Assistant — Strictly for Community Member Villagers Only */}
      {currentUser.role === 'community' && (
        <VillagerVoiceAssistant
          lang={lang}
          isOnline={isOnline}
          waterPoints={state.waterPoints}
          waterPointId={waterPointId}
          category={category}
          description={description}
          duplicateCandidate={dupCandidates[0]?.complaint || null}
          onUpdateDraft={(patch) => {
            if (patch.waterPointId) setWaterPointId(patch.waterPointId);
            if (patch.category) setCategory(patch.category);
            if (patch.description !== undefined) setDescription(patch.description);
          }}
          onVoiceSubmit={handleVoiceSubmit}
          onVoiceSupportDuplicate={handleVoiceSupportDuplicate}
          onVoiceSubmitSeparate={handleVoiceSubmitSeparate}
        />
      )}

      {feedback && (
        <div
          className={`rounded-xl border p-4 flex flex-wrap items-center justify-between gap-3 ${
            feedback.type === 'error'
              ? 'border-red-200 bg-red-50 text-red-900'
              : feedback.type === 'offline'
                ? 'border-amber-200 bg-amber-50 text-amber-950'
                : 'border-emerald-200 bg-emerald-50 text-emerald-950'
          }`}
        >
          <div className="flex items-center gap-2 text-sm font-semibold">
            <CheckCircle2 className="h-5 w-5 shrink-0" />
            <span>{feedback.message}</span>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {feedback.type !== 'error' && (
              <button
                type="button"
                onClick={() => onNavigate('#/queue')}
                className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
              >
                {lang === 'hi' ? 'मेरी रिपोर्ट देखें →' : 'View in My Reports →'}
              </button>
            )}
            {feedback.wpId && (
              <button
                type="button"
                onClick={() => onNavigate(`#/wp/${feedback.wpId}`)}
                className="text-xs font-semibold underline"
              >
                View {feedback.wpId} →
              </button>
            )}
          </div>
        </div>
      )}

      {/* Duplicate Detection Prompt */}
      {showDupPrompt && dupCandidates.length > 0 && (
        <div className="rounded-xl border-2 border-amber-400 bg-amber-50/70 p-5 space-y-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                {t(lang, 'duplicateDetectedTitle')}
              </h2>
              <p className="text-xs text-slate-700 mt-0.5">
                {lang === 'hi'
                  ? 'मौजूदा शिकायत का समर्थन करने से रिपोर्ट संख्या बढ़ती है और अलग काम नहीं बनता।'
                  : 'Supporting an existing report adds urgency without creating a duplicate repair task.'}
              </p>
            </div>
          </div>

          {aiLoadingDup && (
            <p className="text-xs text-slate-600">Checking AI similarity hint...</p>
          )}
          {aiDupHint && (
            <div className="rounded-lg border border-blue-200 bg-white p-3 text-xs text-slate-700">
              <strong className="text-[#1565C0]">{t(lang, 'aiSuggestionBadge')}:</strong>{' '}
              {aiDupHint.reason}
            </div>
          )}
          {aiDupNotice && <p className="text-xs text-amber-800">{aiDupNotice}</p>}

          <div className="space-y-2.5">
            {dupCandidates.slice(0, 2).map(({ complaint }) => {
              const prio = priorityMap[complaint.waterPointId]?.effectiveLevel || 'MEDIUM';
              const alreadySupported =
                complaint.createdByUserId === currentUser.id ||
                state.supportingReports.some(
                  (sr) => sr.complaintId === complaint.id && sr.userId === currentUser.id
                );

              return (
                <div
                  key={complaint.id}
                  className="rounded-xl border border-slate-200 bg-white p-4 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono-tabular font-bold text-slate-900">
                        {complaint.id}
                      </span>
                      <WorkflowStatusTag status={complaint.status} lang={lang} />
                      <PriorityBadge level={prio} lang={lang} />
                    </div>
                    <span className="font-mono-tabular text-slate-500">
                      {complaint.independentReportCount} report(s)
                    </span>
                  </div>
                  <p className="text-sm text-slate-800">{complaint.description}</p>
                  <button
                    type="button"
                    disabled={alreadySupported}
                    onClick={() => handleSupportExisting(complaint.id)}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 min-h-[40px] text-xs font-semibold text-white ${
                      alreadySupported
                        ? 'bg-slate-400 cursor-not-allowed'
                        : 'bg-[#1565C0] hover:bg-[#0D47A1]'
                    }`}
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    <span>
                      {alreadySupported
                        ? 'Already Reported / Supported'
                        : t(lang, 'supportExisting')}
                    </span>
                  </button>
                </div>
              );
            })}
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-amber-200">
            <button
              type="button"
              onClick={() => setShowDupPrompt(false)}
              className="text-xs font-medium text-slate-600 hover:underline"
            >
              Edit complaint
            </button>
            <button
              type="button"
              onClick={() => void finalizeSubmit()}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100"
            >
              {t(lang, 'submitSeparate')}
            </button>
          </div>
        </div>
      )}

      {/* Simplified 3-Step Form */}
      <form
        onSubmit={(e) => void handleInitialSubmit(e)}
        className="rounded-2xl border border-slate-200 bg-white p-6 space-y-6 shadow-xs"
      >
        {currentUser.role === 'volunteer' && (
          <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-4 space-y-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#0D47A1]">
              <UserPlus className="h-4 w-4" />
              <span>{t(lang, 'filedOnBehalf')}</span>
            </div>
            <input
              value={villagerName}
              onChange={(e) => setVillagerName(e.target.value)}
              placeholder={
                lang === 'hi'
                  ? 'ग्रामीण का नाम लिखें (जैसे: रामप्रसाद)'
                  : 'Enter villager name (e.g. Ram Prasad)'
              }
              className="w-full rounded-lg border border-blue-300 bg-white px-3 py-2 text-sm min-h-[42px]"
            />
          </div>
        )}

        {/* Step 1: Water Point */}
        <div>
          <label className="block text-sm font-bold text-slate-900 mb-1.5">
            1. {t(lang, 'selectWaterPoint')}
          </label>
          <select
            value={waterPointId}
            onChange={(e) => setWaterPointId(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-900"
          >
            {state.waterPoints.map((wp) => (
              <option key={wp.id} value={wp.id}>
                {wp.id} — {lang === 'hi' ? wp.nameHi : wp.name} ({wp.ward})
              </option>
            ))}
          </select>
        </div>

        {/* Step 2: Category Grid */}
        <div>
          <label className="block text-sm font-bold text-slate-900 mb-2">
            2. {t(lang, 'selectCategory')}
          </label>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {CATEGORY_CARDS.map(({ cat, icon: Icon }) => {
              const selected = category === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`flex flex-col items-center justify-center gap-1.5 rounded-xl border p-3 text-center transition-colors min-h-[82px] ${
                    selected
                      ? 'border-[#1565C0] bg-blue-50 text-[#0D47A1] font-semibold shadow-2xs'
                      : 'border-slate-200 bg-slate-50/50 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Icon
                    className={`h-5 w-5 ${selected ? 'text-[#1565C0]' : 'text-slate-500'}`}
                  />
                  <span className="text-xs leading-tight">
                    {CATEGORY_LABELS[cat][lang]}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Step 3: Description */}
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
            <label className="text-sm font-bold text-slate-900">
              3. {t(lang, 'descriptionLabel')}
            </label>
            <button
              type="button"
              onClick={() => void handleSuggestCategory()}
              disabled={aiLoadingCat}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#1565C0] hover:text-[#0D47A1] min-h-[36px]"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>{aiLoadingCat ? 'Checking...' : t(lang, 'aiAutoSuggest')}</span>
            </button>
          </div>
          <textarea
            required
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={
              lang === 'hi'
                ? 'उदा. हैंडपंप का हत्था टूट गया है और पानी नहीं आ रहा...'
                : 'e.g. Pump handle broken and no water coming out since morning...'
            }
            className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm"
          />

          {aiCatSuggestion && (
            <div className="mt-2 rounded-lg border border-blue-200 bg-blue-50/70 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span>
                <strong>{t(lang, 'aiSuggestionBadge')}:</strong>{' '}
                {aiCatSuggestion.suggestedCategory} — {aiCatSuggestion.reasoning}
              </span>
              <button
                type="button"
                onClick={() => setCategory(aiCatSuggestion.suggestedCategory)}
                className="rounded bg-[#1565C0] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0D47A1]"
              >
                Use
              </button>
            </div>
          )}
          {aiCatNotice && <p className="mt-1.5 text-xs text-amber-800">{aiCatNotice}</p>}
        </div>

        {/* Optional Photo & GPS (Clean & Compact) */}
        <div className="pt-2 border-t border-slate-100 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <label className="cursor-pointer inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 min-h-[42px] text-xs font-semibold text-slate-800 hover:bg-slate-50">
                <Camera className="h-4 w-4 text-[#1565C0]" />
                <span>{lang === 'hi' ? 'फ़ोटो जोड़ें (वैकल्पिक)' : 'Add Photo (Optional)'}</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => void handleFileChange(e)}
                  className="hidden"
                />
              </label>

              <button
                type="button"
                onClick={handleCaptureGps}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 min-h-[42px] text-xs font-semibold text-slate-800 hover:bg-slate-50"
              >
                <LocateFixed className="h-3.5 w-3.5 text-[#1565C0]" />
                <span>{lang === 'hi' ? 'GPS जोड़ें' : 'Add GPS'}</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowAdvancedEvidence((v) => !v)}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800"
            >
              <span>{lang === 'hi' ? 'डेमो साक्ष्य विकल्प' : 'Demo Evidence Tools'}</span>
              {showAdvancedEvidence ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </button>
          </div>

          {showAdvancedEvidence && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void handleUseDemoPhoto()}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                Use Sample Pump Photo
              </button>
              {selectedWp && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setGps({
                        lat: Number((selectedWp.lat + 0.0001).toFixed(6)),
                        lng: Number((selectedWp.lng + 0.0001).toFixed(6)),
                      });
                      setGpsStatus('Demo nearby GPS attached.');
                    }}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                  >
                    Demo Nearby GPS
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setGps({
                        lat: Number((selectedWp.lat + 0.006).toFixed(6)),
                        lng: Number((selectedWp.lng + 0.006).toFixed(6)),
                      });
                      setGpsStatus('Demo distant GPS set (triggers Admin review flag).');
                    }}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                  >
                    Test Distant GPS Flag
                  </button>
                </>
              )}
            </div>
          )}

          {(gpsStatus || gps) && (
            <p className="font-mono-tabular text-xs text-slate-600">
              {gps ? `${gps.lat}, ${gps.lng}` : ''}{' '}
              {gpsDistance !== null ? `(${gpsDistance}m from ${waterPointId})` : ''} {gpsStatus}
            </p>
          )}

          {hashMatchWarning && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 flex items-start gap-2">
              <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
              <span>
                Repeated photo hash matches <strong>{hashMatchWarning}</strong>. Routed to Admin
                review (never auto-rejected).
              </span>
            </div>
          )}

          {(photoDataUrl || aiLoadingPhoto || aiPhotoResult || aiPhotoNotice) && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              {photoDataUrl && (
                <img
                  src={photoDataUrl}
                  alt="Complaint preview"
                  className="h-32 w-full rounded-lg border border-slate-200 object-cover"
                />
              )}
              {aiLoadingPhoto ? (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
                  Running advisory AI photo inspection...
                </div>
              ) : aiPhotoResult ? (
                <div className="rounded-lg border border-blue-100 bg-blue-50/50 p-3 space-y-1 text-xs">
                  <p className="font-semibold text-[#1565C0]">{t(lang, 'aiSuggestionBadge')}</p>
                  <p>
                    Water point: <strong className="uppercase">{aiPhotoResult.looksLikeWaterPoint}</strong> · Matches:{' '}
                    <strong className="uppercase">{aiPhotoResult.matchesDescription}</strong>
                  </p>
                  <p className="text-slate-600">{aiPhotoResult.note}</p>
                </div>
              ) : aiPhotoNotice ? (
                <p className="text-xs text-amber-800">{aiPhotoNotice}</p>
              ) : null}
            </div>
          )}
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={submitting}
            className={`inline-flex items-center justify-center gap-2 rounded-xl px-6 py-3 min-h-[46px] w-full sm:w-auto text-sm font-bold text-white transition-colors ${
              justSubmitted
                ? 'bg-emerald-600 hover:bg-emerald-700'
                : 'bg-orange-500 hover:bg-orange-600 disabled:opacity-60'
            }`}
          >
            {justSubmitted ? (
              <CheckCircle2 className="h-4 w-4" />
            ) : (
              <Send className="h-4 w-4" />
            )}
            <span>
              {submitting
                ? lang === 'hi'
                  ? 'दर्ज हो रहा है...'
                  : 'Submitting...'
                : justSubmitted
                  ? lang === 'hi'
                    ? '✓ शिकायत दर्ज हो गई!'
                    : '✓ Submitted!'
                  : !isOnline
                    ? 'Save Offline (IndexedDB)'
                    : t(lang, 'submitComplaint')}
            </span>
          </button>
        </div>
      </form>

      {offlineQueue.length > 0 && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-sm font-bold text-slate-900">
              Offline Queue ({offlineQueue.length})
            </h2>
            {isOnline && (
              <button
                onClick={() => void syncOfflineQueue()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#1565C0] px-3 py-2 min-h-[38px] text-xs font-semibold text-white hover:bg-[#0D47A1]"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>{t(lang, 'retrySync')}</span>
              </button>
            )}
          </div>
          <div className="divide-y divide-slate-100">
            {offlineQueue.map((item) => (
              <div
                key={item.submissionId}
                className="py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <span>
                  <strong className="font-mono-tabular">{item.payload.waterPointId}</strong> ·{' '}
                  {item.payload.description}
                </span>
                <span className="font-semibold text-slate-700">{item.syncState}</span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
