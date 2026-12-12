import React, { useMemo, useState } from 'react';
import { AlertTriangle, FlaskConical, Info, Plus } from 'lucide-react';
import { useJalMitra } from '../context/JalMitraContext';
import { WaterQualityStatus } from '../types/jalmitra';
import { formatShortDate, QualityStatusTag } from '../components/StatusVisuals';
import { getWaterPointQualityPendingInfo } from '../utils/priorityEngine';

interface QualityPageProps {
  onNavigate: (hash: string) => void;
}

export const QualityPage: React.FC<QualityPageProps> = ({ onNavigate }) => {
  const { state, currentUser, currentTime, portalAuthenticated, addQualityRecord } =
    useJalMitra();
  const lang = state.language;

  const canVerify =
    portalAuthenticated &&
    (currentUser.role === 'admin' || Boolean(currentUser.canVerifyWaterQuality));

  const [showForm, setShowForm] = useState(false);
  const [wpId, setWpId] = useState('HP-010');
  const [pH, setPh] = useState('7.2');
  const [tds, setTds] = useState('340');
  const [turbidity, setTurbidity] = useState('1.8');
  const [fluoride, setFluoride] = useState('0.7');
  const [bacterialResult, setBacterialResult] = useState<'Pass' | 'Fail' | 'Pending'>('Pass');
  const [method, setMethod] = useState('FTK Field Kit + H2S Vial');
  const [status, setStatus] = useState<WaterQualityStatus>(
    canVerify ? 'Verified Test Result' : 'Community Quality Concern'
  );
  const [notes, setNotes] = useState('');
  const [formMsg, setFormMsg] = useState<string | null>(null);

  const sortedRecords = useMemo(
    () => [...state.qualityRecords].sort((a, b) => b.date - a.date),
    [state.qualityRecords]
  );

  const pendingQualityItems = useMemo(
    () =>
      state.waterPoints
        .map((wp) => ({
          wp,
          ...getWaterPointQualityPendingInfo(wp.id, state.qualityRecords, currentTime),
        }))
        .filter((item) => item.pending),
    [state.waterPoints, state.qualityRecords, currentTime]
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = addQualityRecord({
      waterPointId: wpId,
      pH: canVerify && pH ? Number(pH) : undefined,
      tds: canVerify && tds ? Number(tds) : undefined,
      turbidity: canVerify && turbidity ? Number(turbidity) : undefined,
      fluoride: canVerify && fluoride ? Number(fluoride) : undefined,
      bacterialResult: canVerify ? bacterialResult : undefined,
      method: canVerify ? method : 'Community Observation',
      status: canVerify ? status : 'Community Quality Concern',
      notes,
    });

    if (!res.ok) {
      setFormMsg(res.error);
      return;
    }

    setShowForm(false);
    setNotes('');
    setFormMsg('Water quality entry saved.');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            {lang === 'hi' ? 'जल गुणवत्ता निगरानी' : 'Water Quality Monitoring'}
          </h1>
          <p className="text-sm text-slate-600">
            {!portalAuthenticated
              ? 'Read-only view. Sign in at Portal Login to submit quality concerns or PHED verified tests.'
              : canVerify
                ? 'Authorized Tester / Admin access: You can enter verified lab/field test results.'
                : 'Community / Volunteer / BWMU view: You can log a Community Quality Concern (only PHED/Admin can submit verified results).'}
          </p>
        </div>

        {!portalAuthenticated ? (
          <button
            onClick={() => onNavigate('#/login')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#1565C0] px-4 py-2.5 min-h-[42px] text-xs font-semibold text-white hover:bg-[#0D47A1] whitespace-nowrap self-start"
          >
            <span>{lang === 'hi' ? 'लॉग इन करें' : 'Sign In to Add Entry'}</span>
          </button>
        ) : (
          <button
            onClick={() => {
              setStatus(canVerify ? 'Verified Test Result' : 'Community Quality Concern');
              setShowForm((v) => !v);
              setFormMsg(null);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-orange-500 px-4 py-2.5 min-h-[42px] text-xs font-semibold text-white hover:bg-orange-600 whitespace-nowrap self-start"
          >
            <Plus className="h-4 w-4" />
            <span>
              {canVerify
                ? lang === 'hi'
                  ? 'सत्यापित परीक्षण जोड़ें'
                  : 'Add Verified Quality Test'
                : lang === 'hi'
                  ? 'गुणवत्ता चिंता दर्ज करें'
                  : 'Log Community Quality Concern'}
            </span>
          </button>
        )}
      </div>

      {/* Pending / Due Quality Tests Summary */}
      {pendingQualityItems.length > 0 && (
        <section className="rounded-xl border border-amber-300 bg-amber-50/70 p-4 space-y-3">
          <div className="flex items-center gap-2 text-amber-950">
            <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0" />
            <h2 className="font-display text-sm font-bold">
              {lang === 'hi'
                ? `लंबित / शेष जल गुणवत्ता परीक्षण (${pendingQualityItems.length})`
                : `Water Quality Tests Pending / Due (${pendingQualityItems.length})`}
            </h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {pendingQualityItems.map((item) => (
              <div
                key={item.wp.id}
                className="rounded-lg border border-amber-200 bg-white p-3 flex items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <button
                    onClick={() => onNavigate(`#/wp/${item.wp.id}`)}
                    className="font-mono-tabular font-bold text-[#1565C0] hover:underline"
                  >
                    {item.wp.id} · {lang === 'hi' ? item.wp.nameHi : item.wp.name}
                  </button>
                  <p className="text-[11px] text-slate-600 mt-0.5 truncate">
                    {lang === 'hi' ? item.reasonHi : item.reason}
                  </p>
                </div>
                {portalAuthenticated ? (
                  <button
                    onClick={() => {
                      setWpId(item.wp.id);
                      setStatus(
                        canVerify ? 'Verified Test Result' : 'Community Quality Concern'
                      );
                      setShowForm(true);
                      setFormMsg(null);
                    }}
                    className="shrink-0 rounded border border-blue-200 bg-blue-50 px-3 py-1.5 min-h-[34px] text-[11px] font-semibold text-[#1565C0] hover:bg-blue-100"
                  >
                    {canVerify ? 'Log Test' : 'Report'}
                  </button>
                ) : (
                  <QualityStatusTag status={item.latestStatus} lang={lang} />
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Disclaimer about sample thresholds */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 flex items-start gap-3 text-xs text-slate-600">
        <Info className="h-4 w-4 text-[#1565C0] shrink-0 mt-0.5" />
        <p>
          <strong>Demo Sample Thresholds (Not Regulatory Claims):</strong> For this prototype,
          serious fail flags trigger if Bacterial = Fail, Fluoride &gt; 1.5 mg/L, Turbidity
          &gt; 10 NTU, or pH outside 6.0–9.0. A community complaint or photo alone only
          creates a <em>Community Quality Concern</em>, never a verified test result.
        </p>
      </div>

      {formMsg && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-900">
          {formMsg}
        </div>
      )}

      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="rounded-xl border border-slate-200 bg-white p-5 space-y-4"
        >
          <h2 className="font-display text-base font-bold text-slate-900">
            {canVerify ? 'Record Water Quality Test' : 'Log Community Quality Concern'}
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Water Point
              </label>
              <select
                value={wpId}
                onChange={(e) => setWpId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                {state.waterPoints.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.id} — {lang === 'hi' ? w.nameHi : w.name}
                  </option>
                ))}
              </select>
            </div>

            {canVerify && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Test Method
                </label>
                <input
                  value={method}
                  onChange={(e) => setMethod(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            )}
          </div>

          {canVerify && (
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">pH</label>
                <input
                  type="number"
                  step="0.1"
                  value={pH}
                  onChange={(e) => setPh(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  TDS (mg/L)
                </label>
                <input
                  type="number"
                  value={tds}
                  onChange={(e) => setTds(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Turbidity (NTU)
                </label>
                <input
                  type="number"
                  step="0.1"
                  value={turbidity}
                  onChange={(e) => setTurbidity(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Fluoride (mg/L)
                </label>
                <input
                  type="number"
                  step="0.1"
                  value={fluoride}
                  onChange={(e) => setFluoride(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Bacterial
                </label>
                <select
                  value={bacterialResult}
                  onChange={(e) =>
                    setBacterialResult(e.target.value as 'Pass' | 'Fail' | 'Pending')
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                >
                  <option value="Pass">Pass</option>
                  <option value="Fail">Fail</option>
                  <option value="Pending">Pending</option>
                </select>
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Observation / Notes
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Color, odor, taste, or field lab remarks..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 min-h-[40px] text-xs font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-lg bg-orange-500 px-4 py-2 min-h-[40px] text-xs font-semibold text-white hover:bg-orange-600"
            >
              Save Record
            </button>
          </div>
        </form>
      )}

      {/* Records Table */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Water Point</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">pH</th>
                <th className="py-3 px-4 text-right">TDS</th>
                <th className="py-3 px-4 text-right">Turb</th>
                <th className="py-3 px-4 text-right">Fluoride</th>
                <th className="py-3 px-4">Bacterial</th>
                <th className="py-3 px-4">Tester & Method</th>
                <th className="py-3 px-4 text-right">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {sortedRecords.map((q) => {
                const wp = state.waterPoints.find((w) => w.id === q.waterPointId);
                return (
                  <tr key={q.id} className="hover:bg-slate-50/80">
                    <td className="py-3 px-4">
                      <button
                        onClick={() => onNavigate(`#/wp/${q.waterPointId}`)}
                        className="font-mono-tabular font-semibold text-[#1565C0] hover:underline block"
                      >
                        {q.waterPointId}
                      </button>
                      <span className="text-slate-500">
                        {wp ? (lang === 'hi' ? wp.nameHi : wp.name) : ''}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <QualityStatusTag status={q.status} lang={lang} />
                    </td>
                    <td className="py-3 px-4 text-right font-mono-tabular">
                      {q.pH ?? '—'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-tabular">
                      {q.tds ?? '—'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-tabular">
                      {q.turbidity ?? '—'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-tabular">
                      {q.fluoride ?? '—'}
                    </td>
                    <td className="py-3 px-4 font-semibold">
                      {q.bacterialResult ? (
                        <span
                          className={
                            q.bacterialResult === 'Fail'
                              ? 'text-red-700'
                              : q.bacterialResult === 'Pass'
                                ? 'text-emerald-700'
                                : 'text-amber-700'
                          }
                        >
                          {q.bacterialResult}
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-800">{q.testerName}</div>
                      <div className="text-slate-500">{q.method}</div>
                      {q.notes && <div className="text-slate-600 mt-0.5">{q.notes}</div>}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-tabular text-slate-500 whitespace-nowrap">
                      {formatShortDate(q.date, lang)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {sortedRecords.length === 0 && (
          <div className="p-8 text-center text-sm text-slate-500 flex flex-col items-center gap-2">
            <FlaskConical className="h-6 w-6 text-slate-400" />
            <span>No water quality records logged yet.</span>
          </div>
        )}
      </div>
    </div>
  );
};
