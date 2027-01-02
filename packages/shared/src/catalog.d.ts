import type { SupportedLanguageCode } from './languages.js';

export type LocalizedStringMap = {
  en: string;
  hi: string;
  gu: string;
  [key: string]: string;
};

export declare const CATEGORY_TRANSLATIONS: Record<string, LocalizedStringMap>;
export declare const UNIT_TRANSLATIONS: Record<string, LocalizedStringMap>;

export interface ProductTranslationEntryLike {
  name?: string;
  description?: string;
  unit?: string;
  needsApproval?: boolean;
}

export interface TranslatableProductLike {
  name?: string;
  description?: string;
  packageUnit?: string;
  translations?: Record<string, ProductTranslationEntryLike | undefined>;
}

export declare function localizeCategory(
  category: string,
  lang?: SupportedLanguageCode | string | null
): string;

export declare function localizeUnit(
  unit: string,
  lang?: SupportedLanguageCode | string | null
): string;

export declare function resolveProductLocalizedCopy(
  product: TranslatableProductLike,
  lang?: SupportedLanguageCode | string | null,
  options?: { includeUnapproved?: boolean }
): {
  name: string;
  description: string;
  unit: string;
};
