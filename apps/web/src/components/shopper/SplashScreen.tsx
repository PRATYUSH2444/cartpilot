import React, { useEffect, useRef, useState } from 'react';
import { SmartCartSplash } from '../loading/SmartCartSplash';
import {
  hasCompletedStartupSplash,
  markStartupSplashCompleted,
} from '../loading/splashState';

interface SplashScreenProps {
  isActive?: boolean;
  isCatalogReady?: boolean;
  isAuthReady?: boolean;
  isLocationReady?: boolean;
  rampDurationMs?: number;
  onComplete?: () => void;
}

const PROGRESS_MESSAGES = [
  { min: 0, text: 'Preparing your experience...' },
  { min: 28, text: 'Connecting your smart shopping assistant...' },
  { min: 52, text: 'Setting up your smart shopping experience...' },
  { min: 78, text: 'Getting fresh groceries ready...' },
  { min: 98, text: 'Almost ready...' },
];

function getStatusForProgress(pct: number): string {
  let msg = PROGRESS_MESSAGES[0].text;
  for (const step of PROGRESS_MESSAGES) {
    if (pct >= step.min) msg = step.text;
  }
  return msg;
}

/**
 * Application startup SMARTCART full-screen yellow splash driven by genuine
 * readiness milestones (shell mount, fonts.ready, auth/location session, catalog,
 * and wordmark stroke-draw settle) smoothed visually from 0% without restarting timers.
 */
export const SplashScreen: React.FC<SplashScreenProps> = ({
  isActive = true,
  isCatalogReady = true,
  isAuthReady = true,
  isLocationReady = true,
  rampDurationMs = 1360,
  onComplete,
}) => {
  const isBrowser = typeof window !== 'undefined';
  const [alreadyDone] = useState<boolean>(() => !isBrowser || hasCompletedStartupSplash());
  const [fontsReady, setFontsReady] = useState(false);
  const [wordmarkDone, setWordmarkDone] = useState(false);
  const [timedOut, setTimedOut] = useState(false);
  const [displayProgress, setDisplayProgress] = useState<number>(alreadyDone ? 100 : 4);
  const [isExiting, setIsExiting] = useState(false);
  const [isDismissed, setIsDismissed] = useState(alreadyDone);
  const completedRef = useRef(false);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  // Measure real font readiness + hard safety ceiling
  useEffect(() => {
    if (alreadyDone || !isActive) return;
    let cancelled = false;
    const readyPromise =
      typeof document !== 'undefined' && document.fonts?.ready
        ? document.fonts.ready
        : Promise.resolve();
    readyPromise.then(() => {
      if (!cancelled) setFontsReady(true);
    });
    const safety = window.setTimeout(() => {
      if (!cancelled) {
        setTimedOut(true);
        setWordmarkDone(true);
      }
    }, 2200);
    return () => {
      cancelled = true;
      window.clearTimeout(safety);
    };
  }, [alreadyDone, isActive]);

  // Complete synchronously when already shown during this SPA runtime
  useEffect(() => {
    if (alreadyDone && !completedRef.current) {
      completedRef.current = true;
      onCompleteRef.current?.();
    }
  }, [alreadyDone]);

  // Real readiness ceiling: cannot surpass unfulfilled startup dependencies
  const readinessCap = timedOut
    ? 100
    : 15 +
      (fontsReady ? 20 : 0) +
      (isAuthReady ? 20 : 0) +
      (isLocationReady ? 15 : 0) +
      (isCatalogReady ? 20 : 0) +
      (wordmarkDone ? 10 : 0);

  const readinessCapRef = useRef(readinessCap);
  readinessCapRef.current = readinessCap;
  const startTimeRef = useRef<number | null>(null);

  // Smooth monotonic ramp clamped strictly by genuine readinessCapRef without resetting clock
  useEffect(() => {
    if (alreadyDone || !isActive) return;
    if (startTimeRef.current === null) {
      startTimeRef.current = performance.now();
    }
    let frameId = 0;

    const tick = (now: number) => {
      const elapsedRatio = Math.min(1, (now - (startTimeRef.current ?? now)) / rampDurationMs);
      const easeOut = 1 - Math.pow(1 - elapsedRatio, 2);
      const timeCeiling = Math.round(6 + easeOut * 94);
      const nextVal = Math.min(readinessCapRef.current, timeCeiling);
      setDisplayProgress((prev) => (nextVal > prev ? nextVal : prev));
      if (nextVal < 100) {
        frameId = window.requestAnimationFrame(tick);
      }
    };

    frameId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frameId);
  }, [alreadyDone, isActive, rampDurationMs]);

  const readyToDismiss =
    !alreadyDone &&
    !isDismissed &&
    isActive &&
    displayProgress >= 100 &&
    (timedOut || (wordmarkDone && readinessCap >= 100));

  useEffect(() => {
    if (!readyToDismiss || completedRef.current) return;
    completedRef.current = true;
    markStartupSplashCompleted();

    const fadeTimer = window.setTimeout(() => setIsExiting(true), 120);
    const doneTimer = window.setTimeout(() => {
      setIsDismissed(true);
      onCompleteRef.current?.();
    }, 380);

    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(doneTimer);
    };
  }, [readyToDismiss]);

  if (alreadyDone || isDismissed || !isActive) return null;

  return (
    <SmartCartSplash
      progress={displayProgress}
      statusText={getStatusForProgress(displayProgress)}
      isExiting={isExiting}
      onWordmarkComplete={() => setWordmarkDone(true)}
    />
  );
};
