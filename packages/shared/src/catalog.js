import { DEFAULT_LANGUAGE, normalizeLanguageCode } from './languages.js';

export const CATEGORY_TRANSLATIONS = {
  GRAINS: { en: 'Grains', hi: 'अनाज', gu: 'અનાજ' },
  PULSES: { en: 'Pulses & Lentils', hi: 'दालें', gu: 'દાળ અને કઠોળ' },
  DAIRY: { en: 'Dairy', hi: 'डेयरी', gu: 'ડેરી' },
  VEGETABLES: { en: 'Vegetables', hi: 'सब्ज़ियाँ', gu: 'શાકભાજી' },
  SPICES: { en: 'Spices', hi: 'मसाले', gu: 'મસાલા' },
  OILS: { en: 'Cooking Oils', hi: 'खाना पकाने का तेल', gu: 'રસોઈનું તેલ' },
  CONDIMENTS: {
    en: 'Salt, Sugar & Condiments',
    hi: 'नमक, चीनी और सामग्री',
    gu: 'મીઠું, ખાંડ અને મસાલા',
  },
  FRUITS_VEGETABLES: { en: 'Fruits & Vegetables', hi: 'फल और सब्ज़ियाँ', gu: 'ફળો અને શાકભાજી' },
  DAIRY_BREAKFAST: { en: 'Dairy & Breakfast', hi: 'डेयरी और नाश्ता', gu: 'ડેરી અને નાસ્તો' },
  ATTA_RICE_DAL: { en: 'Atta, Rice & Dal', hi: 'आटा, चावल और दाल', gu: 'લોટ, ચોખા અને દાળ' },
  SNACKS_MUNCHIES: { en: 'Snacks & Munchies', hi: 'नमकीन और स्नैक्स', gu: 'નાસ્તો અને ફરસાણ' },
  COLD_DRINKS_JUICES: { en: 'Drinks & Juices', hi: 'पेय और जूस', gu: 'પીણાં અને જ્યુસ' },
  BAKERY: { en: 'Bakery & Breads', hi: 'बेकरी और ब्रेड', gu: 'બેકરી અને બ્રેડ' },
  INSTANT_FROZEN_FOOD: {
    en: 'Instant & Ready Foods',
    hi: 'इंस्टेंट और रेडी फूड',
    gu: 'ઇન્સ્ટન્ટ અને ફ્રોઝન ફૂડ',
  },
  MASALA_DRY_FRUITS: {
    en: 'Masalas & Dry Fruits',
    hi: 'मसाले और सूखे मेवे',
    gu: 'મસાલા અને સુકો મેવો',
  },
  PERSONAL_CARE: { en: 'Personal Care', hi: 'पर्सनल केयर', gu: 'પર્સનલ કેર' },
  HOUSEHOLD_ESSENTIALS: { en: 'Household Essentials', hi: 'घरेलू सामान', gu: 'ઘરગથ્થુ વસ્તુઓ' },
  BABY_CARE: { en: 'Baby Care', hi: 'शिशु देखभाल', gu: 'બાળ સંભાળ' },
  PET_CARE: { en: 'Pet Care', hi: 'पालतू देखभाल', gu: 'પાળતુ પ્રાણી સંભાળ' },
};

export const UNIT_TRANSLATIONS = {
  G: { en: 'g', hi: 'ग्राम', gu: 'ગ્રામ' },
  KG: { en: 'kg', hi: 'किग्रा', gu: 'કિગ્રા' },
  ML: { en: 'ml', hi: 'मिली', gu: 'મિલી' },
  L: { en: 'L', hi: 'लीटर', gu: 'લિટર' },
  PIECE: { en: 'pcs', hi: 'पीस', gu: 'નંગ' },
};

export function localizeCategory(category, lang) {
  const code = normalizeLanguageCode(lang, DEFAULT_LANGUAGE);
  const entry = CATEGORY_TRANSLATIONS[category];
  if (!entry) return String(category || '');
  return entry[code] || entry.en || String(category);
}

export function localizeUnit(unit, lang) {
  const code = normalizeLanguageCode(lang, DEFAULT_LANGUAGE);
  const key = String(unit || '').toUpperCase();
  const entry = UNIT_TRANSLATIONS[key];
  if (!entry) return String(unit || '');
  return entry[code] || entry.en || String(unit);
}

export function resolveProductLocalizedCopy(product, lang, options = {}) {
  const code = normalizeLanguageCode(lang, DEFAULT_LANGUAGE);
  const includeUnapproved = Boolean(options.includeUnapproved);
  const translations = product && product.translations ? product.translations : null;

  const canUse = (entry) =>
    Boolean(entry && entry.name && (includeUnapproved || entry.needsApproval !== true));

  const target = translations && canUse(translations[code]) ? translations[code] : null;
  const fallbackEn = translations && canUse(translations.en) ? translations.en : null;

  const localizedName =
    (target && target.name) || (fallbackEn && fallbackEn.name) || (product && product.name) || '';

  const localizedDescription =
    (target && target.description) ||
    (fallbackEn && fallbackEn.description) ||
    (product && product.description) ||
    '';

  const localizedUnit =
    (target && target.unit) || localizeUnit(product && product.packageUnit, code);

  return {
    name: localizedName,
    description: localizedDescription,
    unit: localizedUnit,
  };
}
