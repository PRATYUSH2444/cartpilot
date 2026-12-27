import React, { useEffect, useRef, useState } from 'react';
import { SmartCartSplash } from '../loading/SmartCartSplash';

interface SplashScreenProps {
  isActive?: boolean;
  isCatalogReady?: boolean;
  isAuthReady?: boolean;
  isLocationReady?: boolean;
  onComplete: () => void;
}

const PROGRESS_MESSAGES = [
  { min: 0, text: 'Preparing your experience...' },
  { min: 35, text: 'Connecting your smart shopping assistant...' },
  { min: 65, text: 'Getting fresh groceries ready...' },
  { min: 90, text: 'Setting up your shopping experience...' },
];

function getStatusForProgress(pct: number): string {
  let msg = PROGRESS_MESSAGES[0].text;
  for (const step of PROGRESS_MESSAGES) {
    if (pct >= step.min) msg = step.text;
  }
  return msg;
}

/**
 * First-session SMARTCART full-screen yellow splash driven by genuine readiness
 * signals (app shell mount, fonts.ready, auth/location initialization, catalog ready).
 * Displays only once per session (cartpilot_session_splash_seen).
 */
export const SplashScreen: React.FC<SplashScreenProps> = ({
  isActive = true,
  isCatalogReady = true,
  isAuthReady = true,
  isLocationReady = true,
  onComplete,
}) => {
  const [alreadySeen] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem('cartpilot_session_splash_seen') === 'true';
    } catch {
      return false;
    }
  });

  const [fontsReady, setFontsReady] = useState(false);
  const [wordmarkDone, setWordmarkDone] = useState(false);
  const [timedOut, setTimedOut] = useState(false);
  const [isExiting, setIsExiting] = useState(false);
  const completedRef = useRef(false);

  // Measure real font readiness
  useEffect(() => {
    if (alreadySeen || !isActive) return;
    let cancelled = false;
    const readyPromise =
      typeof document !== 'undefined' && document.fonts?.ready
        ? document.fonts.ready
        : Promise.resolve();
    readyPromise.then(() => {
      if (!cancelled) setFontsReady(true);
    });
    const safety = window.setTimeout(() => {
      if (!cancelled) setTimedOut(true);
    }, 2600);
    return () => {
      cancelled = true;
      window.clearTimeout(safety);
    };
  }, [alreadySeen, isActive]);

  // If already seen in this session, complete synchronously on mount without showing splash
  useEffect(() => {
    if (alreadySeen && !completedRef.current) {
      completedRef.current = true;
      onComplete();
    }
  }, [alreadySeen, onComplete]);

  // Compute genuine readiness percentage from actual startup milestones
  const progress = timedOut
    ? 100
    : 20 +
      (fontsReady ? 20 : 0) +
      (isAuthReady ? 20 : 0) +
      (isLocationReady ? 20 : 0) +
      (isCatalogReady ? 20 : 0);

  const readyToDismiss =
    !alreadySeen &&
    isActive &&
    !completedRef.current &&
    (timedOut || (wordmarkDone && progress >= 100));

  useEffect(() => {
    if (!readyToDismiss) return;
    completedRef.current = true;
    try {
      sessionStorage.setItem('cartpilot_session_splash_seen', 'true');
    } catch {
      // ignore
    }
    const fadeTimer = window.setTimeout(() => setIsExiting(true), 120);
    const doneTimer = window.setTimeout(() => onComplete(), 420);
    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(doneTimer);
    };
  }, [readyToDismiss, onComplete]);

  if (alreadySeen || !isActive) return null;

  return (
    <SmartCartSplash
      progress={progress}
      statusText={getStatusForProgress(progress)}
      isExiting={isExiting}
      onWordmarkComplete={() => setWordmarkDone(true)}
    />
  );
};
