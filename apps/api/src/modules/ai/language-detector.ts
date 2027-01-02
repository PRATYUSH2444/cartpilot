import { SupportedLanguageCode } from '@cartpilot/shared/languages';
import { resolveServerLang } from '../../common/i18n/server-messages.js';

export type DetectedScript = 'latin' | 'devanagari' | 'gujarati';

export interface LanguageDetectionResult {
  language: SupportedLanguageCode;
  script: DetectedScript;
  isTransliterated: boolean;
}

const DEVANAGARI_REGEX = /[\u0900-\u097F]/;
const GUJARATI_REGEX = /[\u0A80-\u0AFF]/;

// Distinct Gujarati/Gujlish conversational words & regional dishes
const GUJLISH_MARKERS =
  /\b(?:kem\s*cho|chhe|shu|banavavu|banavvu|banavo\s*chhe|nakho|mukho|batavo|batado|maru\s*cart|tamaru|tamne|dungri|bataka|lasan|vagar|ketla|aapjo|laine|mate|bhakhri|thepla|undhiyu|fafda|khaman|dhokla|handvo)\b/i;

// Distinct Hindi/Hinglish conversational & grammar markers (excludes standalone English-borrowed dish nouns like "aloo")
const HINGLISH_MARKERS =
  /\b(?:namaste|namaskar|shukriya|dhanyawad|banao|banani|banana|chahiye|daal\s*do|dal\s*do|hatao|hata\s*do|nikal\s*do|dikhao|mera\s+cart|mera\s+order|pichla\s+order|kitna\s+hai|kaha\s+hai|hai\s+kya|milta\s+hai|ke\s+liye|aadmi|logon|logo|krdo|karo|bina\s+[a-z]+|kuch\s+accha|kya\s+kar\s+sakte|kaun\s+hai)\b/i;

/**
 * Detects shopper message language and script across English, Hindi (Devanagari/Hinglish),
 * and Gujarati (Gujarati script/Gujlish), falling back to account/header language hint.
 */
export function detectUserLanguage(
  rawText: string,
  fallbackLang?: string | null
): LanguageDetectionResult {
  const text = String(rawText || '').trim();
  if (DEVANAGARI_REGEX.test(text)) {
    return { language: 'hi', script: 'devanagari', isTransliterated: false };
  }
  if (GUJARATI_REGEX.test(text)) {
    return { language: 'gu', script: 'gujarati', isTransliterated: false };
  }

  const fallback = resolveServerLang(fallbackLang);
  if (GUJLISH_MARKERS.test(text)) {
    return { language: 'gu', script: 'latin', isTransliterated: true };
  }
  if (HINGLISH_MARKERS.test(text)) {
    return {
      language: fallback === 'gu' ? 'gu' : 'hi',
      script: 'latin',
      isTransliterated: true,
    };
  }

  return {
    language: fallback,
    script: 'latin',
    isTransliterated: false,
  };
}
