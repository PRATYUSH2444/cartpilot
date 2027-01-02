export type SupportedLanguageCode = 'en' | 'hi' | 'gu';

export interface LanguageMetadata {
  code: SupportedLanguageCode;
  nativeName: string;
  englishName: string;
  intlLocale: string;
  direction: 'ltr' | 'rtl';
  sampleTitle: string;
  sampleSubtitle: string;
  active: boolean;
}

export declare const DEFAULT_LANGUAGE: SupportedLanguageCode;
export declare const LANGUAGE_REGISTRY: ReadonlyArray<LanguageMetadata>;
export declare const ACTIVE_LANGUAGES: ReadonlyArray<LanguageMetadata>;
export declare const SUPPORTED_LANGUAGE_CODES: ReadonlyArray<SupportedLanguageCode>;

export declare function isSupportedLanguage(code: unknown): code is SupportedLanguageCode;
export declare function normalizeLanguageCode(
  input: unknown,
  fallback?: SupportedLanguageCode
): SupportedLanguageCode;
export declare function getLanguageConfig(code: unknown): LanguageMetadata;
export declare function getIntlLocale(code: unknown): string;
export declare function detectBrowserLanguage(
  navigatorLanguages?: readonly string[]
): SupportedLanguageCode;
