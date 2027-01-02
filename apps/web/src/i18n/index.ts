import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import {
  DEFAULT_LANGUAGE,
  SUPPORTED_LANGUAGE_CODES,
  SupportedLanguageCode,
  detectBrowserLanguage,
  getIntlLocale,
  normalizeLanguageCode,
} from '@cartpilot/shared/languages';

export const LANG_STORAGE_KEY = 'smartcart_preferred_lang';

export const I18N_NAMESPACES = [
  'common',
  'auth',
  'shopper',
  'ai',
  'orders',
  'merchant',
  'oms',
  'admin',
  'errors',
] as const;

export type I18nNamespace = (typeof I18N_NAMESPACES)[number];

export function getStoredLanguagePreference(): SupportedLanguageCode | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(LANG_STORAGE_KEY);
    if (!raw) return null;
    const norm = normalizeLanguageCode(raw, DEFAULT_LANGUAGE);
    return SUPPORTED_LANGUAGE_CODES.includes(norm) ? norm : null;
  } catch {
    return null;
  }
}

export function saveStoredLanguagePreference(code: SupportedLanguageCode): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(LANG_STORAGE_KEY, code);
  } catch {
    // ignore storage restriction errors
  }
}

export function resolveInitialLanguage(dbPreferredLanguage?: string | null): SupportedLanguageCode {
  if (dbPreferredLanguage) {
    return normalizeLanguageCode(dbPreferredLanguage, DEFAULT_LANGUAGE);
  }
  const stored = getStoredLanguagePreference();
  if (stored) return stored;

  if (typeof navigator !== 'undefined') {
    const browserLangs = navigator.languages?.length
      ? navigator.languages
      : navigator.language
        ? [navigator.language]
        : [];
    return detectBrowserLanguage(browserLangs);
  }
  return DEFAULT_LANGUAGE;
}

export function syncDocumentLanguage(code: SupportedLanguageCode): void {
  if (typeof document === 'undefined') return;
  document.documentElement.lang = getIntlLocale(code);
  document.documentElement.dir = 'ltr';
}

const localeModules = import.meta.glob('./locales/*/*.json');

const lazyLocaleBackend = {
  type: 'backend' as const,
  init: () => {},
  read: (
    language: string,
    namespace: string,
    callback: (err: Error | null, data?: Record<string, any>) => void
  ) => {
    const normLang = normalizeLanguageCode(language, DEFAULT_LANGUAGE);
    const key = `./locales/${normLang}/${namespace}.json`;
    const fallbackKey = `./locales/${DEFAULT_LANGUAGE}/${namespace}.json`;
    const loader = localeModules[key] || localeModules[fallbackKey];

    if (!loader) {
      callback(null, {});
      return;
    }

    loader()
      .then((mod: any) => callback(null, mod?.default || mod || {}))
      .catch((err: unknown) =>
        callback(err instanceof Error ? err : new Error('Locale load error'))
      );
  },
};

const initialLang = resolveInitialLanguage();

if (!i18n.isInitialized) {
  i18n
    .use(lazyLocaleBackend)
    .use(initReactI18next)
    .init({
      lng: initialLang,
      fallbackLng: DEFAULT_LANGUAGE,
      supportedLngs: [...SUPPORTED_LANGUAGE_CODES],
      ns: [...I18N_NAMESPACES],
      defaultNS: 'common',
      fallbackNS: 'common',
      load: 'languageOnly',
      interpolation: {
        escapeValue: false,
      },
      react: {
        useSuspense: false,
      },
    });
  syncDocumentLanguage(initialLang);
}

export default i18n;
