import React, { useEffect, useState } from 'react';
import { JalMitraProvider, useJalMitra } from './context/JalMitraContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AppShell } from './components/AppShell';
import { LandingPage } from './pages/LandingPage';
import { MapPage } from './pages/MapPage';
import { WaterPointPage } from './pages/WaterPointPage';
import { ReportPage } from './pages/ReportPage';
import { QueuePage } from './pages/QueuePage';
import { QualityPage } from './pages/QualityPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { LoginPage } from './pages/LoginPage';

function parseHash(rawHash: string): { path: string; query: URLSearchParams } {
  const clean = rawHash.replace(/^#/, '') || '/';
  const [pathPart, queryPart] = clean.split('?');
  return {
    path: pathPart.startsWith('/') ? pathPart : `/${pathPart}`,
    query: new URLSearchParams(queryPart || ''),
  };
}

function RouterView() {
  const { portalAuthenticated, state } = useJalMitra();
  const [hash, setHash] = useState<string>(
    typeof window !== 'undefined' && window.location.hash ? window.location.hash : '#/'
  );

  useEffect(() => {
    const onHashChange = () => {
      setHash(window.location.hash || '#/');
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const navigate = (nextHash: string) => {
    if (window.location.hash !== nextHash) {
      window.location.hash = nextHash;
    } else {
      setHash(nextHash);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const { path, query } = parseHash(hash);

  let content: React.ReactNode;
  if (path === '/' || path === '') {
    content = <LandingPage onNavigate={navigate} />;
  } else if (path === '/map') {
    content = <MapPage onNavigate={navigate} />;
  } else if (path.startsWith('/wp/')) {
    const wpId = decodeURIComponent(path.replace('/wp/', '').trim());
    content = <WaterPointPage waterPointId={wpId} onNavigate={navigate} />;
  } else if (path === '/quality') {
    content = <QualityPage onNavigate={navigate} />;
  } else if (path === '/login') {
    content = <LoginPage onNavigate={navigate} />;
  } else if (!portalAuthenticated) {
    const msg =
      state.language === 'hi'
        ? 'आगे बढ़ने के लिए कृपया अपने पोर्टल आईडी और पासवर्ड से लॉगिन करें।'
        : 'Please sign in with your portal ID and password to access this portal.';
    content = <LoginPage onNavigate={navigate} redirectMessage={msg} />;
  } else if (path === '/report') {
    const wpParam = query.get('wp') || undefined;
    content = <ReportPage initialWaterPointId={wpParam} onNavigate={navigate} />;
  } else if (path === '/queue') {
    content = <QueuePage onNavigate={navigate} />;
  } else if (path === '/analytics') {
    content = <AnalyticsPage onNavigate={navigate} />;
  } else {
    content = <LandingPage onNavigate={navigate} />;
  }

  return (
    <AppShell routePath={path} onNavigate={navigate}>
      {content}
    </AppShell>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <JalMitraProvider>
        <RouterView />
      </JalMitraProvider>
    </ErrorBoundary>
  );
}
