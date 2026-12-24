import { IRecipeIngredient } from './recipe-plan.model.js';

export interface SeedRecipe {
  dishKey: string;
  dishName: string;
  aliases: string[];
  cuisine: string;
  servingsBase: number;
  needsReview: boolean;
  ingredients: IRecipeIngredient[];
}

type IngTuple = [
  key: string,
  name: string,
  qtyPerServing: number,
  unit: IRecipeIngredient['unit'],
  role?: IRecipeIngredient['role'],
  scale?: 'linear' | 'sub',
  alt?: string[],
];

const ing = ([
  key,
  name,
  qtyPerServing,
  unit,
  role = 'core',
  scale,
  alt,
]: IngTuple): IRecipeIngredient => {
  const legacyScale =
    scale || (unit === 'tsp' || unit === 'tbsp' || role === 'pantry' ? 'sub' : 'linear');
  return {
    key,
    name,
    qtyPerServing,
    qtyBase4: Math.max(0.25, Number((qtyPerServing * 4).toFixed(2))),
    unit,
    role,
    scaling: legacyScale === 'sub' ? 'gentle' : 'linear',
    scale: legacyScale,
    ...(alt ? { alt } : {}),
  };
};

const r = (
  dishKey: string,
  dishName: string,
  cuisine: string,
  aliases: string[],
  items: IngTuple[],
  servingsBase = 4
): SeedRecipe => ({
  dishKey,
  dishName,
  cuisine,
  aliases: Array.from(
    new Set([
      dishName.toLowerCase(),
      dishKey.replace(/_/g, ' '),
      ...aliases.map((a) => a.toLowerCase()),
    ])
  ),
  servingsBase,
  needsReview: true,
  ingredients: items.map(ing),
});

