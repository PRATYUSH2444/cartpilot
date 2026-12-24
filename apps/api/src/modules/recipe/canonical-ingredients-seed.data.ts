import { ProductCategory } from '../catalog/product.model.js';
import {
  BaseMeasurementUnit,
  DietTag,
  IPerPersonRange,
  IUnitConversions,
} from './canonical-ingredient.model.js';

export interface RawCanonicalIngredient {
  ingredientKey: string;
  displayName: string;
  aliases: string[];
  category: ProductCategory;
  defaultUnit: 'g' | 'kg' | 'ml' | 'l' | 'tsp' | 'tbsp' | 'piece';
  isPantryBasic: boolean;
  matchTerms: string[]; // Product name/slug substrings ordered by preference
  substituteKeys: string[];
  dietTags?: DietTag[];
  unitConversions?: IUnitConversions;
  perPersonRange?: IPerPersonRange;
}

export interface SeedCanonicalIngredient extends RawCanonicalIngredient {
  ingredientId: string;
  baseUnit: BaseMeasurementUnit;
  dietTags: DietTag[];
  unitConversions: IUnitConversions;
  perPersonRange: IPerPersonRange;
}

const NON_JAIN_KEYS = new Set(['onion', 'garlic', 'potato', 'ginger', 'carrot', 'mushroom']);
const SPECIFIC_CONVERSIONS: Record<string, IUnitConversions> = {
  jeera: { tspGrams: 3, tbspGrams: 9, cupGrams: 120, preferredKitchenUnit: 'tsp' },
  turmeric: { tspGrams: 3, tbspGrams: 9, cupGrams: 120, preferredKitchenUnit: 'tsp' },
  chilli_powder: { tspGrams: 2.5, tbspGrams: 7.5, cupGrams: 100, preferredKitchenUnit: 'tsp' },
  garam_masala: { tspGrams: 2.5, tbspGrams: 7.5, cupGrams: 100, preferredKitchenUnit: 'tsp' },
  coriander_powder: { tspGrams: 2.5, tbspGrams: 7.5, cupGrams: 100, preferredKitchenUnit: 'tsp' },
  salt: { tspGrams: 5.5, tbspGrams: 17, cupGrams: 270, preferredKitchenUnit: 'tsp' },
  rock_salt: { tspGrams: 5.5, tbspGrams: 17, cupGrams: 270, preferredKitchenUnit: 'tsp' },
  hing: { tspGrams: 2.5, tbspGrams: 8, preferredKitchenUnit: 'tsp' },
  kasuri_methi: { tspGrams: 1.5, tbspGrams: 4.5, preferredKitchenUnit: 'tbsp' },
  sugar: { tspGrams: 4.2, tbspGrams: 12.5, cupGrams: 200, preferredKitchenUnit: 'tsp' },
  ghee: { tspGrams: 4.5, tbspGrams: 14, cupGrams: 220, preferredKitchenUnit: 'tbsp' },
  mustard_oil: { tspGrams: 4.5, tbspGrams: 14, cupGrams: 220, preferredKitchenUnit: 'tbsp' },
  sunflower_oil: { tspGrams: 4.5, tbspGrams: 14, cupGrams: 220, preferredKitchenUnit: 'tbsp' },
  butter: { tspGrams: 4.7, tbspGrams: 14, cupGrams: 227, preferredKitchenUnit: 'tbsp' },
  honey: { tspGrams: 7, tbspGrams: 21, cupGrams: 340, preferredKitchenUnit: 'tbsp' },
  milk: { tspGrams: 5, tbspGrams: 15, cupGrams: 240, preferredKitchenUnit: 'ml' },
  cream: { tspGrams: 5, tbspGrams: 15, cupGrams: 235, preferredKitchenUnit: 'tbsp' },
  curd: { tspGrams: 5, tbspGrams: 15, cupGrams: 240, preferredKitchenUnit: 'tbsp' },
  basmati_rice: { cupGrams: 185, tbspGrams: 12, preferredKitchenUnit: 'g' },
  toor_dal: { cupGrams: 200, tbspGrams: 13, preferredKitchenUnit: 'g' },
  moong_dal: { cupGrams: 200, tbspGrams: 13, preferredKitchenUnit: 'g' },
  chana_dal: { cupGrams: 200, tbspGrams: 13, preferredKitchenUnit: 'g' },
  urad_dal: { cupGrams: 200, tbspGrams: 13, preferredKitchenUnit: 'g' },
  rajma: { cupGrams: 185, preferredKitchenUnit: 'g' },
  kala_chana: { cupGrams: 190, preferredKitchenUnit: 'g' },
  atta: { cupGrams: 120, tbspGrams: 8, preferredKitchenUnit: 'g' },
  maida: { cupGrams: 125, tbspGrams: 8, preferredKitchenUnit: 'g' },
  besan: { cupGrams: 95, tbspGrams: 7, preferredKitchenUnit: 'g' },
  sooji: { cupGrams: 165, tbspGrams: 11, preferredKitchenUnit: 'g' },
  poha: { cupGrams: 90, preferredKitchenUnit: 'g' },
  onion: { pieceGrams: 100, preferredKitchenUnit: 'piece' },
  tomato: { pieceGrams: 90, preferredKitchenUnit: 'piece' },
  potato: { pieceGrams: 120, preferredKitchenUnit: 'piece' },
  capsicum: { pieceGrams: 110, preferredKitchenUnit: 'piece' },
  lemon: { pieceGrams: 45, tspGrams: 5, preferredKitchenUnit: 'piece' },
  ginger: { pieceGrams: 25, tspGrams: 4, tbspGrams: 12, preferredKitchenUnit: 'g' },
  garlic: { pieceGrams: 40, tspGrams: 4, tbspGrams: 12, preferredKitchenUnit: 'g' },
  green_chilli: { pieceGrams: 5, tspGrams: 4, preferredKitchenUnit: 'piece' },
  paneer: { cupGrams: 150, preferredKitchenUnit: 'g' },
  cauliflower: { pieceGrams: 500, preferredKitchenUnit: 'piece' },
  papaya: { pieceGrams: 900, preferredKitchenUnit: 'piece' },
  bread: { pieceGrams: 400, preferredKitchenUnit: 'piece' },
  pav: { pieceGrams: 45, preferredKitchenUnit: 'piece' },
};

