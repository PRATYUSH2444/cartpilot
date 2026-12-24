import React, { useEffect } from 'react';

interface SplashScreenProps {
  onComplete: () => void;
}

/**
 * SplashScreen intentionally completes synchronously without rendering a fading watermark layer
 * over the Home screen (prevents translucent logo ghosting behind category tiles).
 */
export const SplashScreen: React.FC<SplashScreenProps> = ({ onComplete }) => {
  useEffect(() => {
    try {
      sessionStorage.setItem('cartpilot_session_splash_seen', 'true');
    } catch {
      // Ignore storage access errors
    }
    onComplete();
  }, [onComplete]);

  return null;
};
