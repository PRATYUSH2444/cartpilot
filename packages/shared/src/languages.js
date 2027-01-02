export const DEFAULT_LANGUAGE = 'en';

/**
 * Registry of supported UI & AI languages.
 * Adding a new language (e.g. mr, ta, te, bn) requires only enabling an entry here
 * (or adding a new locale folder & seed/translation keys) without modifying React/Express components.
 */
export const LANGUAGE_REGISTRY = [
  {
    code: 'en',
    nativeName: 'English',
    englishName: 'English',
    intlLocale: 'en-IN',
    direction: 'ltr',
    sampleTitle: 'Fresh groceries, planned around your dish',
    sampleSubtitle: 'Next-day 6–10 AM & 5–9 PM delivery',
    active: true,
  },
  {
    code: 'hi',
    nativeName: 'हिन्दी',
    englishName: 'Hindi',
    intlLocale: 'hi-IN',
    direction: 'ltr',
    sampleTitle: 'आपकी डिश के हिसाब से ताज़ा किराना लिस्ट',
    sampleSubtitle: 'अगले दिन सुबह 6–10 व शाम 5–9 बजे डिलीवरी',
    active: true,
  },
  {
    code: 'gu',
    nativeName: 'ગુજરાતી',
    englishName: 'Gujarati',
    intlLocale: 'gu-IN',
    direction: 'ltr',
    sampleTitle: 'તમારી વાનગી મુજબ તાજું કરિયાણું લિસ્ટ',
    sampleSubtitle: 'બીજા દિવસે સવારે 6–10 અને સાંજે 5–9 વાગ્યે ડિલિવરી',
    active: true,
  },
];

export const ACTIVE_LANGUAGES = LANGUAGE_REGISTRY.filter((l) => l.active);
export const SUPPORTED_LANGUAGE_CODES = ACTIVE_LANGUAGES.map((l) => l.code);

const LANGUAGE_SET = new Set(SUPPORTED_LANGUAGE_CODES);

export function isSupportedLanguage(code) {
  return typeof code === 'string' && LANGUAGE_SET.has(code.trim().toLowerCase());
}

export function normalizeLanguageCode(input, fallback = DEFAULT_LANGUAGE) {
  if (typeof input !== 'string') return fallback;
  const cleaned = input.trim().toLowerCase();
  if (!cleaned) return fallback;
  if (LANGUAGE_SET.has(cleaned)) return cleaned;
  const primary = cleaned.split(/[-_]/)[0];
  if (LANGUAGE_SET.has(primary)) return primary;
  return fallback;
}

export function getLanguageConfig(code) {
  const norm = normalizeLanguageCode(code, DEFAULT_LANGUAGE);
  return (
    LANGUAGE_REGISTRY.find((l) => l.code === norm) ||
    LANGUAGE_REGISTRY.find((l) => l.code === DEFAULT_LANGUAGE)
  );
}

export function getIntlLocale(code) {
  return getLanguageConfig(code).intlLocale;
}

export function detectBrowserLanguage(navigatorLanguages) {
  if (!Array.isArray(navigatorLanguages)) return DEFAULT_LANGUAGE;
  for (const candidate of navigatorLanguages) {
    const norm = normalizeLanguageCode(candidate, '');
    if (norm && LANGUAGE_SET.has(norm)) return norm;
  }
  return DEFAULT_LANGUAGE;
}