function deriveBaseUnit(defaultUnit: RawCanonicalIngredient['defaultUnit']): BaseMeasurementUnit {
  if (defaultUnit === 'ml' || defaultUnit === 'l') return 'ml';
  if (defaultUnit === 'piece') return 'piece';
  return 'g';
}

function deriveDietTags(item: RawCanonicalIngredient): DietTag[] {
  if (item.dietTags && item.dietTags.length > 0) return item.dietTags;
  if (item.category === 'DAIRY' || item.ingredientKey === 'ghee' || item.ingredientKey === 'pav') {
    return item.ingredientKey === 'tofu' ? ['veg', 'vegan', 'jain'] : ['veg', 'jain'];
  }
  if (item.ingredientKey === 'honey') return ['veg', 'jain'];
  if (NON_JAIN_KEYS.has(item.ingredientKey)) return ['veg', 'vegan'];
  return ['veg', 'vegan', 'jain'];
}

function derivePerPersonRange(
  item: RawCanonicalIngredient,
  baseUnit: BaseMeasurementUnit
): IPerPersonRange {
  if (item.perPersonRange) return item.perPersonRange;
  if (baseUnit === 'piece') return { minPerServing: 0.25, maxPerServing: 5, baseUnit };
  if (item.category === 'SPICES') return { minPerServing: 0.5, maxPerServing: 30, baseUnit };
  if (item.category === 'OILS') return { minPerServing: 2, maxPerServing: 45, baseUnit };
  if (baseUnit === 'ml') return { minPerServing: 10, maxPerServing: 400, baseUnit };
  return { minPerServing: 5, maxPerServing: 350, baseUnit };
}

function enrichCanonicalSeed(raw: RawCanonicalIngredient): SeedCanonicalIngredient {
  const baseUnit = deriveBaseUnit(raw.defaultUnit);
  const conversions: IUnitConversions = {
    preferredKitchenUnit:
      raw.unitConversions?.preferredKitchenUnit ||
      SPECIFIC_CONVERSIONS[raw.ingredientKey]?.preferredKitchenUnit ||
      (raw.defaultUnit === 'tsp' || raw.defaultUnit === 'tbsp' || raw.defaultUnit === 'piece'
        ? raw.defaultUnit
        : baseUnit),
    ...(SPECIFIC_CONVERSIONS[raw.ingredientKey] || {}),
    ...(raw.unitConversions || {}),
  };

  return {
    ...raw,
    ingredientId: `ing_${raw.ingredientKey}`,
    baseUnit,
    dietTags: deriveDietTags(raw),
    unitConversions: conversions,
    perPersonRange: derivePerPersonRange(raw, baseUnit),
  };
}

