import React, { useEffect, useState } from 'react';
import { Leaf } from 'lucide-react';

interface SplashScreenProps {
  onComplete: () => void;
}

export const SplashScreen: React.FC<SplashScreenProps> = ({ onComplete }) => {
  const [isFadingOut, setIsFadingOut] = useState(false);
  const [shouldRender, setShouldRender] = useState(() => {
    try {
      return sessionStorage.getItem('cartpilot_session_splash_seen') !== 'true';
    } catch {
      return true;
    }
  });

  useEffect(() => {
    if (!shouldRender) {
      onComplete();
      return;
    }

    const fadeTimer = setTimeout(() => setIsFadingOut(true), 450);
    const endTimer = setTimeout(() => {
      try {
        sessionStorage.setItem('cartpilot_session_splash_seen', 'true');
      } catch {
        // Ignore session storage errors
      }
      setShouldRender(false);
      onComplete();
    }, 650);

    return () => {
      clearTimeout(fadeTimer);
      clearTimeout(endTimer);
    };
  }, [shouldRender, onComplete]);

  const handleDismissEarly = () => {
    try {
      sessionStorage.setItem('cartpilot_session_splash_seen', 'true');
    } catch {
      // Ignore
    }
    setShouldRender(false);
    onComplete();
  };

  if (!shouldRender) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Loading CartPilot"
      onClick={handleDismissEarly}
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center p-6 bg-[var(--bg)] text-[var(--ink)] select-none transition-opacity duration-200 cursor-pointer ${
        isFadingOut ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      <div className="flex flex-col items-center text-center gap-3">
        <div className="w-16 h-16 rounded-[var(--r-xl)] bg-[var(--brand-btn-bg)] text-[var(--brand-btn-ink)] flex items-center justify-center">
          <Leaf className="w-8 h-8" />
        </div>
        <h1 className="text-2xl font-bold tracking-tight">CartPilot</h1>
      </div>
    </div>
  );
};
