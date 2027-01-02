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
                <div
                  role="status"
                  aria-label="Loading SMARTCART"
                  className="fixed inset-0 z-[2000] min-h-dvh w-full bg-[#FFD500] text-black flex flex-col items-center justify-center px-6"
                >
                  <img
                    src="/assets/smartcart-wordmark.svg"
                    alt="SMARTCART"
                    className="w-[min(82vw,340px)] sm:w-[440px] object-contain"
                  />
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