const RAW_CANONICAL_INGREDIENTS: RawCanonicalIngredient[] = [
  // ── Dairy ──────────────────────────────────────────────────────────────────
  {
    ingredientKey: 'paneer',
    displayName: 'Fresh Malai Paneer',
    aliases: ['paneer', 'malai paneer', 'cottage cheese', 'chenna', 'chhena', 'पनीर'],
    category: 'DAIRY',
    defaultUnit: 'g',
    isPantryBasic: false,
    matchTerms: ['fresh malai paneer', 'paneer'],
    substituteKeys: ['tofu', 'mushroom'],
  },
  {
    ingredientKey: 'milk',
    displayName: 'Cow / Full Cream Milk',
    aliases: ['milk', 'cow milk', 'full cream milk', 'doodh', 'dudh', 'दूध'],
    category: 'DAIRY',
    defaultUnit: 'ml',
    isPantryBasic: false,
    matchTerms: ['amul gold', 'cow milk', 'milk'],
    substituteKeys: ['curd'],
  },
  {
    ingredientKey: 'curd',
    displayName: 'Set Dahi / Curd',
    aliases: ['curd', 'dahi', 'yogurt', 'yoghurt', 'दही'],
    category: 'DAIRY',
    defaultUnit: 'g',
    isPantryBasic: false,
    matchTerms: ['dahi', 'curd'],
    substituteKeys: ['milk'],
  },
  {
    ingredientKey: 'butter',
    displayName: 'Salted Table Butter',
    aliases: ['butter', 'makhan', 'amul butter', 'salted butter', 'मक्खन'],
    category: 'DAIRY',
    defaultUnit: 'g',
    isPantryBasic: false,
    matchTerms: ['amul salted table butter', 'butter'],
    substituteKeys: ['ghee'],
  },
  {
    ingredientKey: 'cheese',
    displayName: 'Processed Cheese Slices',
    aliases: ['cheese', 'cheese slice', 'cheese slices', 'processed cheese', 'पनीर चीज़'],
    category: 'DAIRY',
    defaultUnit: 'g',
    isPantryBasic: false,
    matchTerms: ['cheese slices', 'cheese'],
    substituteKeys: ['paneer', 'butter'],
  },
  {
    ingredientKey: 'cream',
    displayName: 'Fresh Dairy Cream',
    aliases: ['cream', 'fresh cream', 'malai', 'heavy cream'],
    category: 'DAIRY',
    defaultUnit: 'ml',
    isPantryBasic: false,
    matchTerms: ['fresh cream', 'dairy cream', 'malai paneer'],
    substituteKeys: ['milk', 'cashew', 'curd'],
  },
  {
    ingredientKey: 'tofu',
    displayName: 'Organic Soya Tofu',
    aliases: ['tofu', 'soya paneer', 'bean curd'],
    category: 'DAIRY',
    defaultUnit: 'g',
    isPantryBasic: false,
    matchTerms: ['tofu'],
    substituteKeys: ['paneer'],
  },

  // ── Fresh Vegetables & Herbs ──────────────────────────────────────────────
  {
    ingredientKey: 'tomato',
    displayName: 'Country Tomatoes (Nati)',
    aliases: ['tomato', 'tomatoes', 'tamatar', 'टमाटर'],
    category: 'VEGETABLES',
    defaultUnit: 'g',
    isPantryBasic: false,
    matchTerms: ['country tomatoes', 'tomato'],
    substituteKeys: ['curd', 'lemon'],
  },
  {
    ingredientKey: 'onion',
    displayName: 'Red Onions',
    aliases: ['onion', 'onions', 'pyaz', 'pyaj', 'kanda', 'प्याज'],
    category: 'VEGETABLES',
    defaultUnit: 'g',
    isPantryBasic: false,
    matchTerms: ['red onions', 'onion'],
    substituteKeys: [],
  },
  {
    ingredientKey: 'potato',
    displayName: 'Fresh Potatoes',
    aliases: ['potato', 'potatoes', 'aloo', 'alu', 'batata', 'आलू'],
    category: 'VEGETABLES',
    defaultUnit: 'g',
    isPantryBasic: false,
    matchTerms: ['fresh potatoes', 'potato'],
    substituteKeys: ['cauliflower'],
  },
  {
    ingredientKey: 'green_peas',
    displayName: 'Farm Fresh Green Peas',
    aliases: ['peas', 'green peas', 'matar', 'mutter', 'hara matar', 'मटर'],
    category: 'VEGETABLES',
    defaultUnit: 'g',
    isPantryBasic: false,
    matchTerms: ['green peas', 'peas'],
    substituteKeys: ['sweet_corn'],
  },
  {
    ingredientKey: 'spinach',
    displayName: 'Baby Spinach (Palak)',
    aliases: ['spinach', 'palak', 'baby spinach', 'saag', 'पालक'],
    category: 'VEGETABLES',
    defaultUnit: 'g',
    isPantryBasic: false,
    matchTerms: ['baby spinach', 'palak', 'spinach'],
    substituteKeys: ['coriander_leaves'],
  },
  {
    ingredientKey: 'cauliflower',
    displayName: 'Fresh Cauliflower (Phool Gobi)',
    aliases: ['cauliflower', 'gobi', 'gobhi', 'phool gobi', 'फूल गोभी'],
    category: 'VEGETABLES',
    defaultUnit: 'g',
    isPantryBasic: false,
    matchTerms: ['cauliflower', 'phool gobi'],
    substituteKeys: ['potato', 'green_peas'],
  },
  {
    ingredientKey: 'capsicum',
    displayName: 'Green Capsicum (Shimla Mirch)',
    aliases: ['capsicum', 'shimla mirch', 'bell pepper', 'green pepper', 'शिमला मिर्च'],
    category: 'VEGETABLES',
    defaultUnit: 'g',
    isPantryBasic: false,
    matchTerms: ['capsicum', 'shimla mirch'],
    substituteKeys: ['green_peas'],
  },
  {
    ingredientKey: 'ladyfinger',
    displayName: 'Fresh Ladyfinger (Bhindi)',
    aliases: ['bhindi', 'ladyfinger', 'okra', 'भिंडी'],
    category: 'VEGETABLES',
    defaultUnit: 'g',
    isPantryBasic: false,
    matchTerms: ['ladyfinger', 'bhindi'],
    substituteKeys: ['capsicum'],
  },
  {
    ingredientKey: 'carrot',
    displayName: 'Red Sweet Carrots (Gajar)',
    aliases: ['carrot', 'carrots', 'gajar', 'गाजर'],
    category: 'VEGETABLES',
    defaultUnit: 'g',
    isPantryBasic: false,
    matchTerms: ['carrots', 'gajar', 'carrot'],
    substituteKeys: ['green_peas'],
  },
  {
    ingredientKey: 'mushroom',
    displayName: 'Fresh Button Mushrooms',
    aliases: ['mushroom', 'mushrooms', 'khumb', 'khumbi', 'button mushroom', 'मशरूम'],
    category: 'VEGETABLES',
    defaultUnit: 'g',
    isPantryBasic: false,
    matchTerms: ['button mushrooms', 'mushroom'],
    substituteKeys: ['paneer', 'capsicum'],
  },
  {
    ingredientKey: 'ginger',
    displayName: 'Fresh Ginger Root (Adrak)',
    aliases: ['ginger', 'adrak', 'fresh ginger', 'अदरक'],
    category: 'VEGETABLES',
    defaultUnit: 'g',
    isPantryBasic: true,
    matchTerms: ['ginger', 'adrak'],
    substituteKeys: [],
  },
  {
    ingredientKey: 'garlic',
    displayName: 'Organic Garlic Bulbs (Lahsun)',
    aliases: ['garlic', 'lahsun', 'lasun', 'garlic cloves', 'लहसुन'],
    category: 'VEGETABLES',
    defaultUnit: 'g',
    isPantryBasic: true,
    matchTerms: ['garlic', 'lahsun'],
    substituteKeys: [],
  },
  {
    ingredientKey: 'green_chilli',
    displayName: 'Green Chillies (Hari Mirch)',
    aliases: ['green chilli', 'green chillies', 'hari mirch', 'mirch', 'mirchi', 'हरी मिर्च'],
    category: 'VEGETABLES',
    defaultUnit: 'g',
    isPantryBasic: true,
    matchTerms: ['green chillies', 'chilli'],
    substituteKeys: ['chilli_powder'],
  },
  {
    ingredientKey: 'coriander_leaves',
    displayName: 'Fresh Coriander Leaves (Dhaniya)',
    aliases: ['coriander leaves', 'dhaniya', 'dhania', 'cilantro', 'hara dhaniya', 'धनिया पत्ती'],
    category: 'VEGETABLES',
    defaultUnit: 'g',
    isPantryBasic: false,
    matchTerms: ['coriander leaves', 'dhaniya'],
    substituteKeys: ['mint_leaves'],
  },
  {
    ingredientKey: 'mint_leaves',
    displayName: 'Fresh Mint Leaves (Pudina)',
    aliases: ['mint', 'mint leaves', 'pudina', 'पुदीना'],
    category: 'VEGETABLES',
    defaultUnit: 'g',
    isPantryBasic: false,
    matchTerms: ['mint leaves', 'pudina'],
    substituteKeys: ['coriander_leaves'],
  },
  {
    ingredientKey: 'lemon',
    displayName: 'Fresh Juicy Lemons (Nimbu)',
    aliases: ['lemon', 'lemons', 'nimbu', 'nimboo', 'lime', 'नींबू'],
    category: 'VEGETABLES',
    defaultUnit: 'piece',
    isPantryBasic: false,
    matchTerms: ['lemons', 'lemon'],
    substituteKeys: ['curd'],
  },
  {
    ingredientKey: 'sweet_corn',
    displayName: 'Organic Sweet Corn',
    aliases: ['sweet corn', 'corn', 'makka', 'bhutta'],
    category: 'INSTANT_FROZEN_FOOD',
    defaultUnit: 'g',
    isPantryBasic: false,
    matchTerms: ['sweet corn', 'corn'],
    substituteKeys: ['green_peas'],
  },

  // ── Fruits & Drinks ────────────────────────────────────────────────────────
  {
    ingredientKey: 'apple',
    displayName: 'Shimla Royal Apples',
    aliases: ['apple', 'apples', 'seb', 'सेब'],
    category: 'FRUITS_VEGETABLES',
    defaultUnit: 'g',
    isPantryBasic: false,
    matchTerms: ['apples', 'apple'],
    substituteKeys: ['banana', 'guava'],
  },
  {
    ingredientKey: 'banana',
    displayName: 'Cavendish Bananas',
    aliases: ['banana', 'bananas', 'kela', 'केला'],
    category: 'FRUITS_VEGETABLES',
    defaultUnit: 'g',
    isPantryBasic: false,
    matchTerms: ['bananas', 'banana'],
    substituteKeys: ['apple', 'papaya'],
  },
  {
    ingredientKey: 'grapes',
    displayName: 'Seedless Green Grapes',
    aliases: ['grapes', 'angoor', 'अंगूर'],
    category: 'FRUITS_VEGETABLES',
    defaultUnit: 'g',
    isPantryBasic: false,
    matchTerms: ['grapes'],
    substituteKeys: ['pomegranate'],
  },
  {
    ingredientKey: 'orange',
    displayName: 'Nagpur Oranges',
    aliases: ['orange', 'oranges', 'santara', 'narangi', 'संतरा'],
    category: 'FRUITS_VEGETABLES',
    defaultUnit: 'g',
    isPantryBasic: false,
    matchTerms: ['nagpur oranges', 'oranges'],
    substituteKeys: ['orange_juice'],
  },
  {
    ingredientKey: 'pomegranate',
    displayName: 'Ruby Pomegranate (Anar)',
    aliases: ['pomegranate', 'anar', 'anaar', 'अनार'],
    category: 'FRUITS_VEGETABLES',
    defaultUnit: 'g',
    isPantryBasic: false,
    matchTerms: ['pomegranate', 'anar'],
    substituteKeys: ['grapes'],
  },
  {
    ingredientKey: 'guava',
    displayName: 'Thai Guava (Amrood)',
    aliases: ['guava', 'amrood', 'amrud', 'अमरूद'],
    category: 'FRUITS_VEGETABLES',
    defaultUnit: 'g',
    isPantryBasic: false,
    matchTerms: ['guava', 'amrood'],
    substituteKeys: ['apple'],
  },
  {
    ingredientKey: 'papaya',
    displayName: 'Ripe Honey Papaya',
    aliases: ['papaya', 'papita', 'पपीता'],
    category: 'FRUITS_VEGETABLES',
    defaultUnit: 'g',
    isPantryBasic: false,
    matchTerms: ['papaya'],
    substituteKeys: ['banana'],
  },
  {
    ingredientKey: 'orange_juice',
    displayName: 'Cold Pressed Orange Juice',
    aliases: ['orange juice', 'juice', 'fruit juice'],
    category: 'COLD_DRINKS_JUICES',
    defaultUnit: 'ml',
    isPantryBasic: false,
    matchTerms: ['orange juice'],
    substituteKeys: ['coconut_water', 'orange'],
  },
  {
    ingredientKey: 'coconut_water',
    displayName: 'Tender Coconut Water',
    aliases: ['coconut water', 'nariyal pani', 'tender coconut'],
    category: 'COLD_DRINKS_JUICES',
    defaultUnit: 'ml',
    isPantryBasic: false,
    matchTerms: ['coconut water'],
    substituteKeys: ['orange_juice'],
  },

  // ── Grains, Flours, Bakery & Pulses ───────────────────────────────────────
  {
    ingredientKey: 'basmati_rice',
    displayName: 'Aged Basmati Rice',
    aliases: ['basmati rice', 'rice', 'chawal', 'chaval', 'चावल'],
    category: 'GRAINS',
    defaultUnit: 'g',
    isPantryBasic: false,
    matchTerms: ['basmati rice', 'rice'],
    substituteKeys: ['poha'],
  },
  {
    ingredientKey: 'atta',
    displayName: 'Chakki Whole Wheat Atta',
    aliases: ['atta', 'wheat flour', 'gehu atta', 'flour', 'roti atta', 'आटा'],
    category: 'GRAINS',
    defaultUnit: 'g',
    isPantryBasic: false,
    matchTerms: ['whole wheat atta', 'atta'],
    substituteKeys: ['maida'],
  },
  {
    ingredientKey: 'maida',
    displayName: 'Refined Wheat Flour (Maida)',
    aliases: ['maida', 'all purpose flour', 'refined flour', 'मैदा'],
    category: 'GRAINS',
    defaultUnit: 'g',
    isPantryBasic: false,
    matchTerms: ['maida', 'all-purpose flour'],
    substituteKeys: ['atta', 'besan'],
  },
  {
    ingredientKey: 'besan',
    displayName: 'Chana Besan (Gram Flour)',
    aliases: ['besan', 'gram flour', 'chickpea flour', 'बेसन'],
    category: 'GRAINS',
    defaultUnit: 'g',
    isPantryBasic: false,
    matchTerms: ['besan'],
    substituteKeys: ['sattu', 'atta'],
  },
  {
    ingredientKey: 'sattu',
    displayName: 'Pure Chana Sattu',
    aliases: ['sattu', 'chana sattu', 'सत्तू'],
    category: 'GRAINS',
    defaultUnit: 'g',
    isPantryBasic: false,
    matchTerms: ['sattu'],
    substituteKeys: ['besan'],
  },
  {
    ingredientKey: 'sooji',
    displayName: 'Roasted Sooji / Rava',
    aliases: ['sooji', 'suji', 'rava', 'semolina', 'सूजी', 'रवा'],
    category: 'GRAINS',
    defaultUnit: 'g',
    isPantryBasic: false,
    matchTerms: ['sooji', 'rava', 'semolina'],
    substituteKeys: ['poha'],
  },
  {
    ingredientKey: 'poha',
    displayName: 'Thick Poha (Flattened Rice)',
    aliases: ['poha', 'chivda', 'chura', 'flattened rice', 'पोहा'],
    category: 'GRAINS',
    defaultUnit: 'g',
    isPantryBasic: false,
    matchTerms: ['poha'],
    substituteKeys: ['sooji', 'basmati_rice'],
  },
  {
    ingredientKey: 'oats',
    displayName: 'Rolled Oats',
    aliases: ['oats', 'rolled oats', 'masala oats'],
    category: 'DAIRY_BREAKFAST',
    defaultUnit: 'g',
    isPantryBasic: false,
    matchTerms: ['rolled oats', 'oats'],
    substituteKeys: ['poha', 'sooji'],
  },
  {
    ingredientKey: 'bread',
    displayName: 'Whole Wheat Brown Bread',
    aliases: ['bread', 'brown bread', 'sandwich bread', 'ब्रेड'],
    category: 'BAKERY',
    defaultUnit: 'piece',
    isPantryBasic: false,
    matchTerms: ['brown bread', 'bread'],
    substituteKeys: ['pav'],
  },
  {
    ingredientKey: 'pav',
    displayName: 'Eggless Butter Pav',
    aliases: ['pav', 'pao', 'ladi pav', 'buns', 'पाव'],
    category: 'BAKERY',
    defaultUnit: 'piece',
    isPantryBasic: false,
    matchTerms: ['butter pav', 'pav'],
    substituteKeys: ['bread'],
  },
  {
    ingredientKey: 'idli_dosa_batter',
    displayName: 'Fresh Idli & Dosa Batter',
    aliases: ['idli batter', 'dosa batter', 'idli dosa batter', 'batter'],
    category: 'INSTANT_FROZEN_FOOD',
    defaultUnit: 'g',
    isPantryBasic: false,
    matchTerms: ['idli & dosa batter', 'idli'],
    substituteKeys: ['sooji'],
  },
  {
    ingredientKey: 'noodles',
    displayName: 'Masala Instant Noodles',
    aliases: ['noodles', 'maggi', 'instant noodles'],
    category: 'INSTANT_FROZEN_FOOD',
    defaultUnit: 'g',
    isPantryBasic: false,
    matchTerms: ['maggi', 'noodles'],
    substituteKeys: [],
  },
  {
    ingredientKey: 'toor_dal',
    displayName: 'Unpolished Toor / Arhar Dal',
    aliases: [
      'toor dal',
      'arhar dal',
      'tuvar dal',
      'yellow dal',
      'dal',
      'daal',
      'तूर दाल',
      'अरहर दाल',
    ],
    category: 'PULSES',
    defaultUnit: 'g',
    isPantryBasic: false,
    matchTerms: ['toor dal'],
    substituteKeys: ['moong_dal', 'chana_dal'],
  },
  {
    ingredientKey: 'moong_dal',
    displayName: 'Dhuli Moong Dal',
    aliases: ['moong dal', 'mung dal', 'yellow moong dal', 'मूंग दाल'],
    category: 'PULSES',
    defaultUnit: 'g',
    isPantryBasic: false,
    matchTerms: ['moong dal'],
    substituteKeys: ['toor_dal'],
  },
  {
    ingredientKey: 'chana_dal',
    displayName: 'Desi Chana Dal',
    aliases: ['chana dal', 'bengal gram', 'चना दाल'],
    category: 'PULSES',
    defaultUnit: 'g',
    isPantryBasic: false,
    matchTerms: ['chana dal'],
    substituteKeys: ['toor_dal'],
  },
  {
    ingredientKey: 'urad_dal',
    displayName: 'Dhuli Urad Dal',
    aliases: ['urad dal', 'white urad', 'black urad', 'kaali dal', 'उड़द दाल'],
    category: 'PULSES',
    defaultUnit: 'g',
    isPantryBasic: false,
    matchTerms: ['urad dal'],
    substituteKeys: ['rajma', 'chana_dal'],
  },
  {
    ingredientKey: 'kala_chana',
    displayName: 'Desi Kala Chana / Chickpeas',
    aliases: ['kala chana', 'chana', 'chole', 'chhole', 'chickpeas', 'kabuli chana', 'चना', 'छोले'],
    category: 'PULSES',
    defaultUnit: 'g',
    isPantryBasic: false,
    matchTerms: ['kala chana', 'chana'],
    substituteKeys: ['rajma', 'chana_dal'],
  },
  {
    ingredientKey: 'rajma',
    displayName: 'Chitra Rajma (Red Kidney Beans)',
    aliases: ['rajma', 'chitra rajma', 'kidney beans', 'राजमा'],
    category: 'PULSES',
    defaultUnit: 'g',
    isPantryBasic: false,
    matchTerms: ['rajma'],
    substituteKeys: ['kala_chana'],
  },

  // ── Oils, Ghee, Spices, Sweeteners & Dry Fruits (Pantry Basics marked true) ─
  {
    ingredientKey: 'ghee',
    displayName: 'Pure Desi Cow Ghee',
    aliases: ['ghee', 'desi ghee', 'cow ghee', 'clarified butter', 'घी'],
    category: 'OILS',
    defaultUnit: 'ml',
    isPantryBasic: true,
    matchTerms: ['cow ghee', 'ghee'],
    substituteKeys: ['butter', 'sunflower_oil'],
  },
  {
    ingredientKey: 'mustard_oil',
    displayName: 'Kachi Ghani Mustard Oil',
    aliases: ['mustard oil', 'sarson oil', 'sarson ka tel', 'sarso tel', 'सरसों का तेल'],
    category: 'OILS',
    defaultUnit: 'ml',
    isPantryBasic: true,
    matchTerms: ['mustard oil'],
    substituteKeys: ['sunflower_oil', 'ghee'],
  },
  {
    ingredientKey: 'sunflower_oil',
    displayName: 'Refined Cooking Oil',
    aliases: ['oil', 'cooking oil', 'sunflower oil', 'refined oil', 'vegetable oil', 'tel', 'तेल'],
    category: 'OILS',
    defaultUnit: 'ml',
    isPantryBasic: true,
    matchTerms: ['sunflower oil', 'oil'],
    substituteKeys: ['mustard_oil', 'ghee'],
  },
  {
    ingredientKey: 'jeera',
    displayName: 'Whole Cumin Seeds (Jeera)',
    aliases: ['jeera', 'cumin', 'cumin seeds', 'zeera', 'जीरा'],
    category: 'SPICES',
    defaultUnit: 'tsp',
    isPantryBasic: true,
    matchTerms: ['cumin seeds', 'jeera'],
    substituteKeys: ['garam_masala'],
  },
  {
    ingredientKey: 'turmeric',
    displayName: 'Salem Turmeric Powder (Haldi)',
    aliases: ['turmeric', 'haldi', 'turmeric powder', 'हल्दी'],
    category: 'SPICES',
    defaultUnit: 'tsp',
    isPantryBasic: true,
    matchTerms: ['turmeric', 'haldi'],
    substituteKeys: [],
  },
  {
    ingredientKey: 'chilli_powder',
    displayName: 'Kashmiri Red Chilli Powder',
    aliases: ['chilli powder', 'red chilli powder', 'lal mirch', 'mirch powder', 'लाल मिर्च'],
    category: 'SPICES',
    defaultUnit: 'tsp',
    isPantryBasic: true,
    matchTerms: ['red chilli powder', 'chilli powder'],
    substituteKeys: ['green_chilli'],
  },
  {
    ingredientKey: 'garam_masala',
    displayName: 'Royal Shahi Garam Masala',
    aliases: ['garam masala', 'shahi masala', 'masala', 'गरम मसाला'],
    category: 'SPICES',
    defaultUnit: 'tsp',
    isPantryBasic: true,
    matchTerms: ['garam masala'],
    substituteKeys: ['jeera'],
  },
  {
    ingredientKey: 'salt',
    displayName: 'Iodized Table Salt (Namak)',
    aliases: ['salt', 'namak', 'table salt', 'tata salt', 'नमक'],
    category: 'SPICES',
    defaultUnit: 'tsp',
    isPantryBasic: true,
    matchTerms: ['tata salt', 'iodized salt', 'salt'],
    substituteKeys: ['rock_salt'],
  },
  {
    ingredientKey: 'rock_salt',
    displayName: 'Himalayan Rock Salt (Sendha Namak)',
    aliases: ['rock salt', 'sendha namak', 'vrat salt', 'pink salt', 'सेंधा नमक'],
    category: 'SPICES',
    defaultUnit: 'tsp',
    isPantryBasic: true,
    matchTerms: ['rock salt', 'sendha namak'],
    substituteKeys: ['salt'],
  },
  {
    ingredientKey: 'honey',
    displayName: 'Raw Forest Honey (Shahad)',
    aliases: ['honey', 'shahad', 'शहद'],
    category: 'CONDIMENTS',
    defaultUnit: 'ml',
    isPantryBasic: true,
    matchTerms: ['honey'],
    substituteKeys: [],
  },
  {
    ingredientKey: 'cashew',
    displayName: 'Whole Jumbo Cashews (Kaju)',
    aliases: ['cashew', 'cashews', 'kaju', 'काजू'],
    category: 'MASALA_DRY_FRUITS',
    defaultUnit: 'g',
    isPantryBasic: false,
    matchTerms: ['cashews', 'kaju'],
    substituteKeys: ['almond'],
  },
  {
    ingredientKey: 'almond',
    displayName: 'California Almonds (Badam)',
    aliases: ['almond', 'almonds', 'badam', 'बादाम'],
    category: 'MASALA_DRY_FRUITS',
    defaultUnit: 'g',
    isPantryBasic: false,
    matchTerms: ['almonds', 'badam'],
    substituteKeys: ['cashew'],
  },
  {
    ingredientKey: 'raisins',
    displayName: 'Golden Raisins (Kishmish)',
    aliases: ['raisin', 'raisins', 'kishmish', 'किशमिश'],
    category: 'MASALA_DRY_FRUITS',
    defaultUnit: 'g',
    isPantryBasic: false,
    matchTerms: ['raisins', 'kishmish'],
    substituteKeys: ['cashew'],
  },
  {
    ingredientKey: 'aloo_bhujia',
    displayName: 'Aloo Bhujia Sev',
    aliases: ['bhujia', 'sev', 'aloo bhujia', 'namkeen'],
    category: 'SNACKS_MUNCHIES',
    defaultUnit: 'g',
    isPantryBasic: false,
    matchTerms: ['aloo bhujia', 'bhujia'],
    substituteKeys: [],
  },
  {
    ingredientKey: 'makhana',
    displayName: 'Roasted Makhana (Fox Nuts)',
    aliases: ['makhana', 'fox nuts', 'phool makhana', 'मखाना'],
    category: 'SNACKS_MUNCHIES',
    defaultUnit: 'g',
    isPantryBasic: false,
    matchTerms: ['makhana'],
    substituteKeys: ['cashew'],
  },
  {
    ingredientKey: 'biscuits',
    displayName: 'Parle-G Gold Biscuits',
    aliases: ['biscuit', 'biscuits', 'parle g'],
    category: 'SNACKS_MUNCHIES',
    defaultUnit: 'g',
    isPantryBasic: false,
    matchTerms: ['parle-g', 'biscuits'],
    substituteKeys: ['khakhra'],
  },
  {
    ingredientKey: 'khakhra',
    displayName: 'Gujarati Methi Khakhra',
    aliases: ['khakhra', 'methi khakhra'],
    category: 'SNACKS_MUNCHIES',
    defaultUnit: 'g',
    isPantryBasic: false,
    matchTerms: ['khakhra'],
    substituteKeys: ['biscuits'],
  },
  // ── Non-pantry aliases for dishes using spices not stocked separately ─────
  {
    ingredientKey: 'kasuri_methi',
    displayName: 'Kasuri Methi (Dried Fenugreek)',
    aliases: ['kasuri methi', 'kasoori methi', 'dried fenugreek'],
    category: 'SPICES',
    defaultUnit: 'tsp',
    isPantryBasic: true,
    matchTerms: ['kasuri methi'],
    substituteKeys: ['coriander_leaves'],
  },
  {
    ingredientKey: 'hing',
    displayName: 'Asafoetida (Hing)',
    aliases: ['hing', 'heeng', 'asafoetida'],
    category: 'SPICES',
    defaultUnit: 'tsp',
    isPantryBasic: true,
    matchTerms: ['hing', 'asafoetida'],
    substituteKeys: ['jeera'],
  },
  {
    ingredientKey: 'coriander_powder',
    displayName: 'Coriander Powder (Dhaniya Powder)',
    aliases: ['coriander powder', 'dhania powder', 'dhaniya powder'],
    category: 'SPICES',
    defaultUnit: 'tsp',
    isPantryBasic: true,
    matchTerms: ['coriander powder', 'garam masala'],
    substituteKeys: ['garam_masala'],
  },
  {
    ingredientKey: 'sugar',
    displayName: 'Sugar (Cheeni)',
    aliases: ['sugar', 'cheeni', 'shakkar'],
    category: 'SPICES',
    defaultUnit: 'g',
    isPantryBasic: true,
    matchTerms: ['sugar'],
    substituteKeys: ['honey'],
  },
  // ── Personal Care, Household, Baby & Pet Catalog Items ────────────────────
  {
    ingredientKey: 'bathing_soap',
    displayName: 'Neem & Aloe Herbal Bathing Soap',
    aliases: ['soap', 'bathing soap', 'neem soap', 'sabun'],
    category: 'PERSONAL_CARE',
    defaultUnit: 'piece',
    isPantryBasic: false,
    matchTerms: ['bathing soap', 'neem & aloe'],
    substituteKeys: [],
  },
  {
    ingredientKey: 'floor_cleaner',
    displayName: 'Citrus Floor Cleaner Liquid',
    aliases: ['floor cleaner', 'phenyl', 'cleaner'],
    category: 'HOUSEHOLD_ESSENTIALS',
    defaultUnit: 'ml',
    isPantryBasic: false,
    matchTerms: ['floor cleaner'],
    substituteKeys: [],
  },
  {
    ingredientKey: 'baby_cereal',
    displayName: 'Organic Ragi Baby Cereal',
    aliases: ['baby cereal', 'ragi cereal', 'cerelac'],
    category: 'BABY_CARE',
    defaultUnit: 'g',
    isPantryBasic: false,
    matchTerms: ['baby cereal', 'ragi'],
    substituteKeys: ['oats'],
  },
  {
    ingredientKey: 'dog_biscuits',
    displayName: 'Peanut Butter Dog Biscuits',
    aliases: ['dog biscuits', 'dog treats', 'pet treats'],
    category: 'PET_CARE',
    defaultUnit: 'g',
    isPantryBasic: false,
    matchTerms: ['dog biscuits', 'dog'],
    substituteKeys: [],
  },
];

