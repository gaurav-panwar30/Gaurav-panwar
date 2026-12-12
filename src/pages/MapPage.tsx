import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import {
  MapPin,
  Plus,
  WifiOff,
  X,
} from 'lucide-react';
import { useJalMitra } from '../context/JalMitraContext';
import {
  t,
  WATER_POINT_STATUS_LABELS,
  WATER_POINT_TYPE_LABELS,
} from '../i18n/translations';
import { WaterPointStatus, WaterPointType } from '../types/jalmitra';
import { isComplaintActive } from '../utils/priorityEngine';
import { PriorityBadge, WaterPointStatusTag } from '../components/StatusVisuals';

interface MapPageProps {
  onNavigate: (hash: string) => void;
}

const STATUS_COLOR: Record<WaterPointStatus, string> = {
  working: '#16a34a',
  not_working: '#dc2626',
  under_maintenance: '#eab308',
  quality_concern: '#ea580c',
};

export const MapPage: React.FC<MapPageProps> = ({ onNavigate }) => {
  const { state, currentUser, priorityMap, isOnline, registerWaterPoint } = useJalMitra();
  const lang = state.language;

  const [statusFilter, setStatusFilter] = useState<'all' | WaterPointStatus>('all');
  const [registerMode, setRegisterMode] = useState(false);
  const [draftCoords, setDraftCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [wpName, setWpName] = useState('');
  const [wpNameHi, setWpNameHi] = useState('');
  const [wpType, setWpType] = useState<WaterPointType>('hand_pump');
  const [wpWard, setWpWard] = useState('Ward 2');
  const [wpLandmark, setWpLandmark] = useState('');
  const [wpAlt, setWpAlt] = useState<'unknown' | 'none' | 'available'>('unknown');
  const [wpPeople, setWpPeople] = useState('');

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);

  const canRegister = currentUser.role === 'admin' || currentUser.role === 'volunteer';

  const filteredWaterPoints = useMemo(() => {
    if (statusFilter === 'all') return state.waterPoints;
    return state.waterPoints.filter((w) => w.status === statusFilter);
  }, [state.waterPoints, statusFilter]);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [26.8502, 80.9504],
      zoom: 15,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    const layerGroup = L.layerGroup().addTo(map);
    mapInstanceRef.current = map;
    markersLayerRef.current = layerGroup;

    return () => {
      map.remove();
      mapInstanceRef.current = null;
      markersLayerRef.current = null;
    };
  }, []);

  // Click handler for registering new water point
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    const handleClick = (e: L.LeafletMouseEvent) => {
      if (!registerMode || !canRegister) return;
      setDraftCoords({
        lat: Number(e.latlng.lat.toFixed(6)),
        lng: Number(e.latlng.lng.toFixed(6)),
      });
    };

    map.on('click', handleClick);
    return () => {
      map.off('click', handleClick);
    };
  }, [registerMode, canRegister]);

  // Render markers whenever waterPoints, complaints, or filter changes
  useEffect(() => {
    const layer = markersLayerRef.current;
    const map = mapInstanceRef.current;
    if (!layer || !map) return;

    layer.clearLayers();

    for (const wp of filteredWaterPoints) {
      const color = STATUS_COLOR[wp.status];
      const openComplaints = state.complaints.filter(
        (c) => c.waterPointId === wp.id && isComplaintActive(c)
      ).length;
      const prio = priorityMap[wp.id]?.effectiveLevel || 'LOW';
      const labelName = lang === 'hi' ? wp.nameHi : wp.name;

      const icon = L.divIcon({
        className: 'jalmitra-marker',
        html: `<div style="width:26px;height:26px;border-radius:9999px;background:${color};border:3px solid #ffffff;box-shadow:0 2px 8px rgba(15,23,42,0.35);display:flex;align-items:center;justify-content:center;color:#fff;font-size:10px;font-weight:700;font-family:monospace;">${openComplaints > 0 ? openComplaints : ''}</div>`,
        iconSize: [26, 26],
        iconAnchor: [13, 13],
      });

      const marker = L.marker([wp.lat, wp.lng], { icon });

      const popupEl = document.createElement('div');
      popupEl.style.minWidth = '210px';
      popupEl.innerHTML = `
        <div style="font-size:11px;color:#64748b;font-family:monospace;font-weight:600;">${wp.id} · ${wp.ward}</div>
        <div style="font-size:14px;font-weight:700;color:#0f172a;margin:2px 0 6px;">${labelName}</div>
        <div style="font-size:12px;color:#334155;margin-bottom:3px;">Status: <strong>${WATER_POINT_STATUS_LABELS[wp.status][lang]}</strong></div>
        <div style="font-size:12px;color:#334155;margin-bottom:3px;">Open Complaints: <strong>${openComplaints}</strong></div>
        <div style="font-size:12px;color:#334155;margin-bottom:10px;">Priority: <strong>${prio}</strong></div>
        <div style="display:flex;gap:6px;">
          <button data-action="details" style="flex:1;background:#0f766e;color:#fff;border:none;border-radius:6px;padding:6px 10px;font-size:12px;font-weight:600;cursor:pointer;">
            ${lang === 'hi' ? 'विवरण देखें' : 'View Details'}
          </button>
          <button data-action="report" style="background:#f1f5f9;color:#0f172a;border:1px solid #cbd5e1;border-radius:6px;padding:6px 8px;font-size:12px;font-weight:600;cursor:pointer;">
            ${lang === 'hi' ? 'रिपोर्ट' : 'Report'}
          </button>
        </div>
      `;

      popupEl.querySelector('[data-action="details"]')?.addEventListener('click', () => {
        onNavigate(`#/wp/${wp.id}`);
      });
      popupEl.querySelector('[data-action="report"]')?.addEventListener('click', () => {
        onNavigate(`#/report?wp=${wp.id}`);
      });

      marker.bindPopup(popupEl);
      marker.addTo(layer);
    }
  }, [filteredWaterPoints, state.complaints, priorityMap, lang, onNavigate]);

  const handleCreateWaterPoint = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftCoords || !wpName.trim()) return;
    const created = registerWaterPoint({
      name: wpName,
      nameHi: wpNameHi || wpName,
      type: wpType,
      ward: wpWard,
      landmark: wpLandmark || 'Rampur',
      lat: draftCoords.lat,
      lng: draftCoords.lng,
      alternativeSource: wpAlt,
      peopleServed: wpPeople.trim() ? Number(wpPeople) : null,
    });
    setDraftCoords(null);
    setRegisterMode(false);
    setWpName('');
    setWpNameHi('');
    setWpLandmark('');
    setWpPeople('');
    onNavigate(`#/wp/${created.id}`);
  };

  return (
    <div className="space-y-5">
      {/* Header & Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            {lang === 'hi' ? 'रामपुर जल स्रोत मानचित्र' : 'Rampur Village Water-Point Map'}
          </h1>
          <p className="text-sm text-slate-600">
            {lang === 'hi'
              ? 'विवरण और QR कोड देखने के लिए किसी भी मार्कर पर क्लिक करें।'
              : 'Click any marker for status, open complaints, priority, and its shareable QR page.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canRegister && (
            <button
              onClick={() => {
                setRegisterMode((v) => !v);
                setDraftCoords(null);
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                registerMode
                  ? 'bg-slate-900 text-white'
                  : 'bg-teal-700 text-white hover:bg-teal-800'
              }`}
            >
              <Plus className="h-4 w-4" />
              <span>
                {registerMode
                  ? lang === 'hi'
                    ? 'नक्शे पर क्लिक करें (रद्द करें)'
                    : 'Click Map to Place (Cancel)'
                  : lang === 'hi'
                    ? 'नया जल स्रोत पंजीकृत करें'
                    : 'Register Water Point'}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Offline Tile Notice + Register Instruction */}
      {!isOnline && (
        <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-900">
          <WifiOff className="h-4 w-4 shrink-0" />
          <span>
            {lang === 'hi'
              ? 'ऑफ़लाइन मोड सक्रिय है: मानचित्र टाइल्स को नेटवर्क की आवश्यकता होती है, लेकिन नीचे सूचीबद्ध सभी जल स्रोत उपलब्ध हैं।'
              : 'Offline mode active: OpenStreetMap tiles require network connectivity, while all water-point records below remain cached.'}
          </span>
        </div>
      )}

      {registerMode && (
        <div className="rounded-lg border border-teal-200 bg-teal-50 px-4 py-2.5 text-xs font-semibold text-teal-900">
          {t(lang, 'registerWaterPoint')}
        </div>
      )}

      {/* Filter Bar & Legend */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {(
            [
              { id: 'all', label: lang === 'hi' ? 'सभी' : 'All' },
              { id: 'working', label: WATER_POINT_STATUS_LABELS.working[lang] },
              { id: 'not_working', label: WATER_POINT_STATUS_LABELS.not_working[lang] },
              {
                id: 'under_maintenance',
                label: WATER_POINT_STATUS_LABELS.under_maintenance[lang],
              },
              {
                id: 'quality_concern',
                label: WATER_POINT_STATUS_LABELS.quality_concern[lang],
              },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              onClick={() => setStatusFilter(f.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                statusFilter === f.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 px-1">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" />
            {WATER_POINT_STATUS_LABELS.working[lang]}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-red-600" />
            {WATER_POINT_STATUS_LABELS.not_working[lang]}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
            {WATER_POINT_STATUS_LABELS.under_maintenance[lang]}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-orange-600" />
            {WATER_POINT_STATUS_LABELS.quality_concern[lang]}
          </span>
        </div>
      </div>

      {/* Leaflet Map Canvas */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div
          ref={mapContainerRef}
          className={`h-[420px] sm:h-[480px] w-full z-10 ${
            registerMode ? 'cursor-crosshair' : ''
          }`}
        />
        <div className="border-t border-slate-200 bg-slate-50 px-4 py-2 text-[11px] text-slate-500 flex items-center justify-between">
          <span>
            {lang === 'hi'
              ? 'नोट: मानचित्र टाइल्स के लिए इंटरनेट आवश्यक है।'
              : 'Note: OpenStreetMap tiles require network access.'}
          </span>
          <span className="font-mono-tabular">
            {filteredWaterPoints.length} / {state.waterPoints.length}{' '}
            {lang === 'hi' ? 'जल स्रोत' : 'points shown'}
          </span>
        </div>
      </div>

      {/* Directory Grid of Water Points */}
      <div className="space-y-3">
        <h2 className="font-display text-lg font-bold text-slate-900">
          {lang === 'hi' ? 'पंजीकृत जल स्रोत सूची' : 'Registered Water Points'}
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredWaterPoints.map((wp) => {
            const assessment = priorityMap[wp.id];
            const openCount = state.complaints.filter(
              (c) => c.waterPointId === wp.id && isComplaintActive(c)
            ).length;

            return (
              <div
                key={wp.id}
                onClick={() => onNavigate(`#/wp/${wp.id}`)}
                className="cursor-pointer rounded-xl border border-slate-200 bg-white p-4 hover:border-teal-400 transition-colors flex flex-col justify-between gap-3"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono-tabular text-xs font-semibold text-slate-500">
                      {wp.id} · {wp.ward}
                    </span>
                    <PriorityBadge level={assessment.effectiveLevel} lang={lang} />
                  </div>
                  <h3 className="font-display text-base font-semibold text-slate-900">
                    {lang === 'hi' ? wp.nameHi : wp.name}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {WATER_POINT_TYPE_LABELS[wp.type][lang]} · {wp.landmark}
                  </p>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                  <WaterPointStatusTag status={wp.status} lang={lang} />
                  <span className="font-mono-tabular text-xs font-medium text-slate-600">
                    {openCount} {lang === 'hi' ? 'खुली शिकायतें' : 'open'}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Registration Modal */}
      {draftCoords && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <MapPin className="h-5 w-5 text-teal-700" />
                <h3 className="font-display text-lg font-bold text-slate-900">
                  {lang === 'hi' ? 'नया जल स्रोत पंजीकृत करें' : 'Register New Water Point'}
                </h3>
              </div>
              <button
                onClick={() => setDraftCoords(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreateWaterPoint} className="space-y-3">
              <p className="font-mono-tabular text-xs text-slate-500">
                GPS: {draftCoords.lat}, {draftCoords.lng}
              </p>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Name (English) *
                </label>
                <input
                  required
                  value={wpName}
                  onChange={(e) => setWpName(e.target.value)}
                  placeholder="e.g. West Lane Hand Pump"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  नाम (हिंदी)
                </label>
                <input
                  value={wpNameHi}
                  onChange={(e) => setWpNameHi(e.target.value)}
                  placeholder="उदा. पश्चिमी गली हैंडपंप"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Type
                  </label>
                  <select
                    value={wpType}
                    onChange={(e) => setWpType(e.target.value as WaterPointType)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                  >
                    <option value="hand_pump">{WATER_POINT_TYPE_LABELS.hand_pump[lang]}</option>
                    <option value="borewell">{WATER_POINT_TYPE_LABELS.borewell[lang]}</option>
                    <option value="public_well">{WATER_POINT_TYPE_LABELS.public_well[lang]}</option>
                    <option value="community_tap">{WATER_POINT_TYPE_LABELS.community_tap[lang]}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Ward
                  </label>
                  <input
                    value={wpWard}
                    onChange={(e) => setWpWard(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Landmark
                </label>
                <input
                  value={wpLandmark}
                  onChange={(e) => setWpLandmark(e.target.value)}
                  placeholder="Near primary school / temple"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Alternative Source
                  </label>
                  <select
                    value={wpAlt}
                    onChange={(e) =>
                      setWpAlt(e.target.value as 'unknown' | 'none' | 'available')
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                  >
                    <option value="unknown">Unknown</option>
                    <option value="none">None nearby</option>
                    <option value="available">Available nearby</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    People Served (optional)
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={wpPeople}
                    onChange={(e) => setWpPeople(e.target.value)}
                    placeholder="Unknown if blank"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setDraftCoords(null)}
                  className="px-4 py-2 rounded-lg border border-slate-200 text-sm font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-teal-700 text-sm font-semibold text-white hover:bg-teal-800"
                >
                  Save Water Point
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
