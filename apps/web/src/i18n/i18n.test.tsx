import fs from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, beforeEach } from 'vitest';
import {
  ACTIVE_LANGUAGES,
  DEFAULT_LANGUAGE,
  SUPPORTED_LANGUAGE_CODES,
  detectBrowserLanguage,
  getIntlLocale,
  getLanguageConfig,
  isSupportedLanguage,
  normalizeLanguageCode,
} from '@cartpilot/shared/languages';
import {
  I18N_NAMESPACES,
  LANG_STORAGE_KEY,
  resolveInitialLanguage,
  saveStoredLanguagePreference,
} from './index';
import { LanguageSwitcher } from '../components/ui/LanguageSwitcher';

function flattenKeys(obj: Record<string, unknown>, prefix = ''): string[] {
  const keys: string[] = [];
  for (const [k, v] of Object.entries(obj)) {
    const full = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      keys.push(...flattenKeys(v as Record<string, unknown>, full));
    } else {
      keys.push(full);
    }
  }
  return keys.sort();
}

describe('Phase 2: Shared language registry & i18n resolver', () => {
  beforeEach(() => {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(LANG_STORAGE_KEY);
    }
  });

  it('registers English, Hindi, and Gujarati as active languages with Intl locales', () => {
    expect(SUPPORTED_LANGUAGE_CODES).toEqual(['en', 'hi', 'gu']);
    expect(ACTIVE_LANGUAGES.map((l) => l.code)).toEqual(['en', 'hi', 'gu']);
    expect(getIntlLocale('en')).toBe('en-IN');
    expect(getIntlLocale('hi')).toBe('hi-IN');
    expect(getIntlLocale('gu')).toBe('gu-IN');
    expect(getLanguageConfig('hi').nativeName).toBe('हिन्दी');
    expect(getLanguageConfig('gu').nativeName).toBe('ગુજરાતી');
    expect(isSupportedLanguage('gu')).toBe(true);
    expect(isSupportedLanguage('fr')).toBe(false);
  });

  it('normalizes regional language tags and detects browser preferences safely', () => {
    expect(normalizeLanguageCode('hi-IN')).toBe('hi');
    expect(normalizeLanguageCode('gu_IN')).toBe('gu');
    expect(normalizeLanguageCode('en-US')).toBe('en');
    expect(normalizeLanguageCode('xx-ZZ', DEFAULT_LANGUAGE)).toBe('en');

    expect(detectBrowserLanguage(['fr-FR', 'hi-IN'])).toBe('hi');
    expect(detectBrowserLanguage(['gu', 'en-US'])).toBe('gu');
    expect(detectBrowserLanguage(['fr-FR'])).toBe('en');
  });

  it('enforces priority order: DB preference > localStorage > browser > en', () => {
    const store = new Map<string, string>();
    Object.defineProperty(globalThis, 'window', {
      value: {
        localStorage: {
          getItem: (k: string) => store.get(k) ?? null,
          setItem: (k: string, v: string) => store.set(k, v),
          removeItem: (k: string) => store.delete(k),
        },
      },
      configurable: true,
    });
    Object.defineProperty(globalThis, 'localStorage', {
      value: (globalThis as { window: { localStorage: Storage } }).window.localStorage,
      configurable: true,
    });

    // Browser fallback when DB & localStorage are empty
    expect(resolveInitialLanguage(null)).toBe('en');

    // localStorage overrides default/browser
    saveStoredLanguagePreference('gu');
    expect(resolveInitialLanguage(null)).toBe('gu');

    // DB preferredLanguage wins over localStorage
    expect(resolveInitialLanguage('hi')).toBe('hi');
  });

  it('maintains 100% key parity across en, hi, and gu for all namespaces', () => {
    const localesDir = path.resolve(__dirname, 'locales');
    for (const ns of I18N_NAMESPACES) {
      const enJson = JSON.parse(
        fs.readFileSync(path.join(localesDir, 'en', `${ns}.json`), 'utf8')
      ) as Record<string, unknown>;
      const enKeys = flattenKeys(enJson);
      expect(enKeys.length).toBeGreaterThan(0);

      for (const lang of SUPPORTED_LANGUAGE_CODES) {
        const langFile = path.join(localesDir, lang, `${ns}.json`);
        expect(fs.existsSync(langFile)).toBe(true);
        const langJson = JSON.parse(fs.readFileSync(langFile, 'utf8')) as Record<string, unknown>;
        expect(flattenKeys(langJson)).toEqual(enKeys);
      }
    }
  });

  it('renders LanguageSwitcher outside LanguageProvider cleanly', () => {
    const html = renderToStaticMarkup(<LanguageSwitcher variant="landing" compact />);
    expect(html).toContain('data-testid="language-switcher-trigger"');
  });
});
