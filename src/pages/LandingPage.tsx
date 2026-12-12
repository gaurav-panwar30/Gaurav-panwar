import React from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  Droplets,
  MapPin,
  ShieldCheck,
  UserCheck,
  Wrench,
} from 'lucide-react';
import { useJalMitra } from '../context/JalMitraContext';
import { t } from '../i18n/translations';
import { isComplaintActive } from '../utils/priorityEngine';

interface LandingPageProps {
  onNavigate: (hash: string) => void;
}

export const LandingPage: React.FC<LandingPageProps> = ({ onNavigate }) => {
  const { state, priorityMap } = useJalMitra();
  const lang = state.language;

  const workingCount = state.waterPoints.filter((w) => w.status === 'working').length;
  const openComplaintsCount = state.complaints.filter(isComplaintActive).length;
  const criticalPointsCount = Object.values(priorityMap).filter(
    (p) => p.effectiveLevel === 'CRITICAL'
  ).length;

  const steps = [
    {
      num: '01',
      icon: ClipboardList,
      title: lang === 'hi' ? 'रिपोर्ट करें (Report)' : 'Report Issue',
      desc:
        lang === 'hi'
          ? 'ग्रामीण या जल मित्र आवाज़, फोटो, श्रेणी और GPS के साथ समस्या दर्ज करते हैं — कम नेटवर्क व ऑफ़लाइन में भी।'
          : 'Villagers or volunteers submit issues by voice, category icons, optional photo, and GPS—even offline.',
    },
    {
      num: '02',
      icon: ShieldCheck,
      title: lang === 'hi' ? 'प्राथमिकता और डुप्लिकेट' : 'Prioritize & Deduplicate',
      desc:
        lang === 'hi'
          ? 'नियम-आधारित इंजन गंभीर मामलों को ऊपर लाता है और समान शिकायतों को जोड़ता है ताकि एक काम दो बार न बने।'
          : 'Rule-based priority ranks urgent sources first and links repeat reports to avoid duplicate repair tickets.',
    },
    {
      num: '03',
      icon: Wrench,
      title: lang === 'hi' ? 'मरम्मत और गुणवत्ता जांच' : 'Route & Repair',
      desc:
        lang === 'hi'
          ? 'प्रशासन समय सीमा के साथ विभाग (PHED/BWMU) को कार्य सौंपता है। तकनीशियन पुर्जों व फोटो के साथ रिपोर्ट जमा करते हैं।'
          : 'Admin assigns departments with target dates. Field workers accept, log replaced parts, and submit completion.',
    },
    {
      num: '04',
      icon: CheckCircle2,
      title: lang === 'hi' ? 'सामुदायिक सत्यापन' : 'Community Verify',
      desc:
        lang === 'hi'
          ? 'शिकायतकर्ता द्वारा "सुचारू काम कर रहा है" की पुष्टि के बाद ही शिकायत बंद होती है, अन्यथा पुनः खुलती है।'
          : 'Repairs close only after the villager or volunteer confirms it works. If it fails, history stays intact on reopen.',
    },
  ];

  return (
    <div className="space-y-8">
      {/* Hero Section — Clean Water Blue & Orange Accent + Preserved Village Lady Photo */}
      <section className="rounded-3xl border border-blue-100 bg-white overflow-hidden shadow-xs">
        <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-7 p-5 sm:p-10 flex flex-col justify-between gap-6 bg-gradient-to-br from-sky-50/70 via-white to-white">
            <div className="space-y-4">
              <div className="inline-flex items-center gap-2 text-xs font-bold tracking-wide text-[#1565C0]">
                <span className="inline-block h-2 w-2 rounded-full bg-orange-500" />
                <span>
                  {lang === 'hi'
                    ? 'जलदृष्टि · रामपुर ग्राम जल निगरानी मंच'
                    : 'JalDristhi · Rampur Village Water Monitoring Portal'}
                </span>
              </div>

              <h1 className="font-display text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-slate-900 leading-tight text-balance">
                {t(lang, 'tagline')}
              </h1>

              <p className="text-sm sm:text-base text-slate-600 leading-relaxed max-w-2xl">
                {lang === 'hi'
                  ? 'जलदृष्टि केवल शिकायतें इकट्ठा नहीं करता। यह सबसे गंभीर जल समस्याओं को प्राथमिकता देता है, दोहराई गई रिपोर्टों को जोड़ता है, विभागों को काम सौंपता है, और समुदाय द्वारा पुष्टि होने तक मरम्मत को ट्रैक करता है।'
                  : 'JalDristhi does not just collect complaints. It surfaces the most urgent rural water problems, links duplicate reports, routes repairs to departments, and tracks every fix until the community confirms it works.'}
              </p>
            </div>

            {/* Action Buttons: Water Blue Primary + Warm Orange CTA + Portal Login */}
            <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3 pt-1">
              <button
                onClick={() => onNavigate('#/map')}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#1565C0] px-5 py-3 min-h-[46px] text-sm font-bold text-white hover:bg-blue-800 transition-colors shadow-xs whitespace-nowrap"
              >
                <MapPin className="h-4 w-4" />
                <span>{t(lang, 'exploreMap')}</span>
              </button>

              <button
                onClick={() => onNavigate('#/report')}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-orange-500 px-5 py-3 min-h-[46px] text-sm font-bold text-white hover:bg-orange-600 transition-colors shadow-xs whitespace-nowrap"
              >
                <Droplets className="h-4 w-4" />
                <span>{t(lang, 'reportProblem')}</span>
              </button>

              <button
                onClick={() => onNavigate('#/login')}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-blue-200 bg-white px-5 py-3 min-h-[46px] text-sm font-bold text-[#1565C0] hover:bg-blue-50 transition-colors whitespace-nowrap"
              >
                <UserCheck className="h-4 w-4" />
                <span>{t(lang, 'demoLogin')}</span>
              </button>
            </div>
          </div>

          <div className="lg:col-span-5 relative min-h-[250px] lg:min-h-full bg-sky-100">
            <img
              src="/src/assets/images/hero_rampur_water_1797005923587.jpg"
              alt="Community hand pump and water standpost in Rampur village"
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0F4C81]/80 via-[#0F4C81]/15 to-transparent" />
            <div className="absolute bottom-4 left-4 right-4 text-white">
              <p className="text-xs font-semibold text-orange-300">
                {lang === 'hi'
                  ? 'डेमो डेटा — रामपुर क्लस्टर'
                  : 'DEMO DATA — Rampur Village Cluster'}
              </p>
              <p className="text-sm font-bold">
                {lang === 'hi'
                  ? `${state.waterPoints.length} पंजीकृत जल स्रोत · QR कोड और लाइव मानचित्र`
                  : `${state.waterPoints.length} registered water points with live map & QR pages`}
              </p>
            </div>
          </div>
        </div>

        {/* Live Store Summary Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 border-t border-blue-100 divide-y sm:divide-y-0 sm:divide-x divide-blue-100 bg-sky-50/40">
          <div className="p-4 sm:p-5">
            <p className="text-xs font-medium text-slate-600">
              {lang === 'hi' ? 'कुल जल स्रोत (डेमो)' : 'Water Points (Demo)'}
            </p>
            <p className="mt-1 font-mono-tabular text-2xl font-extrabold text-[#1565C0]">
              {state.waterPoints.length}
            </p>
          </div>
          <div className="p-4 sm:p-5">
            <p className="text-xs font-medium text-slate-600">
              {lang === 'hi' ? 'सुचारू चालू' : 'Working Points'}
            </p>
            <p className="mt-1 font-mono-tabular text-2xl font-extrabold text-emerald-700">
              {workingCount}
            </p>
          </div>
          <div className="p-4 sm:p-5">
            <p className="text-xs font-medium text-slate-600">
              {lang === 'hi' ? 'सक्रिय शिकायतें' : 'Active Complaints'}
            </p>
            <p className="mt-1 font-mono-tabular text-2xl font-extrabold text-orange-600">
              {openComplaintsCount}
            </p>
          </div>
          <div className="p-4 sm:p-5">
            <p className="text-xs font-medium text-slate-600">
              {lang === 'hi' ? 'अति गंभीर (Critical)' : 'Critical Priority Points'}
            </p>
            <p className="mt-1 font-mono-tabular text-2xl font-extrabold text-red-700">
              {criticalPointsCount}
            </p>
          </div>
        </div>
      </section>

      {/* How It Works — Rich Water Blue Section with Orange Step Icons (inspired by template) */}
      <section className="rounded-3xl bg-gradient-to-br from-[#0F4C81] via-[#1565C0] to-[#0284C7] p-5 sm:p-8 text-white space-y-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-white">
              {t(lang, 'howItWorks')}
            </h2>
            <p className="text-sm text-sky-100 mt-0.5">
              {lang === 'hi'
                ? 'शिकायत से सामुदायिक सत्यापन तक पारदर्शी प्रक्रिया'
                : 'Closed-loop rural water governance from field report to community sign-off'}
            </p>
          </div>
          <button
            onClick={() => onNavigate('#/wp/HP-004')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 hover:bg-white/25 px-3.5 py-2 text-xs sm:text-sm font-bold text-white transition-colors whitespace-nowrap"
          >
            <span>
              {lang === 'hi'
                ? 'HP-004 (Critical) देखें'
                : 'Inspect Critical Point HP-004'}
            </span>
            <ArrowRight className="h-4 w-4 text-orange-300" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {steps.map((step) => {
            const Icon = step.icon;
            return (
              <div
                key={step.num}
                className="rounded-2xl bg-white text-slate-900 p-5 space-y-3 shadow-xs border border-blue-100"
              >
                <div className="flex items-center justify-between">
                  <div className="flex h-11 w-11 items-center justify-center rounded-full bg-orange-500 text-white shadow-xs">
                    <Icon className="h-5 w-5" />
                  </div>
                  <span className="font-mono-tabular text-xs font-extrabold text-[#1565C0]">
                    STEP {step.num}
                  </span>
                </div>
                <h3 className="font-display text-base font-bold text-slate-900">
                  {step.title}
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">{step.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Prototype Disclaimer */}
      <footer className="rounded-2xl border border-blue-100 bg-white px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-slate-500">
        <p>
          {lang === 'hi'
            ? 'अस्वीकरण: जलदृष्टि हैकाथॉन प्रोटोटाइप केवल डेमो डेटा (रामपुर) का उपयोग करता है। कोई सरकारी एकीकरण या उत्पादन सुरक्षा दावा नहीं है।'
            : 'Prototype Notice: JalDristhi uses DEMO DATA for Rampur village. No government integration or production security claims.'}
        </p>
        <button
          onClick={() => onNavigate('#/map')}
          className="font-bold text-[#1565C0] hover:underline whitespace-nowrap text-left"
        >
          {t(lang, 'exploreMap')} →
        </button>
      </footer>
    </div>
  );
};
