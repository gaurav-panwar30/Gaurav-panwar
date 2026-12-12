import React, { useState } from 'react';
import {
  BarChart3,
  Bell,
  Clock,
  Cloud,
  CloudOff,
  Droplets,
  FilePlus2,
  FlaskConical,
  Home,
  ListChecks,
  LogIn,
  LogOut,
  MapPin,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { useJalMitra } from '../context/JalMitraContext';
import { t } from '../i18n/translations';
import { formatDateTime } from './StatusVisuals';

interface AppShellProps {
  routePath: string;
  onNavigate: (hash: string) => void;
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({
  routePath,
  onNavigate,
  children,
}) => {
  const {
    state,
    currentUser,
    portalAuthenticated,
    cloudConnected,
    isOnline,
    offlineQueue,
    syncBanner,
    currentTime,
    unreadNotificationCount,
    visibleNotifications,
    logoutPortal,
    setLanguage,
    setSimulateOffline,
    advanceClockDays,
    resetClock,
    resetDemoData,
    syncOfflineQueue,
    markNotificationRead,
    markAllNotificationsRead,
  } = useJalMitra();

  const lang = state.language;
  const [notifOpen, setNotifOpen] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);

  const pendingOfflineCount = offlineQueue.filter(
    (q) =>
      q.syncState === 'Waiting to Sync' ||
      q.syncState === 'Saved Offline' ||
      q.syncState === 'Sync Failed - Retry'
  ).length;

  const navItems = [
    { hash: '#/', label: t(lang, 'navHome'), icon: Home, show: true },
    { hash: '#/map', label: t(lang, 'navMap'), icon: MapPin, show: true },
    {
      hash: '#/report',
      label: t(lang, 'navReport'),
      icon: FilePlus2,
      show:
        !portalAuthenticated ||
        currentUser.role === 'community' ||
        currentUser.role === 'volunteer' ||
        currentUser.role === 'admin',
    },
    {
      hash: '#/queue',
      label:
        portalAuthenticated &&
        (currentUser.role === 'admin' || currentUser.role === 'authority')
          ? t(lang, 'navQueue')
          : t(lang, 'navMyReports'),
      icon: ListChecks,
      show: true,
    },
    {
      hash: '#/quality',
      label: t(lang, 'navQuality'),
      icon: FlaskConical,
      show: true,
    },
    {
      hash: '#/analytics',
      label: t(lang, 'navAnalytics'),
      icon: BarChart3,
      show:
        portalAuthenticated &&
        (currentUser.role === 'admin' || currentUser.role === 'authority'),
    },
    {
      hash: '#/login',
      label: t(lang, 'navLogin'),
      icon: LogIn,
      show: true,
    },
  ].filter((item) => item.show);

  const isActive = (hash: string) => {
    const clean = hash.replace('#', '');
    if (clean === '/') return routePath === '/' || routePath === '';
    return routePath.startsWith(clean);
  };

  return (
    <div className="min-h-screen bg-[#f4f8fd] text-slate-900 flex flex-col md:flex-row overflow-x-hidden">
      {/* Clean Desktop Sidebar */}
      <aside className="hidden md:flex md:w-60 md:flex-col md:fixed md:inset-y-0 bg-white border-r border-blue-100 z-30 shadow-2xs">
        <div className="flex items-center gap-2.5 px-5 py-4 border-b border-blue-50">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#1565C0] to-[#0284C7] text-white shadow-xs">
            <Droplets className="h-5 w-5" />
          </div>
          <div>
            <button
              onClick={() => onNavigate('#/')}
              className="font-display text-lg font-bold tracking-tight text-slate-900 text-left block"
            >
              {t(lang, 'appName')}
            </button>
            <p className="text-[11px] text-[#1565C0] font-medium">Rampur · Water Portal</p>
          </div>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.hash);
            return (
              <button
                key={item.hash}
                onClick={() => onNavigate(item.hash)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-blue-50 text-[#1565C0] border border-blue-200'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-orange-500' : ''}`} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Clean Active Portal Footer */}
        <div className="p-3.5 border-t border-slate-100 bg-slate-50/60">
          {portalAuthenticated ? (
            <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2">
              <div className="min-w-0">
                <p className="text-[11px] font-medium text-slate-400">
                  {lang === 'hi' ? 'सक्रिय पोर्टल' : 'Signed In Portal'}
                </p>
                <p className="text-sm font-bold text-slate-900 truncate mt-0.5">
                  {lang === 'hi' ? currentUser.nameHi : currentUser.name}
                </p>
                <p className="text-[11px] text-slate-500 truncate">
                  {lang === 'hi' ? currentUser.subtitleHi : currentUser.subtitle}
                </p>
              </div>
              <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100">
                <button
                  onClick={() => onNavigate('#/login')}
                  className="text-xs font-semibold text-[#1565C0] hover:text-blue-900"
                >
                  {lang === 'hi' ? 'बदलें' : 'Switch'}
                </button>
                <button
                  onClick={() => {
                    logoutPortal();
                    onNavigate('#/login');
                  }}
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-rose-700"
                >
                  <LogOut className="h-3 w-3" />
                  <span>{lang === 'hi' ? 'लॉगआउट' : 'Sign Out'}</span>
                </button>
              </div>
            </div>
          ) : (
            <button
              onClick={() => onNavigate('#/login')}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-orange-500 px-3 py-2.5 min-h-[42px] text-xs font-bold text-white hover:bg-orange-600 shadow-2xs"
            >
              <LogIn className="h-3.5 w-3.5" />
              <span>{t(lang, 'navLogin')}</span>
            </button>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 md:pl-60 flex flex-col min-h-screen pb-18 md:pb-0 min-w-0">
        {/* Streamlined Top Bar */}
        <header className="sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-blue-100 px-3.5 sm:px-6 py-2">
          <div className="max-w-7xl mx-auto flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <button
                onClick={() => onNavigate('#/')}
                className="md:hidden flex items-center gap-1.5 font-display text-base font-bold text-slate-900 whitespace-nowrap shrink-0 min-h-[38px]"
              >
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#1565C0] text-white">
                  <Droplets className="h-4 w-4" />
                </span>
                <span>{t(lang, 'appName')}</span>
              </button>

              <button
                onClick={() => onNavigate('#/login')}
                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] sm:text-xs font-semibold whitespace-nowrap ${
                  cloudConnected
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : 'border-blue-200 bg-blue-50/60 text-[#1565C0] hover:bg-blue-50'
                }`}
              >
                {cloudConnected ? (
                  <Cloud className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                ) : (
                  <CloudOff className="h-3.5 w-3.5 text-[#1565C0] shrink-0" />
                )}
                <span className="hidden xs:inline sm:inline">
                  {cloudConnected
                    ? lang === 'hi'
                      ? 'क्लाउड DB लाइव'
                      : 'Cloud DB Live'
                    : lang === 'hi'
                      ? 'क्लाउड DB'
                      : 'Cloud DB'}
                </span>
              </button>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              {pendingOfflineCount > 0 && isOnline && (
                <button
                  onClick={() => void syncOfflineQueue()}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-orange-500 text-white text-xs font-semibold hover:bg-orange-600 whitespace-nowrap"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>
                    {t(lang, 'retrySync')} ({pendingOfflineCount})
                  </span>
                </button>
              )}

              {/* Language Toggle */}
              <div className="flex items-center rounded-lg border border-slate-200 bg-slate-100 p-0.5">
                <button
                  onClick={() => setLanguage('en')}
                  className={`px-2 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    lang === 'en'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  EN
                </button>
                <button
                  onClick={() => setLanguage('hi')}
                  className={`px-2 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    lang === 'hi'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  हिंदी
                </button>
              </div>

              {/* Compact Demo Tools Popover */}
              <div className="relative">
                <button
                  onClick={() => {
                    setToolsOpen((v) => !v);
                    setNotifOpen(false);
                  }}
                  title="Demo Clock & Offline Controls"
                  className={`inline-flex items-center gap-1.5 h-9 px-2.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap ${
                    !isOnline || state.clockOffsetMs > 0
                      ? 'border-amber-300 bg-amber-50 text-amber-900'
                      : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                  }`}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">
                    {lang === 'hi' ? 'डेमो टूल' : 'Demo Controls'}
                  </span>
                </button>

                {toolsOpen && (
                  <div className="absolute right-0 mt-2 w-72 rounded-xl border border-slate-200 bg-white shadow-xl z-50 p-4 space-y-4">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-bold text-slate-900">
                        {lang === 'hi' ? 'डेमो नियंत्रण' : 'Demo Controls'}
                      </p>
                      <button
                        onClick={() => setToolsOpen(false)}
                        className="text-slate-400 hover:text-slate-700"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>

                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
                          <Clock className="h-3.5 w-3.5 text-[#1565C0]" />
                          {t(lang, 'demoClock')}
                        </span>
                        {state.clockOffsetMs > 0 && (
                          <button
                            onClick={resetClock}
                            className="text-[11px] text-[#1565C0] hover:underline"
                          >
                            {t(lang, 'resetClock')}
                          </button>
                        )}
                      </div>
                      <p className="font-mono-tabular text-xs text-slate-600">
                        {formatDateTime(currentTime, lang)}
                      </p>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          onClick={() => advanceClockDays(1)}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-800"
                        >
                          {t(lang, 'advance1Day')}
                        </button>
                        <button
                          onClick={() => advanceClockDays(3)}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-800"
                        >
                          {t(lang, 'advance3Days')}
                        </button>
                      </div>
                    </div>

                    <div className="pt-3 border-t border-slate-100 space-y-2">
                      <button
                        onClick={() => setSimulateOffline(!state.simulateOffline)}
                        className={`w-full flex items-center justify-between px-3 py-2 rounded-lg border text-xs font-medium ${
                          !isOnline
                            ? 'bg-amber-50 border-amber-300 text-amber-900'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <span className="inline-flex items-center gap-1.5">
                          {isOnline ? (
                            <Wifi className="h-3.5 w-3.5 text-emerald-600" />
                          ) : (
                            <WifiOff className="h-3.5 w-3.5 text-amber-700" />
                          )}
                          <span>{t(lang, 'simulateOffline')}</span>
                        </span>
                        <span>{isOnline ? 'OFF' : 'ON'}</span>
                      </button>

                      <button
                        onClick={() => {
                          void resetDemoData();
                          setToolsOpen(false);
                        }}
                        className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-xs font-semibold text-rose-800"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>{t(lang, 'resetDemoData')}</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Notifications */}
              <div className="relative">
                <button
                  onClick={() => {
                    setNotifOpen((v) => !v);
                    setToolsOpen(false);
                  }}
                  aria-label={t(lang, 'notifications')}
                  className="relative inline-flex items-center justify-center h-9 w-9 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700"
                >
                  <Bell className="h-4 w-4" />
                  {unreadNotificationCount > 0 && (
                    <span className="absolute -top-1 -right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-600 px-1 font-mono-tabular text-[10px] font-bold text-white">
                      {unreadNotificationCount}
                    </span>
                  )}
                </button>

                {notifOpen && (
                  <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-xl border border-slate-200 bg-white shadow-xl z-50 overflow-hidden">
                    <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 bg-slate-50">
                      <p className="text-sm font-semibold text-slate-900">
                        {t(lang, 'notifications')}
                      </p>
                      <div className="flex items-center gap-2">
                        {unreadNotificationCount > 0 && (
                          <button
                            onClick={markAllNotificationsRead}
                            className="text-xs font-medium text-[#1565C0] hover:text-blue-900"
                          >
                            {t(lang, 'markAllRead')}
                          </button>
                        )}
                        <button
                          onClick={() => setNotifOpen(false)}
                          className="p-1 text-slate-400 hover:text-slate-700"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    <div className="max-h-96 overflow-y-auto divide-y divide-slate-100">
                      {visibleNotifications.length === 0 ? (
                        <p className="p-6 text-center text-xs text-slate-500">
                          {t(lang, 'noNotifications')}
                        </p>
                      ) : (
                        visibleNotifications.map((n) => {
                          const unread = !n.readByUserIds.includes(currentUser.id);
                          return (
                            <div
                              key={n.id}
                              onClick={() => {
                                markNotificationRead(n.id);
                                if (n.waterPointId) {
                                  onNavigate(`#/wp/${n.waterPointId}`);
                                  setNotifOpen(false);
                                }
                              }}
                              className={`p-3.5 cursor-pointer transition-colors hover:bg-slate-50 ${
                                unread ? 'bg-blue-50/40' : 'bg-white'
                              }`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <p className="text-xs font-semibold text-slate-900">
                                  {lang === 'hi' ? n.titleHi : n.titleEn}
                                </p>
                                {unread && (
                                  <span className="shrink-0 text-[10px] font-bold text-orange-600">
                                    NEW
                                  </span>
                                )}
                              </div>
                              <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                                {lang === 'hi' ? n.bodyHi : n.bodyEn}
                              </p>
                              <p className="mt-1.5 font-mono-tabular text-[11px] text-slate-400">
                                {formatDateTime(n.createdAt, lang)}
                              </p>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {syncBanner && (
            <div className="max-w-7xl mx-auto mt-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-800">
              {syncBanner}
            </div>
          )}
        </header>

        <main className="flex-1 max-w-7xl w-full mx-auto px-3.5 sm:px-6 py-4 sm:py-6">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Nav */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur border-t border-blue-100 flex items-center justify-around h-16 px-1 shadow-lg">
        {navItems.slice(0, 5).map((item) => {
          const Icon = item.icon;
          const active = isActive(item.hash);
          return (
            <button
              key={item.hash}
              onClick={() => onNavigate(item.hash)}
              className={`flex flex-col items-center justify-center gap-0.5 px-2 py-1.5 rounded-xl text-[11px] font-semibold min-w-[58px] min-h-[46px] transition-colors ${
                active
                  ? 'text-[#1565C0] bg-blue-50/80'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <Icon className={`h-4 w-4 ${active ? 'text-orange-500' : ''}`} />
              <span className="truncate max-w-[66px]">{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
};