export const SEED_CANONICAL_INGREDIENTS: SeedCanonicalIngredient[] =
  RAW_CANONICAL_INGREDIENTS.map(enrichCanonicalSeed);

export function resolveIngredientMappingForProduct(
  name: string,
  aliases: string[] = [],
  explicitIngredientId?: string
): { ingredientId: string; ingredientKeys: string[] } {
  const explicit = explicitIngredientId?.trim().toLowerCase();
  if (explicit) {
    const matched = SEED_CANONICAL_INGREDIENTS.find(
      (item) =>
        item.ingredientId === explicit || item.ingredientKey === explicit.replace(/^ing_/, '')
    );
    if (matched) {
      return { ingredientId: matched.ingredientId, ingredientKeys: [matched.ingredientKey] };
    }
    const cleanKey = explicit.replace(/^ing_/, '').replace(/[^a-z0-9_]+/g, '_');
    return {
      ingredientId: explicit.startsWith('ing_') ? explicit : `ing_${cleanKey}`,
      ingredientKeys: [cleanKey],
    };
  }

  const normalizedHay = [name, ...aliases]
    .join(' ')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  let bestScore = 0;
  let best: SeedCanonicalIngredient | null = null;

  for (const ing of SEED_CANONICAL_INGREDIENTS) {
    const candidates = [ing.ingredientKey.replace(/_/g, ' '), ...ing.matchTerms, ...ing.aliases]
      .map((term) =>
        term
          .toLowerCase()
          .replace(/[^a-z0-9\s]/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
      )
      .filter((term) => term.length >= 2);

    for (const term of candidates) {
      if (normalizedHay === term) {
        return { ingredientId: ing.ingredientId, ingredientKeys: [ing.ingredientKey] };
      }
      const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(`(?:^|\\s)${escaped}(?:\\s|$)`, 'i');
      if (regex.test(normalizedHay)) {
        const score = term.length + (ing.matchTerms.some((m) => m.toLowerCase() === term) ? 20 : 0);
        if (score > bestScore) {
          bestScore = score;
          best = ing;
        }
      }
    }
  }

  if (best) {
    return { ingredientId: best.ingredientId, ingredientKeys: [best.ingredientKey] };
  }

  const slug =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'custom_item';
  return { ingredientId: `ing_${slug}`, ingredientKeys: [slug] };
}
