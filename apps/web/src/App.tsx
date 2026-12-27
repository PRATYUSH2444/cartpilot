import React, { Suspense } from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { isChunkLoadError, triggerSafeChunkReload } from './config/api';
import { LandingPage } from './pages/landing/LandingPage';
import { LegalPage } from './pages/legal/LegalPage';

const AppPortalBundle = React.lazy(() =>
  import('./AppPortalBundle').catch((err) => {
    if (isChunkLoadError(err) && triggerSafeChunkReload()) {
      return new Promise<{ default: React.ComponentType }>(() => {});
    }
    throw err;
  })
);

export function App() {
  React.useEffect(() => {
    const handlePreloadError = (event: Event) => {
      event.preventDefault();
      triggerSafeChunkReload();
    };
    window.addEventListener('vite:preloadError', handlePreloadError);
    return () => window.removeEventListener('vite:preloadError', handlePreloadError);
  }, []);

  return (
    <BrowserRouter>
      <Routes>
        {/* Ultra-light public landing & standalone policy routes (prerendered at build time) */}
        <Route path="/" element={<LandingPage />} />
        <Route path="/privacy" element={<LegalPage doc="privacy" />} />
        <Route path="/terms" element={<LegalPage doc="terms" />} />
        <Route path="/refunds" element={<LegalPage doc="refunds" />} />
        <Route path="/shipping" element={<LegalPage doc="shipping" />} />

        {/* App portals & auth routes lazy-loaded only outside public landing */}
        <Route
          path="*"
          element={
            <Suspense
              fallback={
                <div className="min-h-dvh flex items-center justify-center bg-[var(--bg,#F6F6F7)] text-sm text-[var(--mut,#5B626E)]">
                  Loading CartPilot...
                </div>
              }
            >
              <AppPortalBundle />
            </Suspense>
          }
        />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
