import { useCallback, useEffect, useState } from 'react';

export type LandingThemePreference = 'light' | 'dark' | 'system';
export type ResolvedLandingTheme = 'light' | 'dark';

export const LANDING_THEME_STORAGE_KEY = 'cartpilot_landing_theme';
export const LANDING_THEME_COLORS: Record<ResolvedLandingTheme, string> = {
  light: '#F7F9FC',
  dark: '#0C111D',
};

export function normalizeLandingThemePreference(value: unknown): LandingThemePreference {
  if (value === 'light' || value === 'dark' || value === 'system') {
    return value;
  }
  return 'system';
}

export function getStoredLandingThemePreference(): LandingThemePreference {
  if (typeof window === 'undefined') return 'system';
  try {
    return normalizeLandingThemePreference(window.localStorage.getItem(LANDING_THEME_STORAGE_KEY));
  } catch {
    return 'system';
  }
}

export function getSystemTheme(): ResolvedLandingTheme {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return 'light';
  }
  try {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function resolveLandingTheme(
  preference: LandingThemePreference,
  systemTheme: ResolvedLandingTheme = getSystemTheme()
): ResolvedLandingTheme {
  if (preference === 'system') return systemTheme;
  return preference;
}

function applyLandingThemeToDocument(resolved: ResolvedLandingTheme): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.setAttribute('data-landing-route', 'true');
  root.setAttribute('data-theme', resolved);
  root.setAttribute('data-landing-theme', resolved);
  root.style.colorScheme = resolved;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', LANDING_THEME_COLORS[resolved]);
  }
}

function restoreAppThemeOnDocument(): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.removeAttribute('data-landing-route');
  root.removeAttribute('data-theme');
  root.removeAttribute('data-landing-theme');
  let isAppDark = root.classList.contains('dark');
  try {
    isAppDark = window.localStorage.getItem('cartpilot_theme') === 'dark';
  } catch {}
  root.style.colorScheme = isAppDark ? 'dark' : 'light';
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', isAppDark ? '#0A0A0B' : '#F6F6F7');
  }
}

export function useLandingTheme() {
  const [preference, setPreferenceState] = useState<LandingThemePreference>(
    getStoredLandingThemePreference
  );
  const [systemTheme, setSystemTheme] = useState<ResolvedLandingTheme>(getSystemTheme);

  const resolvedTheme = resolveLandingTheme(preference, systemTheme);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = () => {
      setSystemTheme(media.matches ? 'dark' : 'light');
    };
    handleChange();
    if (typeof media.addEventListener === 'function') {
      media.addEventListener('change', handleChange);
      return () => media.removeEventListener('change', handleChange);
    }
    media.addListener(handleChange);
    return () => media.removeListener(handleChange);
  }, []);

  useEffect(() => {
    applyLandingThemeToDocument(resolvedTheme);
  }, [resolvedTheme]);

  useEffect(() => {
    return () => {
      restoreAppThemeOnDocument();
    };
  }, []);

  const setPreference = useCallback((next: LandingThemePreference) => {
    const normalized = normalizeLandingThemePreference(next);
    setPreferenceState(normalized);
    try {
      window.localStorage.setItem(LANDING_THEME_STORAGE_KEY, normalized);
    } catch {}
  }, []);

  return {
    preference,
    resolvedTheme,
    setPreference,
  };
}
