import React, { useState } from 'react';
import {
  CheckCircle2,
  Cloud,
  CloudOff,
  Database,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogOut,
  RefreshCw,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { DEMO_USERS } from '../data/seedData';
import { useJalMitra } from '../context/JalMitraContext';
import { formatCloudErrorMessage } from '../services/firestoreSync';
import { UserAccount } from '../types/jalmitra';

interface LoginPageProps {
  onNavigate: (hash: string) => void;
  redirectMessage?: string;
}

const ROLE_BADGE: Record<UserAccount['role'], string> = {
  community: 'Community',
  volunteer: 'Volunteer',
  admin: 'Admin',
  authority: 'Authority',
};

export const LoginPage: React.FC<LoginPageProps> = ({ onNavigate, redirectMessage }) => {
  const {
    state,
    currentUser,
    portalAuthenticated,
    firebaseUser,
    cloudConnected,
    cloudSeeded,
    cloudBusy,
    cloudError,
    loginWithCredentials,
    logoutPortal,
    connectCloudDatabase,
    disconnectCloudDatabase,
    syncSeedToCloud,
  } = useJalMitra();
  const lang = state.language;

  const [selectedAccountId, setSelectedAccountId] = useState<string>(
    portalAuthenticated ? currentUser.id : 'u-admin'
  );
  const [loginId, setLoginId] = useState<string>(
    DEMO_USERS.find((u) => u.id === (portalAuthenticated ? currentUser.id : 'u-admin'))
      ?.loginId || 'admin@rampur'
  );
  const [password, setPassword] = useState<string>('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showCreds, setShowCreds] = useState(true);

  const handleSelectPreset = (u: UserAccount) => {
    setSelectedAccountId(u.id);
    setLoginId(u.loginId);
    setPassword('');
    setErrorMsg(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const res = loginWithCredentials(loginId, password);
    if (!res.ok) {
      setErrorMsg(res.error);
      return;
    }
    setPassword('');
    if (res.user.role === 'admin' || res.user.role === 'authority') {
      onNavigate('#/queue');
    } else {
      onNavigate('#/report');
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
            {lang === 'hi' ? 'जलदृष्टि पोर्टल लॉगिन' : 'JalDristhi Portal Login'}
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            {lang === 'hi'
              ? 'अपने पोर्टल (नागरिक, जल मित्र, एडमिन या विभाग) में पासवर्ड से लॉगिन करें।'
              : 'Sign in with your portal ID and password. Connect Cloud Database to sync complaints live across all portals.'}
          </p>
        </div>

        {portalAuthenticated && (
          <div className="inline-flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs">
            <UserCheck className="h-4 w-4 text-[#1565C0]" />
            <span className="font-semibold text-blue-950">
              {lang === 'hi' ? currentUser.nameHi : currentUser.name}
            </span>
            <button
              onClick={logoutPortal}
              className="ml-2 inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-white px-2.5 py-1 font-medium text-[#1565C0] hover:bg-blue-100"
            >
              <LogOut className="h-3 w-3" />
              <span>{lang === 'hi' ? 'लॉगआउट' : 'Sign Out'}</span>
            </button>
          </div>
        )}
      </div>

      {redirectMessage && !portalAuthenticated && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-950 flex items-center gap-2">
          <Lock className="h-4 w-4 shrink-0 text-amber-700" />
          <span>{redirectMessage}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Password-Protected Portal Login */}
        <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-6 space-y-5 shadow-xs">
          {/* Quick Portal Tabs */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-600">
              {lang === 'hi' ? '1. पोर्टल चुनें' : '1. Choose Portal'}
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {DEMO_USERS.map((u) => {
                const active = selectedAccountId === u.id;
                return (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => handleSelectPreset(u)}
                    className={`rounded-xl border px-3 py-2.5 min-h-[54px] text-left transition-colors ${
                      active
                        ? 'border-[#1565C0] bg-blue-50/90 text-blue-950'
                        : 'border-slate-200 bg-slate-50/60 text-slate-700 hover:border-blue-200 hover:bg-white'
                    }`}
                  >
                    <p className="text-xs font-bold truncate">
                      {lang === 'hi' ? u.nameHi : u.name}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {ROLE_BADGE[u.role]}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4 pt-2 border-t border-slate-100">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {lang === 'hi' ? 'पोर्टल आईडी (Login ID)' : 'Portal ID'}
              </label>
              <input
                type="text"
                required
                value={loginId}
                onChange={(e) => {
                  setLoginId(e.target.value);
                  setErrorMsg(null);
                }}
                placeholder="admin@rampur"
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 min-h-[44px] text-sm text-slate-900 focus:border-[#1565C0] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {lang === 'hi' ? 'पासवर्ड (Password)' : 'Password'}
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setErrorMsg(null);
                  }}
                  placeholder={lang === 'hi' ? 'पासवर्ड दर्ज करें' : 'Enter portal password'}
                  className="w-full rounded-xl border border-slate-300 bg-white pl-3.5 pr-10 py-2.5 min-h-[44px] text-sm text-slate-900 focus:border-[#1565C0] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1"
                  aria-label="Toggle password visibility"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {errorMsg && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-800">
                {errorMsg}
              </div>
            )}

            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-orange-500 px-5 py-3 min-h-[46px] text-sm font-bold text-white hover:bg-orange-600 transition-colors shadow-xs"
            >
              <KeyRound className="h-4 w-4" />
              <span>{lang === 'hi' ? 'पोर्टल में लॉगिन करें' : 'Sign In to Portal'}</span>
            </button>
          </form>
        </div>

        {/* Right: Cloud Database Connection & Credentials */}
        <div className="lg:col-span-5 space-y-5">
          {/* Cloud Database Card */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 shadow-xs">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div
                  className={`flex h-9 w-9 items-center justify-center rounded-lg ${
                    cloudConnected
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {cloudConnected ? (
                    <Cloud className="h-5 w-5" />
                  ) : (
                    <CloudOff className="h-5 w-5" />
                  )}
                </div>
                <div>
                  <h2 className="font-display text-sm font-bold text-slate-900">
                    {lang === 'hi' ? 'क्लाउड डेटाबेस (Firestore)' : 'Cloud Database Sync'}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {cloudConnected
                      ? `Connected: ${firebaseUser?.email}`
                      : 'Connect Google account to persist live in Firestore'}
                  </p>
                </div>
              </div>
              {cloudConnected && (
                <span className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                  <CheckCircle2 className="h-3 w-3" />
                  Live
                </span>
              )}
            </div>

            {cloudError && (
              <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 break-words">
                {formatCloudErrorMessage(cloudError)}
              </p>
            )}

            {!cloudConnected ? (
              <button
                type="button"
                disabled={cloudBusy}
                onClick={() => void connectCloudDatabase()}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-blue-200 bg-blue-50/50 px-4 py-2.5 min-h-[44px] text-xs font-bold text-[#1565C0] hover:bg-blue-50 disabled:opacity-60"
              >
                <Database className="h-4 w-4 text-[#1565C0]" />
                <span>
                  {cloudBusy
                    ? 'Connecting...'
                    : lang === 'hi'
                      ? 'Google से डेटाबेस कनेक्ट करें'
                      : 'Connect Cloud Database (Google Sign-In)'}
                </span>
              </button>
            ) : (
              <div className="space-y-2">
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={cloudBusy}
                    onClick={() => void syncSeedToCloud(!cloudSeeded)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-[#1565C0] hover:bg-blue-100 disabled:opacity-60"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${cloudBusy ? 'animate-spin' : ''}`} />
                    <span>
                      {cloudSeeded
                        ? 'Reset Cloud Sample Data'
                        : 'Upload Sample Village Data to Cloud'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void disconnectCloudDatabase()}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50"
                  >
                    Disconnect
                  </button>
                </div>
                <p className="text-[11px] text-slate-500">
                  {cloudSeeded
                    ? 'Cloud database is synced. Complaints filed from any portal appear live in Admin & Authority panels.'
                    : 'Click above once to save the 12 Rampur water points and sample records into Firestore.'}
                </p>
              </div>
            )}
          </div>

          {/* Demo Portal Passwords Reference */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[#1565C0]" />
                <h2 className="font-display text-sm font-bold text-slate-900">
                  {lang === 'hi' ? 'पोर्टल लॉगिन विवरण (डेमो)' : 'Portal Credentials'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowCreds((v) => !v)}
                className="text-xs font-medium text-[#1565C0] hover:underline"
              >
                {showCreds ? 'Hide' : 'Show'}
              </button>
            </div>

            {showCreds && (
              <div className="divide-y divide-slate-100 text-xs">
                {DEMO_USERS.map((u) => (
                  <div
                    key={u.id}
                    className="py-2 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 truncate">
                        {lang === 'hi' ? u.nameHi : u.name}
                      </p>
                      <p className="font-mono-tabular text-[11px] text-slate-500">
                        ID: <strong className="text-slate-700">{u.loginId}</strong> · Pass:{' '}
                        <strong className="text-slate-700">{u.password}</strong>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedAccountId(u.id);
                        setLoginId(u.loginId);
                        setPassword(u.password);
                        setErrorMsg(null);
                      }}
                      className="shrink-0 rounded border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      Fill
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