export const SEED_RECIPES: SeedRecipe[] = [
  // ── 1–20: Paneer Specials ──────────────────────────────────────────────────
  r(
    'paneer_butter_masala',
    'Paneer Butter Masala',
    'North Indian',
    ['pbm', 'paneer makhani', 'butter paneer', 'पनीर बटर मसाला'],
    [
      ['paneer', 'Fresh Malai Paneer', 100, 'g'],
      ['butter', 'Salted Table Butter', 15, 'g'],
      ['tomato', 'Country Red Tomatoes', 125, 'g'],
      ['onion', 'Red Onions', 75, 'g'],
      ['cashew', 'Whole Cashews', 10, 'g', 'optional'],
      ['cream', 'Fresh Dairy Cream', 15, 'ml', 'optional', 'sub', ['milk', 'curd']],
      ['ginger', 'Fresh Ginger', 5, 'g', 'pantry'],
      ['garlic', 'Garlic Cloves', 5, 'g', 'pantry'],
      ['garam_masala', 'Garam Masala', 1, 'tsp', 'pantry'],
      ['chilli_powder', 'Kashmiri Red Chilli Powder', 1, 'tsp', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'paneer_bhurji',
    'Paneer Bhurji',
    'North Indian',
    ['paneer bhurjee', 'scrambled paneer', 'पनीर भुर्जी'],
    [
      ['paneer', 'Fresh Malai Paneer', 90, 'g'],
      ['onion', 'Red Onions', 75, 'g'],
      ['tomato', 'Country Red Tomatoes', 75, 'g'],
      ['capsicum', 'Green Capsicum', 30, 'g', 'optional'],
      ['green_chilli', 'Green Chillies', 5, 'g', 'pantry'],
      ['coriander_leaves', 'Fresh Coriander Leaves', 10, 'g', 'optional'],
      ['turmeric', 'Turmeric Powder', 0.5, 'tsp', 'pantry'],
      ['jeera', 'Whole Cumin Seeds', 0.5, 'tsp', 'pantry'],
      ['sunflower_oil', 'Refined Cooking Oil', 10, 'ml', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'palak_paneer',
    'Palak Paneer',
    'North Indian',
    ['saag paneer', 'spinach paneer', 'पालक पनीर'],
    [
      ['spinach', 'Baby Spinach (Palak)', 150, 'g'],
      ['paneer', 'Fresh Malai Paneer', 90, 'g'],
      ['onion', 'Red Onions', 60, 'g'],
      ['tomato', 'Country Red Tomatoes', 60, 'g'],
      ['garlic', 'Garlic Cloves', 8, 'g', 'pantry'],
      ['ginger', 'Fresh Ginger', 5, 'g', 'pantry'],
      ['ghee', 'Pure Desi Cow Ghee', 12, 'ml', 'pantry'],
      ['jeera', 'Whole Cumin Seeds', 1, 'tsp', 'pantry'],
      ['garam_masala', 'Garam Masala', 0.5, 'tsp', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'matar_paneer',
    'Matar Paneer',
    'North Indian',
    ['mutter paneer', 'paneer matar', 'मटर पनीर'],
    [
      ['paneer', 'Fresh Malai Paneer', 90, 'g'],
      ['green_peas', 'Farm Fresh Green Peas', 75, 'g'],
      ['tomato', 'Country Red Tomatoes', 100, 'g'],
      ['onion', 'Red Onions', 75, 'g'],
      ['ginger', 'Fresh Ginger', 5, 'g', 'pantry'],
      ['garlic', 'Garlic Cloves', 5, 'g', 'pantry'],
      ['turmeric', 'Turmeric Powder', 0.5, 'tsp', 'pantry'],
      ['garam_masala', 'Garam Masala', 1, 'tsp', 'pantry'],
      ['sunflower_oil', 'Refined Cooking Oil', 12, 'ml', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'kadai_paneer',
    'Kadai Paneer',
    'North Indian',
    ['karahi paneer', 'kadhai paneer', 'कढ़ाई पनीर'],
    [
      ['paneer', 'Fresh Malai Paneer', 100, 'g'],
      ['capsicum', 'Green Capsicum', 60, 'g'],
      ['onion', 'Red Onions', 75, 'g'],
      ['tomato', 'Country Red Tomatoes', 100, 'g'],
      ['ginger', 'Fresh Ginger', 5, 'g', 'pantry'],
      ['garlic', 'Garlic Cloves', 5, 'g', 'pantry'],
      ['chilli_powder', 'Kashmiri Red Chilli Powder', 1, 'tsp', 'pantry'],
      ['garam_masala', 'Garam Masala', 1, 'tsp', 'pantry'],
      ['sunflower_oil', 'Refined Cooking Oil', 12, 'ml', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'shahi_paneer',
    'Shahi Paneer',
    'North Indian',
    ['royal paneer curry', 'शाही पनीर'],
    [
      ['paneer', 'Fresh Malai Paneer', 100, 'g'],
      ['tomato', 'Country Red Tomatoes', 100, 'g'],
      ['onion', 'Red Onions', 60, 'g'],
      ['cashew', 'Whole Cashews', 15, 'g'],
      ['milk', 'Full Cream Milk', 40, 'ml'],
      ['ghee', 'Pure Desi Cow Ghee', 12, 'ml', 'pantry'],
      ['garam_masala', 'Garam Masala', 1, 'tsp', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'paneer_tikka_masala',
    'Paneer Tikka Masala',
    'North Indian',
    ['paneer tikka curry'],
    [
      ['paneer', 'Fresh Malai Paneer', 100, 'g'],
      ['curd', 'Set Dahi / Curd', 40, 'g'],
      ['capsicum', 'Green Capsicum', 45, 'g'],
      ['onion', 'Red Onions', 75, 'g'],
      ['tomato', 'Country Red Tomatoes', 100, 'g'],
      ['butter', 'Salted Table Butter', 10, 'g'],
      ['chilli_powder', 'Kashmiri Red Chilli Powder', 1, 'tsp', 'pantry'],
      ['garam_masala', 'Garam Masala', 1, 'tsp', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'paneer_do_pyaza',
    'Paneer Do Pyaza',
    'North Indian',
    ['paneer dopiaza'],
    [
      ['paneer', 'Fresh Malai Paneer', 90, 'g'],
      ['onion', 'Red Onions', 120, 'g'],
      ['tomato', 'Country Red Tomatoes', 75, 'g'],
      ['ginger', 'Fresh Ginger', 5, 'g', 'pantry'],
      ['jeera', 'Whole Cumin Seeds', 0.5, 'tsp', 'pantry'],
      ['turmeric', 'Turmeric Powder', 0.5, 'tsp', 'pantry'],
      ['garam_masala', 'Garam Masala', 1, 'tsp', 'pantry'],
      ['sunflower_oil', 'Refined Cooking Oil', 12, 'ml', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'paneer_lababdar',
    'Paneer Lababdar',
    'North Indian',
    ['lababdar paneer'],
    [
      ['paneer', 'Fresh Malai Paneer', 100, 'g'],
      ['tomato', 'Country Red Tomatoes', 120, 'g'],
      ['onion', 'Red Onions', 75, 'g'],
      ['capsicum', 'Green Capsicum', 30, 'g', 'optional'],
      ['cashew', 'Whole Cashews', 10, 'g'],
      ['butter', 'Salted Table Butter', 12, 'g'],
      ['garam_masala', 'Garam Masala', 1, 'tsp', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'chilli_paneer',
    'Chilli Paneer',
    'Indo-Chinese',
    ['paneer chilli', 'chili paneer', 'चिली पनीर'],
    [
      ['paneer', 'Fresh Malai Paneer', 100, 'g'],
      ['capsicum', 'Green Capsicum', 75, 'g'],
      ['onion', 'Red Onions', 75, 'g'],
      ['garlic', 'Garlic Cloves', 10, 'g', 'pantry'],
      ['ginger', 'Fresh Ginger', 5, 'g', 'pantry'],
      ['green_chilli', 'Green Chillies', 10, 'g', 'pantry'],
      ['maida', 'Refined Wheat Flour', 20, 'g'],
      ['sunflower_oil', 'Refined Cooking Oil', 15, 'ml', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'paneer_paratha',
    'Paneer Paratha',
    'North Indian',
    ['stuffed paneer paratha', 'पनीर पराठा'],
    [
      ['atta', 'Chakki Whole Wheat Atta', 100, 'g'],
      ['paneer', 'Fresh Malai Paneer', 75, 'g'],
      ['onion', 'Red Onions', 30, 'g'],
      ['coriander_leaves', 'Fresh Coriander Leaves', 10, 'g', 'optional'],
      ['green_chilli', 'Green Chillies', 5, 'g', 'pantry'],
      ['ghee', 'Pure Desi Cow Ghee', 15, 'ml', 'pantry'],
      ['jeera', 'Whole Cumin Seeds', 0.5, 'tsp', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'paneer_pakora',
    'Paneer Pakora',
    'Snacks',
    ['paneer pakoda', 'paneer fritters'],
    [
      ['paneer', 'Fresh Malai Paneer', 80, 'g'],
      ['besan', 'Chana Besan', 60, 'g'],
      ['turmeric', 'Turmeric Powder', 0.5, 'tsp', 'pantry'],
      ['chilli_powder', 'Red Chilli Powder', 0.5, 'tsp', 'pantry'],
      ['garam_masala', 'Garam Masala', 0.5, 'tsp', 'pantry'],
      ['sunflower_oil', 'Refined Cooking Oil', 25, 'ml', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'paneer_pulao',
    'Paneer Pulao',
    'North Indian',
    ['royal paneer pulao', 'matar paneer pulao', 'पनीर पुलाव'],
    [
      ['basmati_rice', 'Royal Aged Basmati Rice', 100, 'g'],
      ['paneer', 'Fresh Malai Paneer', 75, 'g'],
      ['green_peas', 'Farm Fresh Green Peas', 50, 'g'],
      ['onion', 'Red Onions', 50, 'g'],
      ['ghee', 'Pure Desi Cow Ghee', 15, 'ml', 'pantry'],
      ['jeera', 'Whole Cumin Seeds', 1, 'tsp', 'pantry'],
      ['garam_masala', 'Garam Masala', 1, 'tsp', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'paneer_biryani',
    'Paneer Biryani',
    'Hyderabadi',
    ['hyderabadi paneer biryani', 'dum paneer biryani', 'पनीर बिरयानी'],
    [
      ['basmati_rice', 'Royal Aged Basmati Rice', 125, 'g'],
      ['paneer', 'Fresh Malai Paneer', 100, 'g'],
      ['curd', 'Set Dahi / Curd', 50, 'g'],
      ['onion', 'Red Onions', 100, 'g'],
      ['tomato', 'Country Red Tomatoes', 50, 'g'],
      ['mint_leaves', 'Fresh Mint Leaves', 15, 'g'],
      ['coriander_leaves', 'Fresh Coriander Leaves', 15, 'g', 'optional'],
      ['ghee', 'Pure Desi Cow Ghee', 15, 'ml', 'pantry'],
      ['garam_masala', 'Garam Masala', 1, 'tsp', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'paneer_sandwich',
    'Paneer Bhurji Sandwich',
    'Breakfast',
    ['grilled paneer sandwich', 'paneer toast'],
    [
      ['bread', 'Whole Wheat Brown Bread', 3, 'piece'],
      ['paneer', 'Fresh Malai Paneer', 75, 'g'],
      ['onion', 'Red Onions', 30, 'g'],
      ['tomato', 'Country Red Tomatoes', 30, 'g'],
      ['butter', 'Salted Table Butter', 12, 'g'],
      ['cheese', 'Processed Cheese Slices', 20, 'g', 'optional'],
      ['chilli_powder', 'Red Chilli Powder', 0.5, 'tsp', 'pantry'],
      ['salt', 'Iodized Salt', 0.5, 'tsp', 'pantry'],
    ]
  ),
  r(
    'khoya_paneer',
    'Khoya Matar Paneer',
    'North Indian',
    ['mawa paneer'],
    [
      ['paneer', 'Fresh Malai Paneer', 90, 'g'],
      ['green_peas', 'Farm Fresh Green Peas', 60, 'g'],
      ['milk', 'Full Cream Milk', 60, 'ml'],
      ['tomato', 'Country Red Tomatoes', 75, 'g'],
      ['cashew', 'Whole Cashews', 15, 'g'],
      ['ghee', 'Pure Desi Cow Ghee', 12, 'ml', 'pantry'],
      ['garam_masala', 'Garam Masala', 1, 'tsp', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'methi_malai_paneer',
    'Methi Malai Paneer',
    'North Indian',
    ['methi paneer'],
    [
      ['paneer', 'Fresh Malai Paneer', 90, 'g'],
      ['onion', 'Red Onions', 60, 'g'],
      ['milk', 'Full Cream Milk', 50, 'ml'],
      ['cashew', 'Whole Cashews', 15, 'g'],
      ['kasuri_methi', 'Dried Fenugreek Leaves', 1, 'tsp', 'pantry'],
      ['ghee', 'Pure Desi Cow Ghee', 10, 'ml', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'paneer_jalfrezi',
    'Paneer Jalfrezi',
    'North Indian',
    ['jalfrezi paneer'],
    [
      ['paneer', 'Fresh Malai Paneer', 90, 'g'],
      ['capsicum', 'Green Capsicum', 60, 'g'],
      ['carrot', 'Red Carrots', 40, 'g'],
      ['onion', 'Red Onions', 60, 'g'],
      ['tomato', 'Country Red Tomatoes', 80, 'g'],
      ['sunflower_oil', 'Refined Cooking Oil', 10, 'ml', 'pantry'],
      ['turmeric', 'Turmeric Powder', 0.5, 'tsp', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'mushroom_paneer',
    'Mushroom Paneer Masala',
    'North Indian',
    ['paneer mushroom'],
    [
      ['paneer', 'Fresh Malai Paneer', 75, 'g'],
      ['mushroom', 'Fresh Button Mushrooms', 75, 'g'],
      ['onion', 'Red Onions', 60, 'g'],
      ['tomato', 'Country Red Tomatoes', 80, 'g'],
      ['garlic', 'Garlic Cloves', 5, 'g', 'pantry'],
      ['garam_masala', 'Garam Masala', 1, 'tsp', 'pantry'],
      ['sunflower_oil', 'Refined Cooking Oil', 12, 'ml', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'paneer_korma',
    'Paneer Korma',
    'North Indian',
    ['paneer qorma', 'navratan paneer'],
    [
      ['paneer', 'Fresh Malai Paneer', 90, 'g'],
      ['curd', 'Set Dahi / Curd', 40, 'g'],
      ['onion', 'Red Onions', 60, 'g'],
      ['cashew', 'Whole Cashews', 15, 'g'],
      ['almond', 'California Almonds', 10, 'g', 'optional'],
      ['ghee', 'Pure Desi Cow Ghee', 12, 'ml', 'pantry'],
      ['garam_masala', 'Garam Masala', 1, 'tsp', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),

  // ── 21–35: Dals, Rajma, Chole & Legumes ───────────────────────────────────
  r(
    'dal_tadka',
    'Dal Tadka',
    'North Indian',
    ['dal fry', 'yellow dal', 'arhar dal', 'toor dal', 'दाल तड़का'],
    [
      ['toor_dal', 'Unpolished Toor Dal', 75, 'g'],
      ['tomato', 'Country Red Tomatoes', 60, 'g'],
      ['onion', 'Red Onions', 50, 'g'],
      ['garlic', 'Garlic Cloves', 8, 'g', 'pantry'],
      ['ginger', 'Fresh Ginger', 5, 'g', 'pantry'],
      ['green_chilli', 'Green Chillies', 5, 'g', 'pantry'],
      ['ghee', 'Pure Desi Cow Ghee', 12, 'ml', 'pantry'],
      ['jeera', 'Whole Cumin Seeds', 1, 'tsp', 'pantry'],
      ['turmeric', 'Turmeric Powder', 0.5, 'tsp', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'dal_makhani',
    'Dal Makhani',
    'North Indian',
    ['kaali dal', 'makhni dal', 'दाल मखनी'],
    [
      ['urad_dal', 'Dhuli Urad Dal', 75, 'g'],
      ['rajma', 'Chitra Rajma', 25, 'g'],
      ['butter', 'Salted Table Butter', 20, 'g'],
      ['tomato', 'Country Red Tomatoes', 100, 'g'],
      ['milk', 'Full Cream Milk', 40, 'ml', 'optional'],
      ['ginger', 'Fresh Ginger', 5, 'g', 'pantry'],
      ['garlic', 'Garlic Cloves', 5, 'g', 'pantry'],
      ['chilli_powder', 'Kashmiri Red Chilli Powder', 1, 'tsp', 'pantry'],
      ['garam_masala', 'Garam Masala', 0.5, 'tsp', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'moong_dal_tadka',
    'Moong Dal Tadka',
    'North Indian',
    ['yellow moong dal', 'मूंग दाल'],
    [
      ['moong_dal', 'Dhuli Moong Dal', 75, 'g'],
      ['tomato', 'Country Red Tomatoes', 50, 'g'],
      ['onion', 'Red Onions', 40, 'g'],
      ['ghee', 'Pure Desi Cow Ghee', 10, 'ml', 'pantry'],
      ['jeera', 'Whole Cumin Seeds', 1, 'tsp', 'pantry'],
      ['turmeric', 'Turmeric Powder', 0.5, 'tsp', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'chana_dal_fry',
    'Chana Dal Fry',
    'North Indian',
    ['chana dal tadka', 'चना दाल'],
    [
      ['chana_dal', 'Desi Chana Dal', 75, 'g'],
      ['onion', 'Red Onions', 50, 'g'],
      ['tomato', 'Country Red Tomatoes', 60, 'g'],
      ['ginger', 'Fresh Ginger', 5, 'g', 'pantry'],
      ['jeera', 'Whole Cumin Seeds', 1, 'tsp', 'pantry'],
      ['ghee', 'Pure Desi Cow Ghee', 12, 'ml', 'pantry'],
      ['turmeric', 'Turmeric Powder', 0.5, 'tsp', 'pantry'],
      ['garam_masala', 'Garam Masala', 0.5, 'tsp', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'dal_palak',
    'Dal Palak',
    'North Indian',
    ['spinach dal', 'palak dal', 'दाल पालक'],
    [
      ['toor_dal', 'Unpolished Toor Dal', 65, 'g'],
      ['spinach', 'Baby Spinach (Palak)', 100, 'g'],
      ['tomato', 'Country Red Tomatoes', 50, 'g'],
      ['garlic', 'Garlic Cloves', 8, 'g', 'pantry'],
      ['ghee', 'Pure Desi Cow Ghee', 10, 'ml', 'pantry'],
      ['jeera', 'Whole Cumin Seeds', 1, 'tsp', 'pantry'],
      ['turmeric', 'Turmeric Powder', 0.5, 'tsp', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'rajma_masala',
    'Rajma Masala',
    'North Indian',
    ['rajma curry', 'rajma chawal', 'राजमा चावल', 'राजमा'],
    [
      ['rajma', 'Chitra Rajma', 85, 'g'],
      ['basmati_rice', 'Royal Aged Basmati Rice', 90, 'g', 'optional'],
      ['tomato', 'Country Red Tomatoes', 100, 'g'],
      ['onion', 'Red Onions', 75, 'g'],
      ['ginger', 'Fresh Ginger', 5, 'g', 'pantry'],
      ['garlic', 'Garlic Cloves', 5, 'g', 'pantry'],
      ['jeera', 'Whole Cumin Seeds', 1, 'tsp', 'pantry'],
      ['garam_masala', 'Garam Masala', 1, 'tsp', 'pantry'],
      ['sunflower_oil', 'Refined Cooking Oil', 10, 'ml', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'chole_masala',
    'Chole Masala',
    'North Indian',
    ['chana masala', 'chhole', 'pindi chole', 'छोले'],
    [
      ['kala_chana', 'Desi Kala Chana / Chickpeas', 85, 'g'],
      ['tomato', 'Country Red Tomatoes', 100, 'g'],
      ['onion', 'Red Onions', 75, 'g'],
      ['ginger', 'Fresh Ginger', 5, 'g', 'pantry'],
      ['garlic', 'Garlic Cloves', 5, 'g', 'pantry'],
      ['garam_masala', 'Garam Masala', 1, 'tsp', 'pantry'],
      ['chilli_powder', 'Kashmiri Red Chilli Powder', 1, 'tsp', 'pantry'],
      ['sunflower_oil', 'Refined Cooking Oil', 12, 'ml', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'chole_bhature',
    'Chole Bhature',
    'North Indian',
    ['chana bhatura', 'छोले भटूरे'],
    [
      ['kala_chana', 'Desi Kala Chana / Chickpeas', 80, 'g'],
      ['maida', 'Refined Wheat Flour', 100, 'g'],
      ['curd', 'Set Dahi / Curd', 30, 'g'],
      ['sooji', 'Roasted Sooji / Rava', 15, 'g', 'optional'],
      ['tomato', 'Country Red Tomatoes', 80, 'g'],
      ['onion', 'Red Onions', 75, 'g'],
      ['garam_masala', 'Garam Masala', 1, 'tsp', 'pantry'],
      ['sunflower_oil', 'Refined Cooking Oil', 30, 'ml', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'kala_chana_curry',
    'Kala Chana Masala',
    'North Indian',
    ['black chana curry', 'ghugni'],
    [
      ['kala_chana', 'Desi Kala Chana', 80, 'g'],
      ['potato', 'Fresh Potatoes', 50, 'g', 'optional'],
      ['onion', 'Red Onions', 60, 'g'],
      ['tomato', 'Country Red Tomatoes', 60, 'g'],
      ['mustard_oil', 'Kachi Ghani Mustard Oil', 12, 'ml', 'pantry'],
      ['jeera', 'Whole Cumin Seeds', 1, 'tsp', 'pantry'],
      ['garam_masala', 'Garam Masala', 1, 'tsp', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'kadhi_pakora',
    'Punjabi Kadhi Pakora',
    'North Indian',
    ['kadhi chawal', 'dahi kadhi', 'कढ़ी पकौड़ा'],
    [
      ['curd', 'Set Dahi / Curd', 120, 'g'],
      ['besan', 'Chana Besan', 55, 'g'],
      ['onion', 'Red Onions', 50, 'g'],
      ['basmati_rice', 'Royal Aged Basmati Rice', 80, 'g', 'optional'],
      ['turmeric', 'Turmeric Powder', 1, 'tsp', 'pantry'],
      ['jeera', 'Whole Cumin Seeds', 1, 'tsp', 'pantry'],
      ['mustard_oil', 'Kachi Ghani Mustard Oil', 15, 'ml', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'dal_khichdi',
    'Moong Dal Khichdi',
    'Comfort Food',
    ['khichdi', 'tadka khichdi', 'खिचड़ी'],
    [
      ['basmati_rice', 'Royal Aged Basmati Rice', 75, 'g'],
      ['moong_dal', 'Dhuli Moong Dal', 50, 'g'],
      ['ghee', 'Pure Desi Cow Ghee', 15, 'ml', 'pantry'],
      ['tomato', 'Country Red Tomatoes', 40, 'g', 'optional'],
      ['jeera', 'Whole Cumin Seeds', 1, 'tsp', 'pantry'],
      ['turmeric', 'Turmeric Powder', 0.5, 'tsp', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'vegetable_khichdi',
    'Masala Vegetable Khichdi',
    'Comfort Food',
    ['veg khichdi', 'bihari khichdi'],
    [
      ['basmati_rice', 'Royal Aged Basmati Rice', 75, 'g'],
      ['moong_dal', 'Dhuli Moong Dal', 50, 'g'],
      ['potato', 'Fresh Potatoes', 40, 'g'],
      ['green_peas', 'Farm Fresh Green Peas', 40, 'g'],
      ['carrot', 'Red Carrots', 35, 'g'],
      ['cauliflower', 'Fresh Cauliflower', 40, 'g', 'optional'],
      ['ghee', 'Pure Desi Cow Ghee', 15, 'ml', 'pantry'],
      ['turmeric', 'Turmeric Powder', 0.5, 'tsp', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'gujarati_dal',
    'Gujarati Sweet & Tangy Dal',
    'Gujarati',
    ['gujarati toor dal'],
    [
      ['toor_dal', 'Unpolished Toor Dal', 70, 'g'],
      ['tomato', 'Country Red Tomatoes', 50, 'g'],
      ['lemon', 'Fresh Lemons', 1, 'piece'],
      ['ginger', 'Fresh Ginger', 5, 'g', 'pantry'],
      ['green_chilli', 'Green Chillies', 5, 'g', 'pantry'],
      ['turmeric', 'Turmeric Powder', 0.5, 'tsp', 'pantry'],
      ['ghee', 'Pure Desi Cow Ghee', 10, 'ml', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'dal_dhokli',
    'Gujarati Dal Dhokli',
    'Gujarati',
    ['dal pithhi', 'dal pitthi'],
    [
      ['toor_dal', 'Unpolished Toor Dal', 65, 'g'],
      ['atta', 'Chakki Whole Wheat Atta', 75, 'g'],
      ['tomato', 'Country Red Tomatoes', 50, 'g'],
      ['lemon', 'Fresh Lemons', 1, 'piece'],
      ['ghee', 'Pure Desi Cow Ghee', 10, 'ml', 'pantry'],
      ['turmeric', 'Turmeric Powder', 0.5, 'tsp', 'pantry'],
      ['chilli_powder', 'Red Chilli Powder', 0.5, 'tsp', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'panchmel_dal',
    'Panchmel Dal (5 Lentils)',
    'Rajasthani',
    ['dal baati dal', 'panchratna dal'],
    [
      ['toor_dal', 'Unpolished Toor Dal', 25, 'g'],
      ['moong_dal', 'Dhuli Moong Dal', 25, 'g'],
      ['chana_dal', 'Desi Chana Dal', 25, 'g'],
      ['urad_dal', 'Dhuli Urad Dal', 20, 'g'],
      ['tomato', 'Country Red Tomatoes', 60, 'g'],
      ['ghee', 'Pure Desi Cow Ghee', 15, 'ml', 'pantry'],
      ['jeera', 'Whole Cumin Seeds', 1, 'tsp', 'pantry'],
      ['garam_masala', 'Garam Masala', 0.5, 'tsp', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),

  // ── 36–60: Sabzis & Vegetable Curries ─────────────────────────────────────
  r(
    'aloo_matar',
    'Aloo Matar Curry',
    'North Indian',
    ['aloo mutter', 'potato peas curry', 'आलू मटर'],
    [
      ['potato', 'Fresh Potatoes', 125, 'g'],
      ['green_peas', 'Farm Fresh Green Peas', 75, 'g'],
      ['tomato', 'Country Red Tomatoes', 100, 'g'],
      ['onion', 'Red Onions', 60, 'g'],
      ['ginger', 'Fresh Ginger', 5, 'g', 'pantry'],
      ['turmeric', 'Turmeric Powder', 0.5, 'tsp', 'pantry'],
      ['garam_masala', 'Garam Masala', 1, 'tsp', 'pantry'],
      ['sunflower_oil', 'Refined Cooking Oil', 10, 'ml', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'aloo_gobi',
    'Aloo Gobi Masala',
    'North Indian',
    ['aloo gobhi', 'gobi aloo', 'आलू गोभी'],
    [
      ['cauliflower', 'Fresh Cauliflower', 125, 'g'],
      ['potato', 'Fresh Potatoes', 100, 'g'],
      ['tomato', 'Country Red Tomatoes', 60, 'g'],
      ['onion', 'Red Onions', 50, 'g'],
      ['ginger', 'Fresh Ginger', 5, 'g', 'pantry'],
      ['turmeric', 'Turmeric Powder', 0.5, 'tsp', 'pantry'],
      ['jeera', 'Whole Cumin Seeds', 0.5, 'tsp', 'pantry'],
      ['mustard_oil', 'Kachi Ghani Mustard Oil', 12, 'ml', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'jeera_aloo',
    'Jeera Aloo',
    'North Indian',
    ['aloo jeera', 'cumin potatoes', 'जीरा आलू'],
    [
      ['potato', 'Fresh Potatoes', 150, 'g'],
      ['jeera', 'Whole Cumin Seeds', 1, 'tsp', 'pantry'],
      ['green_chilli', 'Green Chillies', 5, 'g', 'pantry'],
      ['coriander_leaves', 'Fresh Coriander Leaves', 10, 'g', 'optional'],
      ['turmeric', 'Turmeric Powder', 0.5, 'tsp', 'pantry'],
      ['sunflower_oil', 'Refined Cooking Oil', 10, 'ml', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'dum_aloo',
    'Kashmiri / Punjabi Dum Aloo',
    'North Indian',
    ['kashmiri dum aloo', 'दम आलू'],
    [
      ['potato', 'Fresh Potatoes', 150, 'g'],
      ['curd', 'Set Dahi / Curd', 40, 'g'],
      ['tomato', 'Country Red Tomatoes', 80, 'g'],
      ['onion', 'Red Onions', 60, 'g'],
      ['cashew', 'Whole Cashews', 10, 'g', 'optional'],
      ['mustard_oil', 'Kachi Ghani Mustard Oil', 15, 'ml', 'pantry'],
      ['garam_masala', 'Garam Masala', 1, 'tsp', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'aloo_tamatar_sabzi',
    'Poori Bhaji / Aloo Tamatar',
    'North Indian',
    ['puri bhaji', 'bhandara aloo', 'आलू टमाटर'],
    [
      ['potato', 'Fresh Potatoes', 150, 'g'],
      ['tomato', 'Country Red Tomatoes', 100, 'g'],
      ['atta', 'Chakki Whole Wheat Atta', 80, 'g', 'optional'],
      ['green_chilli', 'Green Chillies', 5, 'g', 'pantry'],
      ['jeera', 'Whole Cumin Seeds', 1, 'tsp', 'pantry'],
      ['turmeric', 'Turmeric Powder', 0.5, 'tsp', 'pantry'],
      ['sunflower_oil', 'Refined Cooking Oil', 15, 'ml', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'aloo_palak',
    'Aloo Palak Sabzi',
    'North Indian',
    ['spinach potato curry', 'आलू पालक'],
    [
      ['spinach', 'Baby Spinach (Palak)', 125, 'g'],
      ['potato', 'Fresh Potatoes', 100, 'g'],
      ['onion', 'Red Onions', 40, 'g'],
      ['garlic', 'Garlic Cloves', 6, 'g', 'pantry'],
      ['turmeric', 'Turmeric Powder', 0.5, 'tsp', 'pantry'],
      ['mustard_oil', 'Kachi Ghani Mustard Oil', 10, 'ml', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'bhindi_masala',
    'Bhindi Masala',
    'North Indian',
    ['bhindi fry', 'okra fry', 'भिंडी मसाला'],
    [
      ['ladyfinger', 'Fresh Ladyfinger (Bhindi)', 125, 'g'],
      ['onion', 'Red Onions', 60, 'g'],
      ['tomato', 'Country Red Tomatoes', 50, 'g'],
      ['lemon', 'Fresh Lemons', 0.5, 'piece'],
      ['turmeric', 'Turmeric Powder', 0.5, 'tsp', 'pantry'],
      ['garam_masala', 'Garam Masala', 0.5, 'tsp', 'pantry'],
      ['mustard_oil', 'Kachi Ghani Mustard Oil', 12, 'ml', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'bhindi_do_pyaza',
    'Bhindi Do Pyaza',
    'North Indian',
    ['kurkuri bhindi onion'],
    [
      ['ladyfinger', 'Fresh Ladyfinger (Bhindi)', 125, 'g'],
      ['onion', 'Red Onions', 100, 'g'],
      ['tomato', 'Country Red Tomatoes', 40, 'g'],
      ['jeera', 'Whole Cumin Seeds', 0.5, 'tsp', 'pantry'],
      ['turmeric', 'Turmeric Powder', 0.5, 'tsp', 'pantry'],
      ['sunflower_oil', 'Refined Cooking Oil', 12, 'ml', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'gajar_matar',
    'Gajar Matar Sabzi',
    'North Indian',
    ['carrot peas sabzi', 'गाजर मटर'],
    [
      ['carrot', 'Red Carrots', 100, 'g'],
      ['green_peas', 'Farm Fresh Green Peas', 75, 'g'],
      ['onion', 'Red Onions', 40, 'g'],
      ['tomato', 'Country Red Tomatoes', 50, 'g'],
      ['turmeric', 'Turmeric Powder', 0.5, 'tsp', 'pantry'],
      ['jeera', 'Whole Cumin Seeds', 0.5, 'tsp', 'pantry'],
      ['sunflower_oil', 'Refined Cooking Oil', 10, 'ml', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'mushroom_masala',
    'Mushroom Masala',
    'North Indian',
    ['kadai mushroom', 'mushroom curry', 'मशरूम मसाला'],
    [
      ['mushroom', 'Fresh Button Mushrooms', 100, 'g'],
      ['onion', 'Red Onions', 75, 'g'],
      ['tomato', 'Country Red Tomatoes', 90, 'g'],
      ['capsicum', 'Green Capsicum', 40, 'g', 'optional'],
      ['garlic', 'Garlic Cloves', 6, 'g', 'pantry'],
      ['ginger', 'Fresh Ginger', 5, 'g', 'pantry'],
      ['garam_masala', 'Garam Masala', 1, 'tsp', 'pantry'],
      ['sunflower_oil', 'Refined Cooking Oil', 12, 'ml', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'mushroom_matar',
    'Mushroom Matar Curry',
    'North Indian',
    ['matar mushroom'],
    [
      ['mushroom', 'Fresh Button Mushrooms', 100, 'g'],
      ['green_peas', 'Farm Fresh Green Peas', 60, 'g'],
      ['tomato', 'Country Red Tomatoes', 80, 'g'],
      ['onion', 'Red Onions', 60, 'g'],
      ['garam_masala', 'Garam Masala', 1, 'tsp', 'pantry'],
      ['sunflower_oil', 'Refined Cooking Oil', 12, 'ml', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'chilli_mushroom',
    'Chilli Mushroom',
    'Indo-Chinese',
    ['mushroom chilli', 'crispy mushroom'],
    [
      ['mushroom', 'Fresh Button Mushrooms', 100, 'g'],
      ['capsicum', 'Green Capsicum', 60, 'g'],
      ['onion', 'Red Onions', 60, 'g'],
      ['maida', 'Refined Wheat Flour', 25, 'g'],
      ['garlic', 'Garlic Cloves', 8, 'g', 'pantry'],
      ['green_chilli', 'Green Chillies', 8, 'g', 'pantry'],
      ['sunflower_oil', 'Refined Cooking Oil', 15, 'ml', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'palak_corn',
    'Palak Corn Curry',
    'North Indian',
    ['lasooni palak corn', 'corn spinach'],
    [
      ['spinach', 'Baby Spinach (Palak)', 125, 'g'],
      ['sweet_corn', 'Organic Sweet Corn', 75, 'g'],
      ['onion', 'Red Onions', 50, 'g'],
      ['garlic', 'Garlic Cloves', 8, 'g', 'pantry'],
      ['ghee', 'Pure Desi Cow Ghee', 12, 'ml', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'mix_veg_curry',
    'Mixed Veg Curry',
    'North Indian',
    ['mix veg', 'vegetable curry', 'मिक्स वेज'],
    [
      ['potato', 'Fresh Potatoes', 60, 'g'],
      ['carrot', 'Red Carrots', 50, 'g'],
      ['green_peas', 'Farm Fresh Green Peas', 50, 'g'],
      ['cauliflower', 'Fresh Cauliflower', 60, 'g'],
      ['capsicum', 'Green Capsicum', 40, 'g'],
      ['paneer', 'Fresh Malai Paneer', 40, 'g', 'optional'],
      ['tomato', 'Country Red Tomatoes', 80, 'g'],
      ['onion', 'Red Onions', 60, 'g'],
      ['garam_masala', 'Garam Masala', 1, 'tsp', 'pantry'],
      ['sunflower_oil', 'Refined Cooking Oil', 12, 'ml', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'gobi_masala',
    'Gobi Masala',
    'North Indian',
    ['cauliflower curry', 'gobi manchurian gravy'],
    [
      ['cauliflower', 'Fresh Cauliflower', 150, 'g'],
      ['onion', 'Red Onions', 60, 'g'],
      ['tomato', 'Country Red Tomatoes', 80, 'g'],
      ['garlic', 'Garlic Cloves', 6, 'g', 'pantry'],
      ['turmeric', 'Turmeric Powder', 0.5, 'tsp', 'pantry'],
      ['garam_masala', 'Garam Masala', 1, 'tsp', 'pantry'],
      ['sunflower_oil', 'Refined Cooking Oil', 12, 'ml', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'gobi_manchurian',
    'Gobi Manchurian',
    'Indo-Chinese',
    ['cauliflower manchurian', 'crispy gobi'],
    [
      ['cauliflower', 'Fresh Cauliflower', 150, 'g'],
      ['maida', 'Refined Wheat Flour', 35, 'g'],
      ['capsicum', 'Green Capsicum', 40, 'g'],
      ['onion', 'Red Onions', 50, 'g'],
      ['garlic', 'Garlic Cloves', 8, 'g', 'pantry'],
      ['chilli_powder', 'Red Chilli Powder', 1, 'tsp', 'pantry'],
      ['sunflower_oil', 'Refined Cooking Oil', 25, 'ml', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'besan_gatte_curry',
    'Rajasthani Gatte Ki Sabzi',
    'Rajasthani',
    ['gatte ki sabzi', 'besan gatte'],
    [
      ['besan', 'Chana Besan', 75, 'g'],
      ['curd', 'Set Dahi / Curd', 75, 'g'],
      ['onion', 'Red Onions', 50, 'g'],
      ['tomato', 'Country Red Tomatoes', 60, 'g'],
      ['mustard_oil', 'Kachi Ghani Mustard Oil', 12, 'ml', 'pantry'],
      ['jeera', 'Whole Cumin Seeds', 1, 'tsp', 'pantry'],
      ['turmeric', 'Turmeric Powder', 0.5, 'tsp', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'besan_pithla',
    'Maharashtrian Pithla Bhakri',
    'Maharashtrian',
    ['pithla', 'jhunka'],
    [
      ['besan', 'Chana Besan', 60, 'g'],
      ['onion', 'Red Onions', 60, 'g'],
      ['garlic', 'Garlic Cloves', 6, 'g', 'pantry'],
      ['green_chilli', 'Green Chillies', 5, 'g', 'pantry'],
      ['turmeric', 'Turmeric Powder', 0.5, 'tsp', 'pantry'],
      ['sunflower_oil', 'Refined Cooking Oil', 10, 'ml', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'aloo_bhujia_sabzi',
    'Bihari Aloo Bhujia Fry',
    'Bihari',
    ['aloo bhujia sabzi', 'bihari bhujia'],
    [
      ['potato', 'Fresh Potatoes', 150, 'g'],
      ['mustard_oil', 'Kachi Ghani Mustard Oil', 12, 'ml', 'pantry'],
      ['turmeric', 'Turmeric Powder', 0.5, 'tsp', 'pantry'],
      ['jeera', 'Whole Cumin Seeds', 0.5, 'tsp', 'pantry'],
      ['green_chilli', 'Green Chillies', 5, 'g', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'aloo_chokha',
    'Bihari Aloo Chokha',
    'Bihari',
    ['litti chokha', 'bihari chokha', 'लिट्टी चोखा'],
    [
      ['potato', 'Fresh Potatoes', 140, 'g'],
      ['tomato', 'Country Red Tomatoes', 80, 'g'],
      ['onion', 'Red Onions', 40, 'g'],
      ['garlic', 'Garlic Cloves', 5, 'g', 'pantry'],
      ['green_chilli', 'Green Chillies', 5, 'g', 'pantry'],
      ['coriander_leaves', 'Fresh Coriander Leaves', 10, 'g'],
      ['mustard_oil', 'Kachi Ghani Mustard Oil', 10, 'ml', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'litti_chokha',
    'Litti Chokha (Bihari Authentic)',
    'Bihari',
    ['bihari litti', 'sattu litti'],
    [
      ['atta', 'Chakki Whole Wheat Atta', 100, 'g'],
      ['sattu', 'Pure Chana Sattu', 60, 'g'],
      ['potato', 'Fresh Potatoes', 100, 'g'],
      ['tomato', 'Country Red Tomatoes', 80, 'g'],
      ['onion', 'Red Onions', 50, 'g'],
      ['garlic', 'Garlic Cloves', 6, 'g', 'pantry'],
      ['lemon', 'Fresh Lemons', 0.5, 'piece'],
      ['mustard_oil', 'Kachi Ghani Mustard Oil', 15, 'ml', 'pantry'],
      ['ghee', 'Pure Desi Cow Ghee', 15, 'ml', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'capsicum_besan',
    'Shimla Mirch Besan Sabzi',
    'North Indian',
    ['capsicum masala', 'bharwa shimla mirch'],
    [
      ['capsicum', 'Green Capsicum', 120, 'g'],
      ['besan', 'Chana Besan', 35, 'g'],
      ['onion', 'Red Onions', 50, 'g'],
      ['turmeric', 'Turmeric Powder', 0.5, 'tsp', 'pantry'],
      ['jeera', 'Whole Cumin Seeds', 0.5, 'tsp', 'pantry'],
      ['sunflower_oil', 'Refined Cooking Oil', 10, 'ml', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'matar_mushroom_malai',
    'Malai Matar Mushroom',
    'North Indian',
    ['creamy matar mushroom'],
    [
      ['mushroom', 'Fresh Button Mushrooms', 90, 'g'],
      ['green_peas', 'Farm Fresh Green Peas', 60, 'g'],
      ['milk', 'Full Cream Milk', 50, 'ml'],
      ['cashew', 'Whole Cashews', 12, 'g'],
      ['onion', 'Red Onions', 60, 'g'],
      ['ghee', 'Pure Desi Cow Ghee', 10, 'ml', 'pantry'],
      ['garam_masala', 'Garam Masala', 0.5, 'tsp', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'corn_capsicum_masala',
    'Sweet Corn Capsicum Masala',
    'North Indian',
    ['makai shimla mirch'],
    [
      ['sweet_corn', 'Organic Sweet Corn', 90, 'g'],
      ['capsicum', 'Green Capsicum', 75, 'g'],
      ['tomato', 'Country Red Tomatoes', 80, 'g'],
      ['onion', 'Red Onions', 50, 'g'],
      ['butter', 'Salted Table Butter', 10, 'g'],
      ['garam_masala', 'Garam Masala', 0.5, 'tsp', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'vrat_aloo_sabzi',
    'Vrat Wale Aloo (Fasting Curry)',
    'Fasting',
    ['navratri aloo', 'sendha aloo'],
    [
      ['potato', 'Fresh Potatoes', 150, 'g'],
      ['tomato', 'Country Red Tomatoes', 75, 'g'],
      ['green_chilli', 'Green Chillies', 5, 'g', 'pantry'],
      ['ghee', 'Pure Desi Cow Ghee', 12, 'ml', 'pantry'],
      ['jeera', 'Whole Cumin Seeds', 1, 'tsp', 'pantry'],
      ['rock_salt', 'Himalayan Rock Salt (Sendha Namak)', 1, 'tsp', 'pantry'],
    ]
  ),

  // ── 61–75: Rice, Pulao & Biryani ───────────────────────────────────────────
  r(
    'jeera_rice',
    'Jeera Rice',
    'North Indian',
    ['zeera rice', 'cumin rice', 'जीरा राइस'],
    [
      ['basmati_rice', 'Royal Aged Basmati Rice', 110, 'g'],
      ['ghee', 'Pure Desi Cow Ghee', 15, 'ml', 'pantry'],
      ['jeera', 'Whole Cumin Seeds', 1, 'tsp', 'pantry'],
      ['coriander_leaves', 'Fresh Coriander Leaves', 10, 'g', 'optional'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'veg_pulao',
    'Vegetable Pulao',
    'North Indian',
    ['matar pulao', 'mixed veg pulao', 'वेज पुलाव'],
    [
      ['basmati_rice', 'Royal Aged Basmati Rice', 100, 'g'],
      ['green_peas', 'Farm Fresh Green Peas', 50, 'g'],
      ['carrot', 'Red Carrots', 40, 'g'],
      ['potato', 'Fresh Potatoes', 40, 'g'],
      ['onion', 'Red Onions', 50, 'g'],
      ['ghee', 'Pure Desi Cow Ghee', 15, 'ml', 'pantry'],
      ['jeera', 'Whole Cumin Seeds', 1, 'tsp', 'pantry'],
      ['garam_masala', 'Garam Masala', 1, 'tsp', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'veg_biryani',
    'Vegetable Dum Biryani',
    'Hyderabadi',
    ['veg dum biryani', 'vegetable biryani', 'वेज बिरयानी'],
    [
      ['basmati_rice', 'Royal Aged Basmati Rice', 120, 'g'],
      ['curd', 'Set Dahi / Curd', 50, 'g'],
      ['potato', 'Fresh Potatoes', 50, 'g'],
      ['carrot', 'Red Carrots', 40, 'g'],
      ['green_peas', 'Farm Fresh Green Peas', 40, 'g'],
      ['cauliflower', 'Fresh Cauliflower', 50, 'g'],
      ['onion', 'Red Onions', 90, 'g'],
      ['mint_leaves', 'Fresh Mint Leaves', 15, 'g'],
      ['ghee', 'Pure Desi Cow Ghee', 15, 'ml', 'pantry'],
      ['garam_masala', 'Garam Masala', 1, 'tsp', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'matar_pulao',
    'Matar Pulao (Peas Pulao)',
    'North Indian',
    ['peas pulao', 'mutter pulao'],
    [
      ['basmati_rice', 'Royal Aged Basmati Rice', 110, 'g'],
      ['green_peas', 'Farm Fresh Green Peas', 75, 'g'],
      ['onion', 'Red Onions', 40, 'g'],
      ['ghee', 'Pure Desi Cow Ghee', 15, 'ml', 'pantry'],
      ['jeera', 'Whole Cumin Seeds', 1, 'tsp', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'curd_rice',
    'South Indian Curd Rice',
    'South Indian',
    ['dahi chawal', 'thayir sadam', 'दही चावल'],
    [
      ['basmati_rice', 'Royal Aged Basmati Rice', 90, 'g'],
      ['curd', 'Set Dahi / Curd', 125, 'g'],
      ['milk', 'Cow Milk', 30, 'ml', 'optional'],
      ['pomegranate', 'Ruby Pomegranate', 25, 'g', 'optional'],
      ['ginger', 'Fresh Ginger', 4, 'g', 'pantry'],
      ['green_chilli', 'Green Chillies', 4, 'g', 'pantry'],
      ['sunflower_oil', 'Refined Cooking Oil', 8, 'ml', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'lemon_rice',
    'South Indian Lemon Rice',
    'South Indian',
    ['chitranna', 'nimbu chawal'],
    [
      ['basmati_rice', 'Royal Aged Basmati Rice', 100, 'g'],
      ['lemon', 'Fresh Juicy Lemons', 1, 'piece'],
      ['chana_dal', 'Desi Chana Dal', 10, 'g'],
      ['urad_dal', 'Dhuli Urad Dal', 8, 'g', 'optional'],
      ['turmeric', 'Turmeric Powder', 0.5, 'tsp', 'pantry'],
      ['green_chilli', 'Green Chillies', 5, 'g', 'pantry'],
      ['sunflower_oil', 'Refined Cooking Oil', 10, 'ml', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'tomato_rice',
    'Tomato Rice (Thakkali Sadam)',
    'South Indian',
    ['tamatar pulao', 'tomato bath'],
    [
      ['basmati_rice', 'Royal Aged Basmati Rice', 100, 'g'],
      ['tomato', 'Country Red Tomatoes', 100, 'g'],
      ['onion', 'Red Onions', 50, 'g'],
      ['garlic', 'Garlic Cloves', 5, 'g', 'pantry'],
      ['turmeric', 'Turmeric Powder', 0.5, 'tsp', 'pantry'],
      ['chilli_powder', 'Red Chilli Powder', 0.5, 'tsp', 'pantry'],
      ['sunflower_oil', 'Refined Cooking Oil', 10, 'ml', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'veg_fried_rice',
    'Indo-Chinese Veg Fried Rice',
    'Indo-Chinese',
    ['fried rice', 'chinese fried rice'],
    [
      ['basmati_rice', 'Royal Aged Basmati Rice', 100, 'g'],
      ['carrot', 'Red Carrots', 40, 'g'],
      ['capsicum', 'Green Capsicum', 40, 'g'],
      ['green_peas', 'Farm Fresh Green Peas', 35, 'g'],
      ['onion', 'Red Onions', 40, 'g'],
      ['garlic', 'Garlic Cloves', 6, 'g', 'pantry'],
      ['sunflower_oil', 'Refined Cooking Oil', 12, 'ml', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'tawa_pulao',
    'Mumbai Tawa Pulao',
    'Street Food',
    ['masala tawa pulao'],
    [
      ['basmati_rice', 'Royal Aged Basmati Rice', 100, 'g'],
      ['potato', 'Fresh Potatoes', 50, 'g'],
      ['green_peas', 'Farm Fresh Green Peas', 40, 'g'],
      ['capsicum', 'Green Capsicum', 40, 'g'],
      ['tomato', 'Country Red Tomatoes', 60, 'g'],
      ['onion', 'Red Onions', 50, 'g'],
      ['butter', 'Salted Table Butter', 15, 'g'],
      ['garam_masala', 'Garam Masala', 1, 'tsp', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'kashmiri_pulao',
    'Kashmiri Shahi Pulao',
    'Kashmiri',
    ['sweet dry fruit pulao', 'exotic kashmiri pulao'],
    [
      ['basmati_rice', 'Royal Aged Basmati Rice', 100, 'g'],
      ['cashew', 'Whole Cashews', 15, 'g'],
      ['almond', 'California Almonds', 12, 'g'],
      ['raisins', 'Golden Raisins', 12, 'g'],
      ['apple', 'Shimla Apples', 40, 'g', 'optional'],
      ['pomegranate', 'Ruby Pomegranate', 30, 'g', 'optional'],
      ['ghee', 'Pure Desi Cow Ghee', 15, 'ml', 'pantry'],
      ['garam_masala', 'Garam Masala', 0.5, 'tsp', 'pantry'],
      ['salt', 'Iodized Salt', 0.5, 'tsp', 'pantry'],
    ]
  ),
  r(
    'tahri',
    'Awadhi Tehri (Tahiri)',
    'North Indian',
    ['tehri', 'aloo tahari'],
    [
      ['basmati_rice', 'Royal Aged Basmati Rice', 100, 'g'],
      ['potato', 'Fresh Potatoes', 75, 'g'],
      ['cauliflower', 'Fresh Cauliflower', 60, 'g'],
      ['green_peas', 'Farm Fresh Green Peas', 40, 'g'],
      ['onion', 'Red Onions', 50, 'g'],
      ['tomato', 'Country Red Tomatoes', 50, 'g'],
      ['mustard_oil', 'Kachi Ghani Mustard Oil', 12, 'ml', 'pantry'],
      ['turmeric', 'Turmeric Powder', 1, 'tsp', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'masala_bhaat',
    'Maharashtrian Masala Bhaat',
    'Maharashtrian',
    ['masala bhat'],
    [
      ['basmati_rice', 'Royal Aged Basmati Rice', 100, 'g'],
      ['green_peas', 'Farm Fresh Green Peas', 40, 'g'],
      ['cashew', 'Whole Cashews', 10, 'g', 'optional'],
      ['garam_masala', 'Garam Masala', 1, 'tsp', 'pantry'],
      ['ghee', 'Pure Desi Cow Ghee', 12, 'ml', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'mushroom_pulao',
    'Garlic Mushroom Pulao',
    'North Indian',
    ['mushroom biryani'],
    [
      ['basmati_rice', 'Royal Aged Basmati Rice', 100, 'g'],
      ['mushroom', 'Fresh Button Mushrooms', 90, 'g'],
      ['onion', 'Red Onions', 50, 'g'],
      ['garlic', 'Garlic Cloves', 6, 'g', 'pantry'],
      ['ghee', 'Pure Desi Cow Ghee', 12, 'ml', 'pantry'],
      ['garam_masala', 'Garam Masala', 0.5, 'tsp', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'spinach_rice',
    'Palak Pulao (Spinach Rice)',
    'North Indian',
    ['palak rice'],
    [
      ['basmati_rice', 'Royal Aged Basmati Rice', 100, 'g'],
      ['spinach', 'Baby Spinach (Palak)', 100, 'g'],
      ['garlic', 'Garlic Cloves', 6, 'g', 'pantry'],
      ['onion', 'Red Onions', 40, 'g'],
      ['ghee', 'Pure Desi Cow Ghee', 12, 'ml', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'pongal',
    'Ven Pongal (Khara Pongal)',
    'South Indian',
    ['khara pongal', 'ghee pongal'],
    [
      ['basmati_rice', 'Royal Aged Basmati Rice', 75, 'g'],
      ['moong_dal', 'Dhuli Moong Dal', 50, 'g'],
      ['ghee', 'Pure Desi Cow Ghee', 18, 'ml', 'pantry'],
      ['cashew', 'Whole Cashews', 10, 'g'],
      ['jeera', 'Whole Cumin Seeds', 1, 'tsp', 'pantry'],
      ['ginger', 'Fresh Ginger', 4, 'g', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),

  // ── 76–95: Breakfast, Tiffin, Parathas & Street Food ──────────────────────
  r(
    'pav_bhaji',
    'Mumbai Pav Bhaji',
    'Street Food',
    ['paav bhaji', 'पाव भाजी'],
    [
      ['pav', 'Eggless Butter Pav', 3, 'piece'],
      ['potato', 'Fresh Potatoes', 100, 'g'],
      ['cauliflower', 'Fresh Cauliflower', 75, 'g'],
      ['green_peas', 'Farm Fresh Green Peas', 50, 'g'],
      ['tomato', 'Country Red Tomatoes', 100, 'g'],
      ['onion', 'Red Onions', 75, 'g'],
      ['capsicum', 'Green Capsicum', 40, 'g'],
      ['butter', 'Salted Table Butter', 25, 'g'],
      ['lemon', 'Fresh Lemons', 1, 'piece'],
      ['chilli_powder', 'Kashmiri Red Chilli Powder', 1, 'tsp', 'pantry'],
      ['garam_masala', 'Garam Masala', 1, 'tsp', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'kanda_poha',
    'Kanda Batata Poha',
    'Breakfast',
    ['poha', 'onion poha', 'aloo poha', 'पोहा'],
    [
      ['poha', 'Thick Poha', 80, 'g'],
      ['onion', 'Red Onions', 50, 'g'],
      ['potato', 'Fresh Potatoes', 40, 'g', 'optional'],
      ['green_peas', 'Farm Fresh Green Peas', 25, 'g', 'optional'],
      ['lemon', 'Fresh Lemons', 0.5, 'piece'],
      ['coriander_leaves', 'Fresh Coriander Leaves', 10, 'g', 'optional'],
      ['aloo_bhujia', 'Aloo Bhujia Sev', 15, 'g', 'optional'],
      ['turmeric', 'Turmeric Powder', 0.5, 'tsp', 'pantry'],
      ['sunflower_oil', 'Refined Cooking Oil', 10, 'ml', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'sooji_upma',
    'Rava Upma',
    'South Indian',
    ['upma', 'rava upma', 'suji upma', 'उपमा'],
    [
      ['sooji', 'Roasted Sooji / Rava', 75, 'g'],
      ['onion', 'Red Onions', 40, 'g'],
      ['carrot', 'Red Carrots', 30, 'g', 'optional'],
      ['green_peas', 'Farm Fresh Green Peas', 30, 'g', 'optional'],
      ['ghee', 'Pure Desi Cow Ghee', 12, 'ml', 'pantry'],
      ['cashew', 'Whole Cashews', 10, 'g', 'optional'],
      ['green_chilli', 'Green Chillies', 5, 'g', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'masala_dosa',
    'Masala Dosa',
    'South Indian',
    ['dosa', 'plain dosa', 'paper dosa', 'मसाला डोसा'],
    [
      ['idli_dosa_batter', 'Fresh Idli & Dosa Batter', 175, 'g'],
      ['potato', 'Fresh Potatoes', 100, 'g'],
      ['onion', 'Red Onions', 50, 'g'],
      ['turmeric', 'Turmeric Powder', 0.5, 'tsp', 'pantry'],
      ['ghee', 'Pure Desi Cow Ghee', 15, 'ml', 'pantry'],
      ['salt', 'Iodized Salt', 0.5, 'tsp', 'pantry'],
    ]
  ),
  r(
    'idli_chutney',
    'Soft Idli & Mint Chutney',
    'South Indian',
    ['idli', 'idly', 'रवा इडली'],
    [
      ['idli_dosa_batter', 'Fresh Idli & Dosa Batter', 175, 'g'],
      ['coriander_leaves', 'Fresh Coriander Leaves', 20, 'g'],
      ['mint_leaves', 'Fresh Mint Leaves', 15, 'g'],
      ['green_chilli', 'Green Chillies', 5, 'g', 'pantry'],
      ['ghee', 'Pure Desi Cow Ghee', 8, 'ml', 'pantry'],
      ['salt', 'Iodized Salt', 0.5, 'tsp', 'pantry'],
    ]
  ),
  r(
    'rava_idli',
    'Instant Rava Idli',
    'South Indian',
    ['sooji idli', 'suji idli'],
    [
      ['sooji', 'Roasted Sooji / Rava', 80, 'g'],
      ['curd', 'Set Dahi / Curd', 80, 'g'],
      ['carrot', 'Red Carrots', 25, 'g', 'optional'],
      ['cashew', 'Whole Cashews', 10, 'g', 'optional'],
      ['sunflower_oil', 'Refined Cooking Oil', 8, 'ml', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'besan_chilla',
    'Besan Chilla (Savory Crepes)',
    'Breakfast',
    ['besan cheela', 'vegetable chilla', 'बेसन चीला'],
    [
      ['besan', 'Chana Besan', 75, 'g'],
      ['onion', 'Red Onions', 40, 'g'],
      ['tomato', 'Country Red Tomatoes', 40, 'g'],
      ['coriander_leaves', 'Fresh Coriander Leaves', 10, 'g', 'optional'],
      ['turmeric', 'Turmeric Powder', 0.5, 'tsp', 'pantry'],
      ['sunflower_oil', 'Refined Cooking Oil', 10, 'ml', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'moong_dal_chilla',
    'Protein Moong Dal Chilla',
    'Breakfast',
    ['pesarattu', 'moong cheela'],
    [
      ['moong_dal', 'Dhuli Moong Dal', 80, 'g'],
      ['paneer', 'Fresh Malai Paneer', 40, 'g', 'optional'],
      ['ginger', 'Fresh Ginger', 5, 'g', 'pantry'],
      ['green_chilli', 'Green Chillies', 5, 'g', 'pantry'],
      ['ghee', 'Pure Desi Cow Ghee', 10, 'ml', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'aloo_paratha',
    'Aloo Paratha with Curd',
    'Breakfast',
    ['alu paratha', 'stuffed potato paratha', 'आलू पराठा'],
    [
      ['atta', 'Chakki Whole Wheat Atta', 100, 'g'],
      ['potato', 'Fresh Potatoes', 110, 'g'],
      ['onion', 'Red Onions', 30, 'g', 'optional'],
      ['curd', 'Set Dahi / Curd', 75, 'g', 'optional'],
      ['butter', 'Salted Table Butter', 15, 'g', 'optional'],
      ['ghee', 'Pure Desi Cow Ghee', 15, 'ml', 'pantry'],
      ['green_chilli', 'Green Chillies', 4, 'g', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'gobi_paratha',
    'Gobi Paratha',
    'Breakfast',
    ['gobhi paratha', 'cauliflower paratha'],
    [
      ['atta', 'Chakki Whole Wheat Atta', 100, 'g'],
      ['cauliflower', 'Fresh Cauliflower', 110, 'g'],
      ['ginger', 'Fresh Ginger', 5, 'g', 'pantry'],
      ['green_chilli', 'Green Chillies', 5, 'g', 'pantry'],
      ['ghee', 'Pure Desi Cow Ghee', 15, 'ml', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'sattu_paratha',
    'Bihari Sattu Paratha (Makuni)',
    'Bihari',
    ['makuni', 'sattu ka paratha', 'सत्तू पराठा'],
    [
      ['atta', 'Chakki Whole Wheat Atta', 100, 'g'],
      ['sattu', 'Pure Chana Sattu', 60, 'g'],
      ['onion', 'Red Onions', 30, 'g'],
      ['garlic', 'Garlic Cloves', 5, 'g', 'pantry'],
      ['lemon', 'Fresh Lemons', 0.5, 'piece'],
      ['mustard_oil', 'Kachi Ghani Mustard Oil', 10, 'ml', 'pantry'],
      ['ghee', 'Pure Desi Cow Ghee', 15, 'ml', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'roti_chapati',
    'Whole Wheat Phulka / Roti',
    'Staple',
    ['chapati', 'roti', 'tawa roti', 'रोटी'],
    [
      ['atta', 'Chakki Whole Wheat Atta', 100, 'g'],
      ['ghee', 'Pure Desi Cow Ghee', 10, 'ml', 'optional'],
      ['salt', 'Iodized Salt', 0.25, 'tsp', 'pantry'],
    ]
  ),
  r(
    'vada_pav',
    'Mumbai Vada Pav',
    'Street Food',
    ['wada pav', 'batata vada', 'वड़ा पाव'],
    [
      ['pav', 'Eggless Butter Pav', 2, 'piece'],
      ['potato', 'Fresh Potatoes', 110, 'g'],
      ['besan', 'Chana Besan', 50, 'g'],
      ['garlic', 'Garlic Cloves', 8, 'g', 'pantry'],
      ['green_chilli', 'Green Chillies', 6, 'g', 'pantry'],
      ['turmeric', 'Turmeric Powder', 0.5, 'tsp', 'pantry'],
      ['sunflower_oil', 'Refined Cooking Oil', 25, 'ml', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'bombay_sandwich',
    'Bombay Grilled Cheese Sandwich',
    'Street Food',
    ['veg cheese sandwich', 'club sandwich'],
    [
      ['bread', 'Whole Wheat Brown Bread', 3, 'piece'],
      ['cheese', 'Processed Cheese Slices', 40, 'g'],
      ['potato', 'Fresh Potatoes', 60, 'g'],
      ['tomato', 'Country Red Tomatoes', 50, 'g'],
      ['onion', 'Red Onions', 40, 'g'],
      ['capsicum', 'Green Capsicum', 30, 'g'],
      ['butter', 'Salted Table Butter', 15, 'g'],
      ['salt', 'Iodized Salt', 0.5, 'tsp', 'pantry'],
    ]
  ),
  r(
    'bread_pakora',
    'Stuffed Bread Pakora',
    'Snacks',
    ['aloo bread pakoda'],
    [
      ['bread', 'Whole Wheat Brown Bread', 2, 'piece'],
      ['besan', 'Chana Besan', 60, 'g'],
      ['potato', 'Fresh Potatoes', 80, 'g'],
      ['green_chilli', 'Green Chillies', 4, 'g', 'pantry'],
      ['turmeric', 'Turmeric Powder', 0.5, 'tsp', 'pantry'],
      ['sunflower_oil', 'Refined Cooking Oil', 25, 'ml', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'onion_pakora',
    'Crispy Kanda Bhajiya (Onion Pakora)',
    'Snacks',
    ['pyaz pakora', 'kanda bhaji', 'प्याज पकोड़ा'],
    [
      ['onion', 'Red Onions', 120, 'g'],
      ['besan', 'Chana Besan', 65, 'g'],
      ['green_chilli', 'Green Chillies', 5, 'g', 'pantry'],
      ['turmeric', 'Turmeric Powder', 0.5, 'tsp', 'pantry'],
      ['chilli_powder', 'Red Chilli Powder', 0.5, 'tsp', 'pantry'],
      ['sunflower_oil', 'Refined Cooking Oil', 25, 'ml', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'punjabi_samosa',
    'Punjabi Aloo Samosa',
    'Snacks',
    ['samosa', 'aloo samosa', 'समोसा'],
    [
      ['maida', 'Refined Wheat Flour', 90, 'g'],
      ['potato', 'Fresh Potatoes', 110, 'g'],
      ['green_peas', 'Farm Fresh Green Peas', 35, 'g'],
      ['ghee', 'Pure Desi Cow Ghee', 12, 'ml', 'pantry'],
      ['jeera', 'Whole Cumin Seeds', 1, 'tsp', 'pantry'],
      ['garam_masala', 'Garam Masala', 0.5, 'tsp', 'pantry'],
      ['sunflower_oil', 'Refined Cooking Oil', 30, 'ml', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'veg_maggi',
    'Masala Vegetable Maggi',
    'Quick Meals',
    ['maggi', 'cheese maggi', 'masala noodles', 'मैगी'],
    [
      ['noodles', 'Masala Instant Noodles', 70, 'g'],
      ['onion', 'Red Onions', 30, 'g'],
      ['tomato', 'Country Red Tomatoes', 35, 'g'],
      ['green_peas', 'Farm Fresh Green Peas', 30, 'g'],
      ['capsicum', 'Green Capsicum', 25, 'g'],
      ['butter', 'Salted Table Butter', 10, 'g', 'optional'],
      ['cheese', 'Processed Cheese Slices', 20, 'g', 'optional'],
    ]
  ),
  r(
    'masala_oats',
    'Savory Masala Vegetable Oats',
    'Healthy Breakfast',
    ['oats porridge', 'veggie oats'],
    [
      ['oats', 'Rolled Oats', 60, 'g'],
      ['carrot', 'Red Carrots', 30, 'g'],
      ['green_peas', 'Farm Fresh Green Peas', 30, 'g'],
      ['onion', 'Red Onions', 30, 'g'],
      ['tomato', 'Country Red Tomatoes', 35, 'g'],
      ['turmeric', 'Turmeric Powder', 0.25, 'tsp', 'pantry'],
      ['salt', 'Iodized Salt', 0.5, 'tsp', 'pantry'],
    ]
  ),
  r(
    'sweet_oats',
    'Honey Fruit Oatmeal Bowl',
    'Healthy Breakfast',
    ['milk oats', 'fruit oats'],
    [
      ['oats', 'Rolled Oats', 55, 'g'],
      ['milk', 'Cow / Full Cream Milk', 200, 'ml'],
      ['banana', 'Cavendish Bananas', 80, 'g'],
      ['apple', 'Shimla Apples', 60, 'g', 'optional'],
      ['almond', 'California Almonds', 10, 'g', 'optional'],
      ['honey', 'Raw Forest Honey', 15, 'ml', 'optional'],
    ]
  ),

  // ── 96–108: Sweets, Desserts, Sides, Chutneys & Drinks ────────────────────
  r(
    'gajar_halwa',
    'Gajar Ka Halwa (Winter Special)',
    'Desserts',
    ['gajar halwa', 'carrot halwa', 'गाजर का हलवा'],
    [
      ['carrot', 'Red Sweet Carrots', 200, 'g'],
      ['milk', 'Full Cream Milk', 200, 'ml'],
      ['ghee', 'Pure Desi Cow Ghee', 20, 'ml'],
      ['sugar', 'Sugar', 40, 'g', 'pantry'],
      ['cashew', 'Whole Cashews', 15, 'g', 'optional'],
      ['almond', 'California Almonds', 15, 'g', 'optional'],
      ['raisins', 'Golden Raisins', 10, 'g', 'optional'],
    ]
  ),
  r(
    'sooji_halwa',
    'Sooji Ka Halwa (Prasad)',
    'Desserts',
    ['suji halwa', 'sheera', 'सूजी हलवा'],
    [
      ['sooji', 'Roasted Sooji / Rava', 75, 'g'],
      ['ghee', 'Pure Desi Cow Ghee', 40, 'ml'],
      ['sugar', 'Sugar', 60, 'g', 'pantry'],
      ['cashew', 'Whole Cashews', 10, 'g', 'optional'],
      ['raisins', 'Golden Raisins', 10, 'g', 'optional'],
    ]
  ),
  r(
    'rice_kheer',
    'Shahi Rice Kheer (Payasam)',
    'Desserts',
    ['kheer', 'chawal ki kheer', 'खीर'],
    [
      ['basmati_rice', 'Royal Aged Basmati Rice', 40, 'g'],
      ['milk', 'Amul Gold Full Cream Milk', 250, 'ml'],
      ['sugar', 'Sugar', 30, 'g', 'pantry'],
      ['cashew', 'Whole Cashews', 10, 'g', 'optional'],
      ['almond', 'California Almonds', 10, 'g', 'optional'],
      ['raisins', 'Golden Raisins', 10, 'g', 'optional'],
    ]
  ),
  r(
    'makhana_kheer',
    'Roasted Makhana Kheer (Vrat)',
    'Desserts',
    ['phool makhana kheer'],
    [
      ['makhana', 'Roasted Makhana', 30, 'g'],
      ['milk', 'Full Cream Milk', 250, 'ml'],
      ['ghee', 'Pure Desi Cow Ghee', 10, 'ml'],
      ['sugar', 'Sugar', 25, 'g', 'pantry'],
      ['cashew', 'Whole Cashews', 10, 'g', 'optional'],
    ]
  ),
  r(
    'besan_laddu',
    'Ghee Besan Laddu',
    'Desserts',
    ['besan ladoo', 'बेसन लड्डू'],
    [
      ['besan', 'Chana Besan', 85, 'g'],
      ['ghee', 'Pure Desi Cow Ghee', 40, 'ml'],
      ['sugar', 'Sugar', 50, 'g', 'pantry'],
      ['almond', 'California Almonds', 10, 'g', 'optional'],
    ]
  ),
  r(
    'fruit_chaat',
    'Fresh Fruit Chaat Salad',
    'Snacks',
    ['fruit salad', 'mix fruit bowl'],
    [
      ['apple', 'Shimla Royal Apples', 60, 'g'],
      ['banana', 'Cavendish Bananas', 60, 'g'],
      ['pomegranate', 'Ruby Pomegranate', 50, 'g'],
      ['orange', 'Nagpur Oranges', 50, 'g', 'optional'],
      ['guava', 'Thai Guava', 50, 'g', 'optional'],
      ['lemon', 'Fresh Lemons', 0.5, 'piece'],
      ['rock_salt', 'Himalayan Rock Salt', 0.5, 'tsp', 'pantry'],
    ]
  ),
  r(
    'sweet_corn_chaat',
    'Masala Sweet Corn Chaat',
    'Snacks',
    ['butter corn', 'crispy corn', 'स्वीट कॉर्न'],
    [
      ['sweet_corn', 'Organic Sweet Corn', 120, 'g'],
      ['butter', 'Salted Table Butter', 12, 'g'],
      ['lemon', 'Fresh Lemons', 0.5, 'piece'],
      ['onion', 'Red Onions', 25, 'g', 'optional'],
      ['tomato', 'Country Red Tomatoes', 25, 'g', 'optional'],
      ['chilli_powder', 'Red Chilli Powder', 0.25, 'tsp', 'pantry'],
      ['salt', 'Iodized Salt', 0.5, 'tsp', 'pantry'],
    ]
  ),
  r(
    'dahi_raita',
    'Fresh Tadka Raita',
    'Sides',
    ['raita', 'onion tomato raita', 'रायता'],
    [
      ['curd', 'Set Dahi / Curd', 150, 'g'],
      ['onion', 'Red Onions', 30, 'g'],
      ['tomato', 'Country Red Tomatoes', 30, 'g'],
      ['coriander_leaves', 'Fresh Coriander Leaves', 10, 'g'],
      ['jeera', 'Whole Cumin Seeds', 0.5, 'tsp', 'pantry'],
      ['rock_salt', 'Himalayan Rock Salt', 0.5, 'tsp', 'pantry'],
    ]
  ),
  r(
    'green_chutney',
    'Dhaniya Pudina Green Chutney',
    'Sides',
    ['mint chutney', 'coriander chutney', 'हरी चटनी'],
    [
      ['coriander_leaves', 'Fresh Coriander Leaves', 50, 'g'],
      ['mint_leaves', 'Fresh Mint Leaves', 25, 'g'],
      ['green_chilli', 'Green Chillies', 10, 'g', 'pantry'],
      ['ginger', 'Fresh Ginger', 5, 'g', 'pantry'],
      ['lemon', 'Fresh Lemons', 1, 'piece'],
      ['rock_salt', 'Himalayan Rock Salt', 0.5, 'tsp', 'pantry'],
    ]
  ),
  r(
    'punjabi_lassi',
    'Sweet Punjabi Lassi',
    'Beverages',
    ['sweet lassi', 'dahi lassi', 'लस्सी'],
    [
      ['curd', 'Set Dahi / Curd', 180, 'g'],
      ['milk', 'Cold Milk', 40, 'ml', 'optional'],
      ['sugar', 'Sugar', 25, 'g', 'pantry'],
      ['almond', 'California Almonds', 8, 'g', 'optional'],
    ]
  ),
  r(
    'sattu_shikanji',
    'Patna Masala Sattu Sharbat',
    'Beverages',
    ['sattu drink', 'sattu cool', 'सत्तू शरबत'],
    [
      ['sattu', 'Pure Chana Sattu', 45, 'g'],
      ['lemon', 'Fresh Lemons', 1, 'piece'],
      ['onion', 'Red Onions', 15, 'g', 'optional'],
      ['mint_leaves', 'Fresh Mint Leaves', 10, 'g', 'optional'],
      ['jeera', 'Whole Cumin Seeds', 0.5, 'tsp', 'pantry'],
      ['rock_salt', 'Himalayan Rock Salt', 0.5, 'tsp', 'pantry'],
    ]
  ),
  r(
    'badam_milk',
    'Kesar Badam Thandai / Milk',
    'Beverages',
    ['almond milk', 'badam doodh', 'बादाम दूध'],
    [
      ['milk', 'Amul Gold Full Cream Milk', 250, 'ml'],
      ['almond', 'California Almonds', 20, 'g'],
      ['cashew', 'Whole Cashews', 10, 'g', 'optional'],
      ['honey', 'Raw Forest Honey', 15, 'ml', 'optional'],
    ]
  ),
  r(
    'banana_smoothie',
    'Honey Banana Power Smoothie',
    'Beverages',
    ['banana shake', 'banana milk'],
    [
      ['banana', 'Cavendish Bananas', 120, 'g'],
      ['milk', 'Cow / Full Cream Milk', 220, 'ml'],
      ['honey', 'Raw Forest Honey', 15, 'ml'],
      ['almond', 'California Almonds', 10, 'g', 'optional'],
    ]
  ),
  // ── 109+ Additional Everyday Dishes to exceed 105 cleanly ────────────────
  r(
    'kadai_vegetable',
    'Kadai Veg Subzi',
    'North Indian',
    ['kadhai veg', 'mix veg kadai'],
    [
      ['cauliflower', 'Fresh Cauliflower', 60, 'g'],
      ['carrot', 'Red Carrots', 50, 'g'],
      ['capsicum', 'Green Capsicum', 50, 'g'],
      ['green_peas', 'Farm Fresh Green Peas', 40, 'g'],
      ['tomato', 'Country Red Tomatoes', 80, 'g'],
      ['onion', 'Red Onions', 60, 'g'],
      ['garam_masala', 'Garam Masala', 1, 'tsp', 'pantry'],
      ['sunflower_oil', 'Refined Cooking Oil', 12, 'ml', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'butter_khichdi',
    'Masala Butter Khichdi',
    'Comfort Food',
    ['restaurant dal khichdi'],
    [
      ['basmati_rice', 'Royal Aged Basmati Rice', 70, 'g'],
      ['toor_dal', 'Unpolished Toor Dal', 40, 'g'],
      ['moong_dal', 'Dhuli Moong Dal', 30, 'g'],
      ['butter', 'Salted Table Butter', 18, 'g'],
      ['tomato', 'Country Red Tomatoes', 50, 'g'],
      ['onion', 'Red Onions', 40, 'g'],
      ['garlic', 'Garlic Cloves', 6, 'g', 'pantry'],
      ['jeera', 'Whole Cumin Seeds', 1, 'tsp', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'aloo_bharta',
    'Desi Smoked Aloo Bharta',
    'Bihari',
    ['mashed potato bharta'],
    [
      ['potato', 'Fresh Potatoes', 150, 'g'],
      ['onion', 'Red Onions', 40, 'g'],
      ['green_chilli', 'Green Chillies', 5, 'g', 'pantry'],
      ['coriander_leaves', 'Fresh Coriander Leaves', 10, 'g'],
      ['mustard_oil', 'Kachi Ghani Mustard Oil', 12, 'ml', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'palak_paratha',
    'Palak Masala Paratha',
    'Breakfast',
    ['spinach paratha'],
    [
      ['atta', 'Chakki Whole Wheat Atta', 100, 'g'],
      ['spinach', 'Baby Spinach (Palak)', 80, 'g'],
      ['garlic', 'Garlic Cloves', 5, 'g', 'pantry'],
      ['ghee', 'Pure Desi Cow Ghee', 15, 'ml', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'daliya_khichdi',
    'Oats & Moong Dal Khichdi',
    'Healthy',
    ['oats khichdi'],
    [
      ['oats', 'Rolled Oats', 60, 'g'],
      ['moong_dal', 'Dhuli Moong Dal', 45, 'g'],
      ['carrot', 'Red Carrots', 35, 'g'],
      ['green_peas', 'Farm Fresh Green Peas', 35, 'g'],
      ['ghee', 'Pure Desi Cow Ghee', 10, 'ml', 'pantry'],
      ['turmeric', 'Turmeric Powder', 0.5, 'tsp', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'cheese_pav_bhaji',
    'Cheese Pav Bhaji',
    'Street Food',
    ['extra cheese pav bhaji'],
    [
      ['pav', 'Eggless Butter Pav', 3, 'piece'],
      ['cheese', 'Processed Cheese Slices', 40, 'g'],
      ['potato', 'Fresh Potatoes', 100, 'g'],
      ['cauliflower', 'Fresh Cauliflower', 60, 'g'],
      ['green_peas', 'Farm Fresh Green Peas', 45, 'g'],
      ['tomato', 'Country Red Tomatoes', 100, 'g'],
      ['onion', 'Red Onions', 75, 'g'],
      ['butter', 'Salted Table Butter', 25, 'g'],
      ['garam_masala', 'Garam Masala', 1, 'tsp', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'paneer_fried_rice',
    'Paneer Veg Fried Rice',
    'Indo-Chinese',
    ['paneer schezwan rice'],
    [
      ['basmati_rice', 'Royal Aged Basmati Rice', 100, 'g'],
      ['paneer', 'Fresh Malai Paneer', 75, 'g'],
      ['capsicum', 'Green Capsicum', 40, 'g'],
      ['carrot', 'Red Carrots', 35, 'g'],
      ['onion', 'Red Onions', 40, 'g'],
      ['garlic', 'Garlic Cloves', 6, 'g', 'pantry'],
      ['sunflower_oil', 'Refined Cooking Oil', 12, 'ml', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'masala_macaroni_noodles',
    'Cheesy Veggie Maggi Bowl',
    'Quick Meals',
    ['butter cheese maggi'],
    [
      ['noodles', 'Masala Instant Noodles', 70, 'g'],
      ['cheese', 'Processed Cheese Slices', 30, 'g'],
      ['sweet_corn', 'Organic Sweet Corn', 40, 'g'],
      ['capsicum', 'Green Capsicum', 30, 'g'],
      ['butter', 'Salted Table Butter', 12, 'g'],
    ]
  ),
  r(
    'curd_sattu_litti_combo',
    'Bihari Thali Combo',
    'Bihari',
    ['sattu thali', 'chana sattu thali'],
    [
      ['atta', 'Chakki Whole Wheat Atta', 100, 'g'],
      ['sattu', 'Pure Chana Sattu', 50, 'g'],
      ['potato', 'Fresh Potatoes', 90, 'g'],
      ['tomato', 'Country Red Tomatoes', 60, 'g'],
      ['curd', 'Set Dahi / Curd', 80, 'g'],
      ['mustard_oil', 'Kachi Ghani Mustard Oil', 15, 'ml', 'pantry'],
      ['ghee', 'Pure Desi Cow Ghee', 15, 'ml', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'kala_chana_chaat',
    'Protein Kala Chana Chaat',
    'Healthy',
    ['chana chaat', 'chana salad'],
    [
      ['kala_chana', 'Desi Kala Chana', 80, 'g'],
      ['onion', 'Red Onions', 40, 'g'],
      ['tomato', 'Country Red Tomatoes', 50, 'g'],
      ['lemon', 'Fresh Lemons', 1, 'piece'],
      ['coriander_leaves', 'Fresh Coriander Leaves', 15, 'g'],
      ['green_chilli', 'Green Chillies', 4, 'g', 'pantry'],
      ['rock_salt', 'Himalayan Rock Salt', 0.5, 'tsp', 'pantry'],
    ]
  ),
  r(
    'rajma_pulao',
    'One-Pot Rajma Pulao',
    'North Indian',
    ['kidney bean pulao'],
    [
      ['basmati_rice', 'Royal Aged Basmati Rice', 100, 'g'],
      ['rajma', 'Chitra Rajma', 65, 'g'],
      ['onion', 'Red Onions', 50, 'g'],
      ['tomato', 'Country Red Tomatoes', 60, 'g'],
      ['ghee', 'Pure Desi Cow Ghee', 12, 'ml', 'pantry'],
      ['jeera', 'Whole Cumin Seeds', 1, 'tsp', 'pantry'],
      ['garam_masala', 'Garam Masala', 0.5, 'tsp', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'mint_pulao',
    'Pudina Matar Pulao',
    'South Indian',
    ['mint pulao', 'pudina rice'],
    [
      ['basmati_rice', 'Royal Aged Basmati Rice', 100, 'g'],
      ['mint_leaves', 'Fresh Mint Leaves', 35, 'g'],
      ['coriander_leaves', 'Fresh Coriander Leaves', 25, 'g'],
      ['green_peas', 'Farm Fresh Green Peas', 45, 'g'],
      ['onion', 'Red Onions', 45, 'g'],
      ['ghee', 'Pure Desi Cow Ghee', 12, 'ml', 'pantry'],
      ['garam_masala', 'Garam Masala', 0.5, 'tsp', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'corn_palak_pulao',
    'Spinach Sweet Corn Pulao',
    'Healthy',
    ['palak corn pulao'],
    [
      ['basmati_rice', 'Royal Aged Basmati Rice', 100, 'g'],
      ['spinach', 'Baby Spinach (Palak)', 80, 'g'],
      ['sweet_corn', 'Organic Sweet Corn', 60, 'g'],
      ['garlic', 'Garlic Cloves', 6, 'g', 'pantry'],
      ['ghee', 'Pure Desi Cow Ghee', 12, 'ml', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'besan_cheela_paneer',
    'Paneer Stuffed Besan Chilla',
    'High Protein',
    ['stuffed besan chilla'],
    [
      ['besan', 'Chana Besan', 75, 'g'],
      ['paneer', 'Fresh Malai Paneer', 75, 'g'],
      ['onion', 'Red Onions', 35, 'g'],
      ['tomato', 'Country Red Tomatoes', 35, 'g'],
      ['coriander_leaves', 'Fresh Coriander Leaves', 10, 'g'],
      ['ghee', 'Pure Desi Cow Ghee', 12, 'ml', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'upma_pongal_combo',
    'Masala Pongal Bowl',
    'South Indian',
    ['dal rice pongal'],
    [
      ['basmati_rice', 'Royal Aged Basmati Rice', 70, 'g'],
      ['moong_dal', 'Dhuli Moong Dal', 50, 'g'],
      ['green_peas', 'Farm Fresh Green Peas', 35, 'g'],
      ['carrot', 'Red Carrots', 30, 'g'],
      ['ghee', 'Pure Desi Cow Ghee', 15, 'ml', 'pantry'],
      ['jeera', 'Whole Cumin Seeds', 1, 'tsp', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'chana_poha',
    'Indori Chana Poha',
    'Breakfast',
    ['indori poha'],
    [
      ['poha', 'Thick Poha', 80, 'g'],
      ['onion', 'Red Onions', 45, 'g'],
      ['aloo_bhujia', 'Aloo Bhujia Sev', 25, 'g'],
      ['pomegranate', 'Ruby Pomegranate', 20, 'g', 'optional'],
      ['lemon', 'Fresh Lemons', 0.5, 'piece'],
      ['turmeric', 'Turmeric Powder', 0.5, 'tsp', 'pantry'],
      ['sunflower_oil', 'Refined Cooking Oil', 10, 'ml', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'butter_roti_dal',
    'Ghee Roti & Dal Tadka Meal',
    'Everyday Meal',
    ['roti dal', 'dal roti'],
    [
      ['atta', 'Chakki Whole Wheat Atta', 90, 'g'],
      ['toor_dal', 'Unpolished Toor Dal', 65, 'g'],
      ['tomato', 'Country Red Tomatoes', 50, 'g'],
      ['onion', 'Red Onions', 45, 'g'],
      ['ghee', 'Pure Desi Cow Ghee', 18, 'ml', 'pantry'],
      ['jeera', 'Whole Cumin Seeds', 1, 'tsp', 'pantry'],
      ['turmeric', 'Turmeric Powder', 0.5, 'tsp', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'garlic_butter_toast',
    'Cheesy Garlic Butter Toast',
    'Quick Snacks',
    ['garlic bread toast'],
    [
      ['bread', 'Whole Wheat Brown Bread', 3, 'piece'],
      ['butter', 'Salted Table Butter', 20, 'g'],
      ['cheese', 'Processed Cheese Slices', 30, 'g'],
      ['garlic', 'Garlic Cloves', 8, 'g'],
      ['coriander_leaves', 'Fresh Coriander Leaves', 10, 'g', 'optional'],
      ['salt', 'Iodized Salt', 0.25, 'tsp', 'pantry'],
    ]
  ),
  r(
    'citrus_cooler',
    'Citrus Honey Mint Cooler',
    'Beverages',
    ['orange mint cooler', 'fresh nimbu pani'],
    [
      ['orange_juice', 'Valencia Orange Juice', 200, 'ml'],
      ['lemon', 'Fresh Lemons', 0.5, 'piece'],
      ['mint_leaves', 'Fresh Mint Leaves', 10, 'g'],
      ['honey', 'Raw Forest Honey', 10, 'ml', 'optional'],
      ['rock_salt', 'Himalayan Rock Salt', 0.25, 'tsp', 'pantry'],
    ]
  ),
  r(
    'shikanji_nimbu',
    'Desi Masala Shikanji (Nimbu Pani)',
    'Beverages',
    ['nimbu pani', 'lemonade', 'shikanji'],
    [
      ['lemon', 'Fresh Juicy Lemons', 1, 'piece'],
      ['mint_leaves', 'Fresh Mint Leaves', 10, 'g', 'optional'],
      ['sugar', 'Sugar', 15, 'g', 'pantry'],
      ['jeera', 'Roasted Cumin Seeds', 0.5, 'tsp', 'pantry'],
      ['rock_salt', 'Himalayan Rock Salt', 0.5, 'tsp', 'pantry'],
    ]
  ),
  r(
    'aloo_shimla_mirch',
    'Aloo Shimla Mirch Sabzi',
    'North Indian',
    ['potato capsicum sabzi'],
    [
      ['potato', 'Fresh Potatoes', 110, 'g'],
      ['capsicum', 'Green Capsicum', 90, 'g'],
      ['onion', 'Red Onions', 50, 'g'],
      ['tomato', 'Country Red Tomatoes', 50, 'g'],
      ['turmeric', 'Turmeric Powder', 0.5, 'tsp', 'pantry'],
      ['jeera', 'Whole Cumin Seeds', 0.5, 'tsp', 'pantry'],
      ['sunflower_oil', 'Refined Cooking Oil', 10, 'ml', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'sooji_cheela',
    'Crispy Rava Vegetable Chilla',
    'Breakfast',
    ['sooji chilla', 'suji chilla', 'rava chilla'],
    [
      ['sooji', 'Roasted Sooji / Rava', 75, 'g'],
      ['curd', 'Set Dahi / Curd', 60, 'g'],
      ['onion', 'Red Onions', 35, 'g'],
      ['tomato', 'Country Red Tomatoes', 35, 'g'],
      ['capsicum', 'Green Capsicum', 30, 'g'],
      ['sunflower_oil', 'Refined Cooking Oil', 10, 'ml', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'dry_fruit_shake',
    'Royal Dry Fruit Energy Shake',
    'Beverages',
    ['dry fruit milkshake', 'badam kaju milk'],
    [
      ['milk', 'Amul Gold Full Cream Milk', 250, 'ml'],
      ['almond', 'California Almonds', 15, 'g'],
      ['cashew', 'Whole Cashews', 15, 'g'],
      ['raisins', 'Golden Raisins', 12, 'g'],
      ['honey', 'Raw Forest Honey', 15, 'ml'],
    ]
  ),
  r(
    'vrat_khichdi_makhana',
    'Navratri Vrat Makhana Thali',
    'Fasting',
    ['vrat thali', 'fasting meal'],
    [
      ['makhana', 'Roasted Makhana', 30, 'g'],
      ['potato', 'Fresh Potatoes', 110, 'g'],
      ['curd', 'Set Dahi / Curd', 100, 'g'],
      ['ghee', 'Pure Desi Cow Ghee', 15, 'ml'],
      ['jeera', 'Whole Cumin Seeds', 1, 'tsp', 'pantry'],
      ['rock_salt', 'Himalayan Rock Salt (Sendha Namak)', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'chana_dal_halwa',
    'Chana Dal Halwa',
    'Desserts',
    ['dal halwa'],
    [
      ['chana_dal', 'Desi Chana Dal', 75, 'g'],
      ['milk', 'Full Cream Milk', 150, 'ml'],
      ['ghee', 'Pure Desi Cow Ghee', 35, 'ml'],
      ['sugar', 'Sugar', 50, 'g', 'pantry'],
      ['cashew', 'Whole Cashews', 10, 'g', 'optional'],
    ]
  ),
  r(
    'moong_dal_halwa',
    'Royal Moong Dal Halwa',
    'Desserts',
    ['moong halwa'],
    [
      ['moong_dal', 'Dhuli Moong Dal', 75, 'g'],
      ['milk', 'Full Cream Milk', 150, 'ml'],
      ['ghee', 'Pure Desi Cow Ghee', 40, 'ml'],
      ['sugar', 'Sugar', 55, 'g', 'pantry'],
      ['almond', 'California Almonds', 10, 'g', 'optional'],
    ]
  ),
  r(
    'malai_kofta',
    'Shahi Malai Kofta',
    'North Indian',
    ['paneer kofta', 'मलाई कोफ्ता'],
    [
      ['paneer', 'Fresh Malai Paneer', 75, 'g'],
      ['potato', 'Fresh Potatoes', 75, 'g'],
      ['tomato', 'Country Red Tomatoes', 100, 'g'],
      ['onion', 'Red Onions', 60, 'g'],
      ['cashew', 'Whole Cashews', 15, 'g'],
      ['maida', 'Refined Wheat Flour', 20, 'g'],
      ['ghee', 'Pure Desi Cow Ghee', 15, 'ml', 'pantry'],
      ['garam_masala', 'Garam Masala', 1, 'tsp', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'palak_kofta',
    'Palak Paneer Kofta Curry',
    'North Indian',
    ['spinach kofta'],
    [
      ['spinach', 'Baby Spinach (Palak)', 100, 'g'],
      ['paneer', 'Fresh Malai Paneer', 65, 'g'],
      ['besan', 'Chana Besan', 30, 'g'],
      ['tomato', 'Country Red Tomatoes', 90, 'g'],
      ['onion', 'Red Onions', 60, 'g'],
      ['garam_masala', 'Garam Masala', 1, 'tsp', 'pantry'],
      ['sunflower_oil', 'Refined Cooking Oil', 20, 'ml', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'chana_dal_khichdi',
    'Chana Dal Masala Khichdi',
    'Comfort Food',
    ['chana dal pulao'],
    [
      ['basmati_rice', 'Royal Aged Basmati Rice', 85, 'g'],
      ['chana_dal', 'Desi Chana Dal', 45, 'g'],
      ['onion', 'Red Onions', 40, 'g'],
      ['tomato', 'Country Red Tomatoes', 40, 'g'],
      ['ghee', 'Pure Desi Cow Ghee', 12, 'ml', 'pantry'],
      ['jeera', 'Whole Cumin Seeds', 1, 'tsp', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'curd_aloo_dahi',
    'Dahi Wale Aloo',
    'North Indian',
    ['dahi aloo', 'yogurt potato curry'],
    [
      ['potato', 'Fresh Potatoes', 140, 'g'],
      ['curd', 'Set Dahi / Curd', 100, 'g'],
      ['turmeric', 'Turmeric Powder', 0.5, 'tsp', 'pantry'],
      ['jeera', 'Whole Cumin Seeds', 1, 'tsp', 'pantry'],
      ['green_chilli', 'Green Chillies', 5, 'g', 'pantry'],
      ['sunflower_oil', 'Refined Cooking Oil', 10, 'ml', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'tomato_soup',
    'Creamy Roasted Tomato Soup',
    'Soups',
    ['tomato soup', 'टमाटर सूप'],
    [
      ['tomato', 'Country Red Tomatoes', 175, 'g'],
      ['onion', 'Red Onions', 30, 'g'],
      ['garlic', 'Garlic Cloves', 5, 'g', 'pantry'],
      ['butter', 'Salted Table Butter', 12, 'g'],
      ['bread', 'Whole Wheat Brown Bread', 1, 'piece', 'optional'],
      ['salt', 'Iodized Salt', 0.5, 'tsp', 'pantry'],
    ]
  ),
  r(
    'sweet_corn_soup',
    'Veg Sweet Corn Soup',
    'Soups',
    ['corn soup', 'स्वीट कॉर्न सूप'],
    [
      ['sweet_corn', 'Organic Sweet Corn', 90, 'g'],
      ['carrot', 'Red Carrots', 30, 'g'],
      ['capsicum', 'Green Capsicum', 25, 'g', 'optional'],
      ['garlic', 'Garlic Cloves', 4, 'g', 'pantry'],
      ['butter', 'Salted Table Butter', 8, 'g'],
      ['salt', 'Iodized Salt', 0.5, 'tsp', 'pantry'],
    ]
  ),
  r(
    'aloo_gobi_matar',
    'Aloo Gobi Matar Dry',
    'North Indian',
    ['gobhi matar aloo'],
    [
      ['cauliflower', 'Fresh Cauliflower', 100, 'g'],
      ['potato', 'Fresh Potatoes', 90, 'g'],
      ['green_peas', 'Farm Fresh Green Peas', 50, 'g'],
      ['onion', 'Red Onions', 45, 'g'],
      ['tomato', 'Country Red Tomatoes', 50, 'g'],
      ['turmeric', 'Turmeric Powder', 0.5, 'tsp', 'pantry'],
      ['garam_masala', 'Garam Masala', 0.5, 'tsp', 'pantry'],
      ['sunflower_oil', 'Refined Cooking Oil', 10, 'ml', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'bhindi_aloo',
    'Aloo Bhindi Fry',
    'North Indian',
    ['potato okra stir fry'],
    [
      ['ladyfinger', 'Fresh Ladyfinger (Bhindi)', 100, 'g'],
      ['potato', 'Fresh Potatoes', 80, 'g'],
      ['onion', 'Red Onions', 40, 'g'],
      ['turmeric', 'Turmeric Powder', 0.5, 'tsp', 'pantry'],
      ['mustard_oil', 'Kachi Ghani Mustard Oil', 12, 'ml', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'matar_kulcha_style',
    'Desi Chana Masala Chaat',
    'Street Food',
    ['pindi chana chaat'],
    [
      ['kala_chana', 'Desi Kala Chana', 85, 'g'],
      ['onion', 'Red Onions', 40, 'g'],
      ['tomato', 'Country Red Tomatoes', 50, 'g'],
      ['ginger', 'Fresh Ginger', 5, 'g', 'pantry'],
      ['lemon', 'Fresh Lemons', 1, 'piece'],
      ['garam_masala', 'Garam Masala', 0.5, 'tsp', 'pantry'],
      ['salt', 'Iodized Salt', 1, 'tsp', 'pantry'],
    ]
  ),
  r(
    'apple_milkshake',
    'Apple Honey Almond Smoothie',
    'Beverages',
    ['apple shake'],
    [
      ['apple', 'Shimla Royal Apples', 120, 'g'],
      ['milk', 'Cow / Full Cream Milk', 220, 'ml'],
      ['honey', 'Raw Forest Honey', 12, 'ml'],
      ['almond', 'California Almonds', 10, 'g', 'optional'],
    ]
  ),
  r(
    'papaya_smoothie',
    'Ripe Papaya Breakfast Bowl',
    'Healthy Breakfast',
    ['papaya bowl'],
    [
      ['papaya', 'Ripe Honey Papaya', 180, 'g'],
      ['curd', 'Set Dahi / Curd', 80, 'g', 'optional'],
      ['honey', 'Raw Forest Honey', 10, 'ml', 'optional'],
      ['lemon', 'Fresh Lemons', 0.5, 'piece'],
    ]
  ),
  r(
    'makhana_namkeen',
    'Ghee Roasted Spiced Makhana',
    'Snacks',
    ['roasted makhana', 'butter makhana'],
    [
      ['makhana', 'Roasted Makhana', 40, 'g'],
      ['ghee', 'Pure Desi Cow Ghee', 10, 'ml'],
      ['turmeric', 'Turmeric Powder', 0.25, 'tsp', 'pantry'],
      ['rock_salt', 'Himalayan Rock Salt', 0.5, 'tsp', 'pantry'],
    ]
  ),
  r(
    'peanut_khakhra_chaat',
    'Masala Khakhra Chaat',
    'Snacks',
    ['khakhra pizza', 'khakhra chaat'],
    [
      ['khakhra', 'Gujarati Methi Khakhra', 50, 'g'],
      ['onion', 'Red Onions', 30, 'g'],
      ['tomato', 'Country Red Tomatoes', 35, 'g'],
      ['aloo_bhujia', 'Aloo Bhujia Sev', 20, 'g'],
      ['lemon', 'Fresh Lemons', 0.5, 'piece'],
      ['coriander_leaves', 'Fresh Coriander Leaves', 10, 'g'],
    ]
  ),
];

// Build fast normalized alias -> dishKey lookup dictionary from all seeded recipes
export const DISH_ALIAS_MAP: Record<string, string> = {};
for (const recipe of SEED_RECIPES) {
  DISH_ALIAS_MAP[recipe.dishKey] = recipe.dishKey;
  DISH_ALIAS_MAP[recipe.dishKey.replace(/_/g, ' ')] = recipe.dishKey;
  DISH_ALIAS_MAP[recipe.dishName.toLowerCase()] = recipe.dishKey;
  for (const alias of recipe.aliases) {
    const cleanAlias = alias.toLowerCase().trim();
    if (cleanAlias && !DISH_ALIAS_MAP[cleanAlias]) {
      DISH_ALIAS_MAP[cleanAlias] = recipe.dishKey;
    }
  }
}
