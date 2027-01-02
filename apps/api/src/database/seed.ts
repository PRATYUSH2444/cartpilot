import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from './connection.js';
import { UserModel } from '../modules/users/user.model.js';
import { CartModel } from '../modules/cart/cart.model.js';
import { MerchantModel } from '../modules/merchants/merchant.model.js';
import { MerchantUserModel } from '../modules/merchants/merchant-user.model.js';
import { ProductModel } from '../modules/catalog/product.model.js';
import { OrderModel } from '../modules/orders/order.model.js';
import { RecipePlanModel } from '../modules/recipe/recipe-plan.model.js';
import { CanonicalIngredientModel } from '../modules/recipe/canonical-ingredient.model.js';
import { SEED_CANONICAL_INGREDIENTS } from '../modules/recipe/canonical-ingredients-seed.data.js';
import {
  ServiceAreaModel,
  StoreModel,
  ServiceabilitySettingsModel,
  AreaWaitlistModel,
} from '../modules/location/models.js';
import { InventoryItemModel } from '../modules/inventory/inventory-item.model.js';
import { InventoryBatchModel } from '../modules/inventory/inventory-batch.model.js';
import { InventoryLedgerModel } from '../modules/inventory/inventory-ledger.model.js';
import { SEED_RECIPES } from '../modules/recipe/recipe-seed.data.js';
import {
  CANONICAL_PRODUCT_IMAGES,
  SEED_MERCHANTS,
  SEED_PRODUCTS_FRESH_GREENS,
  SEED_PRODUCTS_DESI_KIRANA,
} from './seed-data.js';
import { CouponService } from '../modules/coupons/coupon.service.js';
import { InventoryService } from '../modules/inventory/inventory.service.js';
import { syncDefaultCategories } from '../modules/catalog/category.model.js';
import { buildFallbackTranslationsForProduct } from './product-translations.data.js';
import { backfillCatalogTranslations } from './migrations/backfill-product-translations.js';
import { env } from '../config/env.config.js';
import { logger } from '../common/logging/logger.js';

export function inferIngredientKeys(name: string, aliases: string[] = []): string[] {
  const combined = [name, ...aliases].join(' ').toLowerCase();
  const keys = new Set<string>();

  if (
    combined.includes('paneer') ||
    combined.includes('cottage cheese') ||
    combined.includes('chenna')
  )
    keys.add('paneer');
  if (combined.includes('butter') || combined.includes('makhan')) keys.add('butter');
  if (combined.includes('tomato') || combined.includes('tamatar')) keys.add('tomato');
  if (combined.includes('onion') || combined.includes('pyaz') || combined.includes('kanda'))
    keys.add('onion');
  if (combined.includes('potato') || combined.includes('aloo') || combined.includes('alu'))
    keys.add('potato');
  if (combined.includes('peas') || combined.includes('matar') || combined.includes('mutter'))
    keys.add('green_peas');
  if (combined.includes('rice') || combined.includes('chawal') || combined.includes('basmati'))
    keys.add('basmati_rice');
  if (combined.includes('ghee')) keys.add('ghee');
  if (combined.includes('cumin') || combined.includes('jeera')) keys.add('jeera');
  if (combined.includes('garam masala')) keys.add('garam_masala');
  if (combined.includes('ginger') || combined.includes('adrak')) keys.add('ginger');
  if (combined.includes('garlic') || combined.includes('lahsun')) keys.add('garlic');
  if (combined.includes('turmeric') || combined.includes('haldi')) keys.add('turmeric');
  const isCapsicum = combined.includes('capsicum') || combined.includes('shimla');
  if (
    !isCapsicum &&
    !combined.includes('powder') &&
    (combined.includes('chilli') || /\b(?:hari\s+)?mirch\b|\bmirchi\b/.test(combined))
  ) {
    keys.add('green_chilli');
  }
  if (combined.includes('chilli powder') || combined.includes('lal mirch'))
    keys.add('chilli_powder');
  if (combined.includes('coriander') || combined.includes('dhania')) keys.add('coriander');
  if (combined.includes('salt') || combined.includes('namak')) keys.add('salt');
  if (combined.includes('curd') || combined.includes('dahi') || combined.includes('yogurt'))
    keys.add('curd');
  if (combined.includes('milk') || combined.includes('doodh')) keys.add('milk');
  if (combined.includes('cream') || combined.includes('malai')) keys.add('cream');
  if (combined.includes('cashew') || combined.includes('kaju')) keys.add('cashew');
  if (combined.includes('atta') || combined.includes('wheat') || combined.includes('gehu'))
    keys.add('atta');
  if (combined.includes('toor') || combined.includes('arhar')) keys.add('toor_dal');
  if (combined.includes('moong')) keys.add('moong_dal');
  if (combined.includes('urad')) keys.add('urad_dal');
  if (combined.includes('chana') || combined.includes('chole') || combined.includes('chickpeas'))
    keys.add('chickpeas');
  if (combined.includes('rajma') || combined.includes('kidney beans')) keys.add('rajma');
  if (combined.includes('spinach') || combined.includes('palak')) keys.add('spinach');
  if (combined.includes('cauliflower') || combined.includes('gobi')) keys.add('cauliflower');
  if (combined.includes('oil') || combined.includes('tel')) keys.add('oil');
  if (combined.includes('sugar') || combined.includes('cheeni')) keys.add('sugar');
  if (combined.includes('capsicum') || combined.includes('shimla')) keys.add('capsicum');
  if (combined.includes('kasuri methi') || combined.includes('fenugreek')) keys.add('kasuri_methi');

  if (combined.includes('soap') || combined.includes('bathing')) keys.add('bathing_soap');
  if (combined.includes('floor cleaner') || combined.includes('cleaner')) keys.add('floor_cleaner');
  if (combined.includes('baby cereal') || combined.includes('ragi')) keys.add('baby_cereal');
  if (combined.includes('dog biscuit') || combined.includes('dog')) keys.add('dog_biscuits');
  if (combined.includes('lemon') || combined.includes('nimbu')) keys.add('lemon');
  if (combined.includes('honey') || combined.includes('shahad')) keys.add('honey');
  if (combined.includes('apple')) keys.add('apple');
  if (combined.includes('banana')) keys.add('banana');
  if (combined.includes('grapes')) keys.add('grapes');
  if (combined.includes('orange juice')) keys.add('orange_juice');
  else if (combined.includes('orange')) keys.add('orange');
  if (combined.includes('pomegranate') || combined.includes('anar')) keys.add('pomegranate');
  if (combined.includes('guava') || combined.includes('amrood')) keys.add('guava');
  if (combined.includes('papaya')) keys.add('papaya');
  if (combined.includes('coconut water')) keys.add('coconut_water');
  if (combined.includes('brown bread') || combined.includes('bread')) keys.add('bread');
  if (combined.includes('butter pav') || combined.includes('pav')) keys.add('pav');
  if (combined.includes('sattu')) keys.add('sattu');
  if (combined.includes('besan')) keys.add('besan');
  if (combined.includes('maida')) keys.add('maida');
  if (combined.includes('sooji') || combined.includes('rava')) keys.add('sooji');
  if (combined.includes('poha')) keys.add('poha');
  if (combined.includes('oats')) keys.add('oats');
  if (combined.includes('chana dal')) keys.add('chana_dal');
  if (combined.includes('kala chana')) keys.add('kala_chana');
  if (combined.includes('cheese')) keys.add('cheese');
  if (combined.includes('mushroom')) keys.add('mushroom');
  if (combined.includes('mint') || combined.includes('pudina')) keys.add('mint_leaves');
  if (combined.includes('ladyfinger') || combined.includes('bhindi')) keys.add('ladyfinger');
  if (combined.includes('carrot') || combined.includes('gajar')) keys.add('carrot');
  if (combined.includes('mustard oil')) keys.add('mustard_oil');
  if (combined.includes('sunflower oil')) keys.add('sunflower_oil');
  if (combined.includes('rock salt') || combined.includes('sendha')) keys.add('rock_salt');
  if (combined.includes('almond') || combined.includes('badam')) keys.add('almond');
  if (combined.includes('raisin') || combined.includes('kishmish')) keys.add('raisins');
  if (combined.includes('bhujia')) keys.add('aloo_bhujia');
  if (combined.includes('makhana')) keys.add('makhana');
  if (combined.includes('biscuit') || combined.includes('parle')) keys.add('biscuits');
  if (combined.includes('khakhra')) keys.add('khakhra');
  if (combined.includes('idli') || combined.includes('dosa')) keys.add('idli_dosa_batter');
  if (combined.includes('sweet corn') || combined.includes('corn')) keys.add('sweet_corn');
  if (combined.includes('maggi') || combined.includes('noodles')) keys.add('noodles');

  if (keys.size === 0) {
    keys.add(name.toLowerCase().replace(/[^\w]/g, '_'));
  }

  return Array.from(keys);
}

const DEFAULT_STORE_SLOTS = {
  morningLabel: 'Morning Slot (6:00 AM – 10:00 AM)',
  eveningLabel: 'Evening Slot (5:00 PM – 9:00 PM)',
  cutoffHour: 14,
};

const CORE_SERVICE_AREAS = [
  {
    pincode: '201308',
    city: 'Greater Noida',
    locality: 'La Residencia & Greater Noida West',
    state: 'Uttar Pradesh',
    centre: { lat: 28.5961, lng: 77.4418 },
    radiusKm: 15,
    status: 'active',
    type: 'pincode',
    storeId: 'store_ncr_01',
  },
  {
    pincode: '201301',
    city: 'Noida',
    locality: 'Sector 62 / Sector 1',
    state: 'Uttar Pradesh',
    centre: { lat: 28.6279, lng: 77.3649 },
    radiusKm: 15,
    status: 'active',
    type: 'pincode',
    storeId: 'store_ncr_01',
  },
  {
    pincode: '201305',
    city: 'Noida',
    locality: 'Sector 137 / Express View',
    state: 'Uttar Pradesh',
    centre: { lat: 28.5067, lng: 77.4106 },
    radiusKm: 15,
    status: 'active',
    type: 'pincode',
    storeId: 'store_ncr_01',
  },
  {
    pincode: '201310',
    city: 'Greater Noida',
    locality: 'Knowledge Park / Pari Chowk',
    state: 'Uttar Pradesh',
    centre: { lat: 28.4744, lng: 77.504 },
    radiusKm: 18,
    status: 'active',
    type: 'pincode',
    storeId: 'store_ncr_01',
  },
  {
    pincode: '201009',
    city: 'Greater Noida',
    locality: 'Gaur City 2',
    state: 'Uttar Pradesh',
    centre: { lat: 28.6139, lng: 77.428 },
    radiusKm: 15,
    status: 'active',
    type: 'pincode',
    storeId: 'store_ncr_01',
  },
  {
    pincode: '560038',
    city: 'Bengaluru',
    locality: 'Indiranagar',
    state: 'Karnataka',
    centre: { lat: 12.9784, lng: 77.6408 },
    radiusKm: 15,
    status: 'active',
    type: 'pincode',
    storeId: 'store_blr_01',
  },
  {
    pincode: '560103',
    city: 'Bengaluru',
    locality: 'Bellandur & Outer Ring Road',
    state: 'Karnataka',
    centre: { lat: 12.926, lng: 77.6762 },
    radiusKm: 18,
    status: 'active',
    type: 'pincode',
    storeId: 'store_blr_01',
  },
  {
    pincode: '560066',
    city: 'Bengaluru',
    locality: 'Whitefield',
    state: 'Karnataka',
    centre: { lat: 12.9698, lng: 77.75 },
    radiusKm: 18,
    status: 'active',
    type: 'pincode',
    storeId: 'store_blr_01',
  },
  {
    pincode: '560034',
    city: 'Bengaluru',
    locality: 'Koramangala',
    state: 'Karnataka',
    centre: { lat: 12.9352, lng: 77.6245 },
    radiusKm: 15,
    status: 'active',
    type: 'pincode',
    storeId: 'store_blr_01',
  },
  {
    pincode: '800001',
    city: 'Patna',
    locality: 'Boring Road & Fraser Road',
    state: 'Bihar',
    centre: { lat: 25.611, lng: 85.118 },
    radiusKm: 18,
    status: 'active',
    type: 'pincode',
    storeId: 'store_patna_01',
  },
  {
    pincode: '800020',
    city: 'Patna',
    locality: 'Kankarbagh & Lohia Nagar',
    state: 'Bihar',
    centre: { lat: 25.591, lng: 85.158 },
    radiusKm: 18,
    status: 'active',
    type: 'pincode',
    storeId: 'store_patna_01',
  },
  {
    pincode: '800016',
    city: 'Patna',
    locality: 'Rajendra Nagar',
    state: 'Bihar',
    centre: { lat: 25.604, lng: 85.165 },
    radiusKm: 18,
    status: 'active',
    type: 'pincode',
    storeId: 'store_patna_01',
  },
  {
    pincode: '800014',
    city: 'Patna',
    locality: 'Bailey Road & Sheikhpura',
    state: 'Bihar',
    centre: { lat: 25.609, lng: 85.086 },
    radiusKm: 18,
    status: 'active',
    type: 'pincode',
    storeId: 'store_patna_01',
  },
  {
    pincode: '800013',
    city: 'Patna',
    locality: 'Patliputra Colony',
    state: 'Bihar',
    centre: { lat: 25.629, lng: 85.106 },
    radiusKm: 18,
    status: 'active',
    type: 'pincode',
    storeId: 'store_patna_01',
  },
  {
    pincode: '800004',
    city: 'Patna',
    locality: 'Ashok Rajpath & Bankipore',
    state: 'Bihar',
    centre: { lat: 25.619, lng: 85.16 },
    radiusKm: 18,
    status: 'active',
    type: 'pincode',
    storeId: 'store_patna_01',
  },
  {
    pincode: '801503',
    city: 'Patna',
    locality: 'Danapur Cantt',
    state: 'Bihar',
    centre: { lat: 25.621, lng: 85.041 },
    radiusKm: 20,
    status: 'active',
    type: 'pincode',
    storeId: 'store_patna_01',
  },
];

const CORE_DARK_STORES = [
  {
    storeId: 'store_ncr_01',
    code: 'DARK-NCR-01',
    name: 'SMARTCART NCR Dark-Store Hub',
    address: 'Knowledge Park III, Greater Noida, Uttar Pradesh 201310',
    city: 'Greater Noida',
    state: 'Uttar Pradesh',
    lat: 28.4744,
    lng: 77.504,
    serviceRadiusKm: 25,
    serviceablePincodes: ['201308', '201301', '201305', '201310', '201009'],
    deliveryFeePaise: 4000,
    freeDeliveryThresholdPaise: 50000,
    minOrderPaise: 0,
    maxActiveOrders: 60,
    operatingHours: { openTime: '06:00', closeTime: '22:00' },
    deliverySlots: DEFAULT_STORE_SLOTS,
    isDefault: false,
    status: 'active' as const,
  },
  {
    storeId: 'store_blr_01',
    code: 'DARK-BLR-01',
    name: 'SMARTCART Bengaluru Tech-Corridor Hub',
    address: 'Outer Ring Road, Bellandur, Bengaluru, Karnataka 560103',
    city: 'Bengaluru',
    state: 'Karnataka',
    lat: 12.926,
    lng: 77.6762,
    serviceRadiusKm: 25,
    serviceablePincodes: ['560038', '560103', '560066', '560034'],
    deliveryFeePaise: 4000,
    freeDeliveryThresholdPaise: 50000,
    minOrderPaise: 0,
    maxActiveOrders: 80,
    operatingHours: { openTime: '06:00', closeTime: '22:00' },
    deliverySlots: DEFAULT_STORE_SLOTS,
    isDefault: true,
    status: 'active' as const,
  },
  {
    storeId: 'store_patna_01',
    code: 'DARK-PAT-01',
    name: 'SMARTCART Central Facility Hub',
    address: 'Boring Road Crossing, Patna, Bihar 800001',
    city: 'Patna',
    state: 'Bihar',
    lat: 25.5941,
    lng: 85.1376,
    serviceRadiusKm: 30,
    serviceablePincodes: ['800001', '800004', '800013', '800014', '800016', '800020', '801503'],
    deliveryFeePaise: 4000,
    freeDeliveryThresholdPaise: 50000,
    minOrderPaise: 0,
    maxActiveOrders: 50,
    operatingHours: { openTime: '06:00', closeTime: '21:30' },
    deliverySlots: DEFAULT_STORE_SLOTS,
    isDefault: false,
    status: 'active' as const,
  },
];

export async function runSeed(dropExisting = false): Promise<void> {
  logger.info({ dropExisting }, '🌱 Starting SMARTCART Database Seeding Process...');

  if (mongoose.connection.readyState !== 1) {
    await connectDatabase();
  }

  if (dropExisting) {
    logger.warn('Clearing existing seed collections...');
    await ProductModel.deleteMany({});
    await MerchantUserModel.deleteMany({});
    await MerchantModel.deleteMany({});
    await UserModel.deleteMany({});
  }

  // 1. Seed Users (Admin, Merchant, Customer with both @cartpilot.com/@freshgrocers.com and @example.com aliases)
  const salt = await bcrypt.genSalt(10);
  const adminPasswordHash = await bcrypt.hash('Admin1234!', salt);
  const merchantPasswordHash = await bcrypt.hash('Merchant1234!', salt);
  const customerPasswordHash = await bcrypt.hash('Customer1234!', salt);
  const omsPasswordHash = await bcrypt.hash('Oms1234!', salt);

  await UserModel.findOneAndUpdate(
    { email: 'oms@cartpilot.com' },
    {
      name: 'Arjun Verma (Dark Store Hub)',
      email: 'oms@cartpilot.com',
      passwordHash: omsPasswordHash,
      role: 'OMS_OPERATOR',
      isActive: true,
      tokenVersion: 0,
      isEmailVerified: true,
      isPhoneVerified: true,
    },
    { upsert: true, returnDocument: 'after' }
  );

  await UserModel.findOneAndUpdate(
    { email: 'admin@cartpilot.com' },
    {
      name: 'System Administrator',
      email: 'admin@cartpilot.com',
      passwordHash: adminPasswordHash,
      role: 'ADMIN',
      isActive: true,
      tokenVersion: 0,
      isEmailVerified: true,
      isPhoneVerified: true,
    },
    { upsert: true, returnDocument: 'after' }
  );

  await UserModel.findOneAndUpdate(
    { email: 'admin@example.com' },
    {
      name: 'System Administrator',
      email: 'admin@example.com',
      passwordHash: adminPasswordHash,
      role: 'ADMIN',
      isActive: true,
      tokenVersion: 0,
      isEmailVerified: true,
      isPhoneVerified: true,
    },
    { upsert: true, returnDocument: 'after' }
  );

  const merchantUserPrimary = await UserModel.findOneAndUpdate(
    { email: 'merchant@freshgrocers.com' },
    {
      name: 'Ramesh Patel (Merchant)',
      email: 'merchant@freshgrocers.com',
      passwordHash: merchantPasswordHash,
      role: 'MERCHANT',
      isActive: true,
      tokenVersion: 0,
      isEmailVerified: true,
      isPhoneVerified: true,
    },
    { upsert: true, returnDocument: 'after' }
  );

  const merchantUserSecondary = await UserModel.findOneAndUpdate(
    { email: 'merchant@example.com' },
    {
      name: 'Ramesh Patel (Merchant)',
      email: 'merchant@example.com',
      passwordHash: merchantPasswordHash,
      role: 'MERCHANT',
      isActive: true,
      tokenVersion: 0,
      isEmailVerified: true,
      isPhoneVerified: true,
    },
    { upsert: true, returnDocument: 'after' }
  );

  const customerUserPrimary = await UserModel.findOneAndUpdate(
    { email: 'customer@example.com' },
    {
      name: 'Priya Sharma (Shopper)',
      email: 'customer@example.com',
      passwordHash: customerPasswordHash,
      role: 'CUSTOMER',
      isActive: true,
      tokenVersion: 0,
      isEmailVerified: true,
      isPhoneVerified: true,
    },
    { upsert: true, returnDocument: 'after' }
  );

  const customerUserSecondary = await UserModel.findOneAndUpdate(
    { email: 'customer@cartpilot.com' },
    {
      name: 'Priya Sharma (Shopper)',
      email: 'customer@cartpilot.com',
      passwordHash: customerPasswordHash,
      role: 'CUSTOMER',
      isActive: true,
      tokenVersion: 0,
      isEmailVerified: true,
      isPhoneVerified: true,
    },
    { upsert: true, returnDocument: 'after' }
  );

  logger.info('✅ Seeded Core Users across all role aliases');

  // 2. Seed Merchants
  const createdMerchants: Record<string, mongoose.Types.ObjectId> = {};

  for (const merchantData of SEED_MERCHANTS) {
    const merchant = await MerchantModel.findOneAndUpdate(
      { slug: merchantData.slug },
      { ...merchantData },
      { upsert: true, returnDocument: 'after' }
    );
    createdMerchants[merchantData.slug] = merchant._id;
  }

  logger.info({ count: Object.keys(createdMerchants).length }, '✅ Seeded Active Merchants');

  // 3. Link Merchant Users to Merchant
  const freshGreensId = createdMerchants['fresh-greens-organics'];
  if (freshGreensId) {
    await MerchantUserModel.findOneAndUpdate(
      { userId: merchantUserPrimary._id, merchantId: freshGreensId },
      { role: 'OWNER' },
      { upsert: true, returnDocument: 'after' }
    );
    await MerchantUserModel.findOneAndUpdate(
      { userId: merchantUserSecondary._id, merchantId: freshGreensId },
      { role: 'OWNER' },
      { upsert: true, returnDocument: 'after' }
    );
  }

  // 4. Seed Products for Merchant A (Fresh Greens Organics)
  await syncDefaultCategories();
  let freshGreensProductCount = 0;
  for (const productData of SEED_PRODUCTS_FRESH_GREENS) {
    const keys = inferIngredientKeys(productData.name, productData.aliases);
    const loc = buildFallbackTranslationsForProduct(productData);
    await ProductModel.findOneAndUpdate(
      { merchantId: freshGreensId, slug: productData.slug },
      {
        ...productData,
        merchantId: freshGreensId,
        ingredientKeys: keys,
        translations: loc.translations,
        searchAliases: loc.searchAliases,
        isVegetarian: true,
        isActive: true,
      },
      { upsert: true, returnDocument: 'after' }
    );
    freshGreensProductCount++;
  }

  // 5. Seed Products for Merchant B (Desi Kirana & Spices)
  const desiKiranaId = createdMerchants['desi-kirana-spices'];
  let desiKiranaProductCount = 0;
  for (const productData of SEED_PRODUCTS_DESI_KIRANA) {
    const keys = inferIngredientKeys(productData.name, productData.aliases);
    const loc = buildFallbackTranslationsForProduct(productData);
    await ProductModel.findOneAndUpdate(
      { merchantId: desiKiranaId, slug: productData.slug },
      {
        ...productData,
        merchantId: desiKiranaId,
        ingredientKeys: keys,
        translations: loc.translations,
        searchAliases: loc.searchAliases,
        isVegetarian: true,
        isActive: true,
      },
      { upsert: true, returnDocument: 'after' }
    );
    desiKiranaProductCount++;
  }

  logger.info(
    {
      freshGreensCount: freshGreensProductCount,
      desiKiranaCount: desiKiranaProductCount,
      total: freshGreensProductCount + desiKiranaProductCount,
    },
    '✅ Seeded Catalog Products with Diet Tags, Aliases, and Canonical Ingredient Mapping'
  );

  // 5.1 Seed Canonical Ingredients + 100+ Authentic Indian Dishes into recipes & canonical_ingredients
  const { recipeSeedCount } = await ensureAiLibrarySeeded(true);
  logger.info(
    { recipeSeedCount },
    '✅ Seeded Canonical Ingredients & 100+ Indian Recipes into MongoDB (0-token lookup ready)'
  );

  // 6. Seed Realistic Operational Orders for Fresh Greens Organics
  const orderUser = customerUserSecondary || customerUserPrimary;
  if (orderUser && freshGreensId) {
    const freshGreensProducts = await ProductModel.find({ merchantId: freshGreensId });
    if (freshGreensProducts.length > 0) {
      const productBySlug = new Map(freshGreensProducts.map((p) => [p.slug, p]));

      const defaultAddress = {
        name: orderUser.name || 'Priya Sharma',
        phone: orderUser.phone || '+919876543210',
        email: orderUser.email,
        street: 'Flat 402, Green Glen Layout, Bellandur',
        city: 'Bengaluru',
        state: 'Karnataka',
        postalCode: '560103',
      };

      const initialOrders = [
        {
          orderNumber: 'CP-10248',
          tokenNumber: 'TKN-105',
          storeId: 'store_blr_01',
          userId: orderUser._id,
          merchantId: freshGreensId,
          status: 'CONFIRMED' as const,
          placedAt: new Date(Date.now() - 10 * 60 * 1000), // 10 min ago
          shippingAddressSnapshot: { ...defaultAddress, street: 'Flat 101, Indiranagar 12th Main' },
          deliveryNote: 'Please ring bell and leave with security',
          items: [
            {
              productId: productBySlug.get('organic-tomatoes')?._id || freshGreensProducts[0]!._id,
              name: 'Organic Tomatoes',
              category: 'FRUITS_VEGETABLES',
              unitPricePaise: 4000,
              quantity: 2,
              subtotalPaise: 8000,
              packageSize: 500,
              packageUnit: 'G',
            },
            {
              productId:
                productBySlug.get('baby-spinach-palak')?._id || freshGreensProducts[1]!._id,
              name: 'Baby Spinach (Palak)',
              category: 'FRUITS_VEGETABLES',
              unitPricePaise: 2500,
              quantity: 1,
              subtotalPaise: 2500,
              packageSize: 250,
              packageUnit: 'G',
            },
            {
              productId: productBySlug.get('cow-milk')?._id || freshGreensProducts[2]!._id,
              name: 'Cow Milk',
              category: 'DAIRY_BREAKFAST',
              unitPricePaise: 10000,
              quantity: 1,
              subtotalPaise: 10000,
              packageSize: 1,
              packageUnit: 'L',
            },
          ],
          pricingSnapshot: {
            subtotalPaise: 20500,
            deliveryFeePaise: 0,
            platformFeePaise: 825,
            taxPaise: 0,
            discountPaise: 0,
            totalPaise: 21325,
          },
        },
        {
          orderNumber: 'CP-10247',
          tokenNumber: 'TKN-104',
          storeId: 'store_blr_01',
          userId: orderUser._id,
          merchantId: freshGreensId,
          status: 'PACKING' as const,
          placedAt: new Date(Date.now() - 28 * 60 * 1000), // 28 min ago
          shippingAddressSnapshot: { ...defaultAddress, street: 'A-204, Diamond District, HAL' },
          deliveryNote: 'Call before delivery',
          items: [
            {
              productId:
                productBySlug.get('aashirvaad-sharbati-atta')?._id || freshGreensProducts[0]!._id,
              name: 'Aashirvaad Atta',
              category: 'ATTA_RICE_DAL',
              unitPricePaise: 34000,
              quantity: 1,
              subtotalPaise: 34000,
              packageSize: 5,
              packageUnit: 'KG',
            },
            {
              productId: productBySlug.get('moong-dal')?._id || freshGreensProducts[1]!._id,
              name: 'Moong Dal',
              category: 'ATTA_RICE_DAL',
              unitPricePaise: 8000,
              quantity: 1,
              subtotalPaise: 8000,
              packageSize: 500,
              packageUnit: 'G',
            },
          ],
          pricingSnapshot: {
            subtotalPaise: 42000,
            deliveryFeePaise: 0,
            platformFeePaise: 800,
            taxPaise: 0,
            discountPaise: 0,
            totalPaise: 42800,
          },
        },
        {
          orderNumber: 'CP-10246',
          tokenNumber: 'TKN-103',
          storeId: 'store_blr_01',
          userId: orderUser._id,
          merchantId: freshGreensId,
          status: 'PACKING' as const,
          placedAt: new Date(Date.now() - 45 * 60 * 1000), // 45 min ago
          shippingAddressSnapshot: { ...defaultAddress, street: 'House 55, Defence Colony' },
          items: [
            {
              productId: productBySlug.get('whole-wheat-bread')?._id || freshGreensProducts[2]!._id,
              name: 'Whole Wheat Bread',
              category: 'DAIRY_BREAKFAST',
              unitPricePaise: 3500,
              quantity: 2,
              subtotalPaise: 7000,
              packageSize: 400,
              packageUnit: 'G',
            },
            {
              productId: productBySlug.get('cow-milk')?._id || freshGreensProducts[2]!._id,
              name: 'Cow Milk',
              category: 'DAIRY_BREAKFAST',
              unitPricePaise: 10000,
              quantity: 1,
              subtotalPaise: 10000,
              packageSize: 1,
              packageUnit: 'L',
            },
          ],
          pricingSnapshot: {
            subtotalPaise: 17000,
            deliveryFeePaise: 0,
            platformFeePaise: 850,
            taxPaise: 0,
            discountPaise: 0,
            totalPaise: 17850,
          },
        },
        {
          orderNumber: 'CP-10245',
          tokenNumber: 'TKN-102',
          storeId: 'store_blr_01',
          userId: orderUser._id,
          merchantId: freshGreensId,
          status: 'OUT_FOR_DELIVERY' as const,
          placedAt: new Date(Date.now() - 65 * 60 * 1000), // 65 min ago
          shippingAddressSnapshot: { ...defaultAddress, street: 'B-12, Green Glen Layout' },
          items: [
            {
              productId:
                productBySlug.get('california-almonds')?._id || freshGreensProducts[0]!._id,
              name: 'California Almonds',
              category: 'SNACKS_MUNCHIES',
              unitPricePaise: 28000,
              quantity: 1,
              subtotalPaise: 28000,
              packageSize: 250,
              packageUnit: 'G',
            },
            {
              productId: productBySlug.get('organic-honey')?._id || freshGreensProducts[1]!._id,
              name: 'Organic Honey',
              category: 'SNACKS_MUNCHIES',
              unitPricePaise: 35000,
              quantity: 1,
              subtotalPaise: 35000,
              packageSize: 500,
              packageUnit: 'G',
            },
          ],
          pricingSnapshot: {
            subtotalPaise: 63000,
            deliveryFeePaise: 0,
            platformFeePaise: 0,
            taxPaise: 0,
            discountPaise: 0,
            totalPaise: 63000,
          },
        },
        {
          orderNumber: 'CP-10244',
          tokenNumber: 'TKN-101',
          storeId: 'store_blr_01',
          userId: orderUser._id,
          merchantId: freshGreensId,
          status: 'DELIVERED' as const,
          placedAt: new Date(Date.now() - 3 * 3600 * 1000),
          deliveredAt: new Date(Date.now() - 2 * 3600 * 1000),
          shippingAddressSnapshot: defaultAddress,
          items: [
            {
              productId: productBySlug.get('basmati-rice')?._id || freshGreensProducts[0]!._id,
              name: 'Basmati Rice',
              category: 'ATTA_RICE_DAL',
              unitPricePaise: 15000,
              quantity: 2,
              subtotalPaise: 30000,
              packageSize: 1,
              packageUnit: 'KG',
            },
          ],
          pricingSnapshot: {
            subtotalPaise: 30000,
            deliveryFeePaise: 0,
            platformFeePaise: 0,
            taxPaise: 0,
            discountPaise: 0,
            totalPaise: 30000,
          },
        },
      ];

      for (const orderData of initialOrders) {
        await OrderModel.findOneAndUpdate(
          { orderNumber: orderData.orderNumber },
          { ...orderData },
          { upsert: true, returnDocument: 'after' }
        );
      }
      logger.info(
        { count: initialOrders.length },
        '✅ Seeded Operational Orders for Fresh Greens Organics'
      );
    }
  }

  // 7. Seed Production Service Areas, Dark Stores & Serviceability Settings
  await ServiceabilitySettingsModel.findOneAndUpdate(
    { key: 'GLOBAL' },
    {
      key: 'GLOBAL',
      enforcement: 'on',
      allowBrowseWhenUnserviceable: false,
      minDemandDisplayThreshold: 3,
      deliverySlots: [
        {
          id: 'morning',
          label: 'Morning Slot (6:00 AM – 10:00 AM)',
          cutoffTime: '00:00',
          startHour: 6,
          endHour: 10,
        },
        {
          id: 'evening',
          label: 'Evening Slot (5:00 PM – 9:00 PM)',
          cutoffTime: '15:00',
          startHour: 17,
          endHour: 21,
        },
      ],
    },
    { upsert: true, returnDocument: 'after' }
  );

  for (const area of CORE_SERVICE_AREAS) {
    await ServiceAreaModel.findOneAndUpdate(
      { pincode: area.pincode },
      { ...area },
      { upsert: true, returnDocument: 'after' }
    );
  }

  for (const store of CORE_DARK_STORES) {
    await StoreModel.findOneAndUpdate(
      { storeId: store.storeId },
      { ...store },
      { upsert: true, returnDocument: 'after' }
    );
  }

  logger.info(
    { areaCount: CORE_SERVICE_AREAS.length, storeCount: CORE_DARK_STORES.length },
    '✅ Seeded Active Service Areas and Dark Stores'
  );

  // 8. Seed baseline Dark Store Inventory Items, FEFO Batches & Ledger across all active hubs (bulk-optimized)
  const seededStoreIds = CORE_DARK_STORES.map((s) => s.storeId);
  const [allProducts, existingInvRows] = await Promise.all([
    ProductModel.find({}).lean(),
    InventoryItemModel.find({ storeId: { $in: seededStoreIds } })
      .select('storeId productId')
      .lean(),
  ]);
  const existingInvSet = new Set(
    existingInvRows.map((i) => `${i.storeId}:${i.productId.toString()}`)
  );

  const productBulkOps: any[] = [];
  const seededProductIds = new Set<string>();
  const invToInsert: any[] = [];
  const batchToInsert: Array<{
    _id: mongoose.Types.ObjectId;
    storeId: string;
    productId: mongoose.Types.ObjectId;
    supplierId: mongoose.Types.ObjectId;
    batchNumber: string;
    binLocation: string;
    expiryDate: Date;
    unitSupplyPricePaise: number;
    initialQty: number;
    qtyRemaining: number;
    damagedQty: number;
    status: 'ACTIVE';
  }> = [];
  const ledgerToInsert: any[] = [];

  for (const prod of allProducts) {
    const unitSupply = Math.max(100, Math.round(prod.pricePaise * 0.78));
    const expiryDays = prod.shelfLifeDays || (prod.category === 'FRUITS_VEGETABLES' ? 5 : 14);
    if (!prod.supplyPricePaise) {
      productBulkOps.push({
        updateOne: {
          filter: { _id: prod._id },
          update: {
            $set: {
              supplyPricePaise: unitSupply,
              approvalStatus: prod.approvalStatus || 'APPROVED',
              shelfLifeDays: expiryDays,
            },
          },
        },
      });
    }

    const qty = Math.max(0, prod.availableStock || 40);
    const binLoc = `${prod.category.slice(0, 2)}-01`;
    const expiryDate = new Date(Date.now() + expiryDays * 24 * 60 * 60 * 1000);

    for (const storeId of seededStoreIds) {
      const invKey = `${storeId}:${prod._id.toString()}`;
      if (existingInvSet.has(invKey)) continue;

      seededProductIds.add(prod._id.toString());
      invToInsert.push({
        storeId,
        productId: prod._id,
        supplierId: prod.merchantId,
        onHand: qty,
        reserved: 0,
        damaged: 0,
        expired: 0,
        inTransit: 0,
        returned: 0,
        defaultBinLocation: binLoc,
      });

      if (qty > 0) {
        const batchId = new mongoose.Types.ObjectId();
        const storeTag = storeId.replace(/^store_/, '').toUpperCase();
        const batchNumber = `SEED-${storeTag}-${prod.slug.slice(0, 8).toUpperCase()}`;
        batchToInsert.push({
          _id: batchId,
          storeId,
          productId: prod._id,
          supplierId: prod.merchantId,
          batchNumber,
          binLocation: binLoc,
          expiryDate,
          unitSupplyPricePaise: unitSupply,
          initialQty: qty,
          qtyRemaining: qty,
          damagedQty: 0,
          status: 'ACTIVE',
        });

        ledgerToInsert.push({
          storeId,
          productId: prod._id,
          supplierId: prod.merchantId,
          batchId,
          batchNumber,
          type: 'RECEIVED',
          quantityDelta: qty,
          reservedDelta: 0,
          onHandBefore: 0,
          onHandAfter: qty,
          reservedBefore: 0,
          reservedAfter: 0,
          unitSupplyPricePaise: unitSupply,
          actorId: 'system_seed',
          actorRole: 'SYSTEM',
          reason: 'Initial Dark Store hub baseline inventory seed',
          referenceType: 'SEED',
        });
      }
    }
  }

  await Promise.all([
    productBulkOps.length > 0 ? ProductModel.bulkWrite(productBulkOps) : Promise.resolve(),
    invToInsert.length > 0 ? InventoryItemModel.insertMany(invToInsert) : Promise.resolve(),
    batchToInsert.length > 0 ? InventoryBatchModel.insertMany(batchToInsert) : Promise.resolve(),
    ledgerToInsert.length > 0 ? InventoryLedgerModel.insertMany(ledgerToInsert) : Promise.resolve(),
  ]);

  if (seededProductIds.size > 0) {
    const prodObjectIds = Array.from(seededProductIds).map((id) => new mongoose.Types.ObjectId(id));
    const stockTotals = await InventoryItemModel.aggregate<{
      _id: mongoose.Types.ObjectId;
      totalAvail: number;
    }>([
      { $match: { productId: { $in: prodObjectIds } } },
      {
        $group: {
          _id: '$productId',
          totalAvail: { $sum: { $max: [0, { $subtract: ['$onHand', '$reserved'] }] } },
        },
      },
    ]);
    if (stockTotals.length > 0) {
      await ProductModel.bulkWrite(
        stockTotals.map((row) => ({
          updateOne: {
            filter: { _id: row._id },
            update: { $set: { availableStock: row.totalAvail } },
          },
        }))
      );
    }
  }
  const invSeedCount = invToInsert.length;
  logger.info(
    { invSeedCount },
    '✅ Seeded Central Dark Store Inventory Items, FEFO Batches & Immutable Ledger'
  );

  await CouponService.ensureDefaultCoupons();
  logger.info('✅ Seeded Default Promotional Coupons (WELCOME, FRESH50)');

  logger.info('🎉 Database seeding completed cleanly!');
}

/**
 * Idempotent production startup bootstrap.
 * Safe to run against already-populated production databases on every deploy:
 * - Ensures Master Admin (`admin@cartpilot.com`) & Dark Store Hub (`oms@cartpilot.com`) exist and are unblocked
 * - Backfills `tokenNumber` (`TKN-XXX`) on legacy orders created before queue tokens existed
 */
export async function ensureOperationalBootstrap(): Promise<void> {
  if (mongoose.connection.readyState !== 1) {
    return;
  }

  if (!env.isProduction) {
    // 1. Ensure Master Admin (non-production only)
    const masterAdmin = await UserModel.findOne({ email: 'admin@cartpilot.com' });
    if (!masterAdmin) {
      const salt = await bcrypt.genSalt(10);
      const passwordHash = await bcrypt.hash('Admin1234!', salt);
      await UserModel.create({
        name: 'Master System Administrator',
        email: 'admin@cartpilot.com',
        passwordHash,
        role: 'ADMIN',
        isActive: true,
        tokenVersion: 0,
        failedLoginAttempts: 0,
        isSuspended: false,
        isEmailVerified: true,
        isPhoneVerified: true,
        isMasterAdmin: true,
        isMfaEnforced: true,
      });
      logger.info('🛡️ Master Administrator account provisioned (admin@cartpilot.com)');
    } else {
      masterAdmin.role = 'ADMIN';
      masterAdmin.isActive = true;
      masterAdmin.isSuspended = false;
      masterAdmin.failedLoginAttempts = 0;
      masterAdmin.lockoutUntil = null;
      masterAdmin.isMasterAdmin = true;
      masterAdmin.isMfaEnforced = true;
      if (!masterAdmin.passwordHash) {
        const salt = await bcrypt.genSalt(10);
        masterAdmin.passwordHash = await bcrypt.hash('Admin1234!', salt);
      }
      await masterAdmin.save();
    }

    // 2. Ensure Dark Store Order Hub Operator (non-production only)
    const omsOperator = await UserModel.findOne({ email: 'oms@cartpilot.com' });
    if (!omsOperator) {
      const salt = await bcrypt.genSalt(10);
      const passwordHash = await bcrypt.hash('Oms1234!', salt);
      await UserModel.create({
        name: 'Arjun Verma (Dark Store Hub)',
        email: 'oms@cartpilot.com',
        passwordHash,
        role: 'OMS_OPERATOR',
        isActive: true,
        tokenVersion: 0,
        failedLoginAttempts: 0,
        isSuspended: false,
        isEmailVerified: true,
        isPhoneVerified: true,
      });
      logger.info('📦 Dark Store Order Hub Operator provisioned (oms@cartpilot.com)');
    } else {
      omsOperator.role = 'OMS_OPERATOR';
      omsOperator.isActive = true;
      omsOperator.isSuspended = false;
      omsOperator.failedLoginAttempts = 0;
      omsOperator.lockoutUntil = null;
      omsOperator.isEmailVerified = true;
      if (!omsOperator.passwordHash) {
        const salt = await bcrypt.genSalt(10);
        omsOperator.passwordHash = await bcrypt.hash('Oms1234!', salt);
      }
      await omsOperator.save();
    }
  } else {
    const adminCount = await UserModel.countDocuments({
      role: 'ADMIN',
      isActive: true,
      isSuspended: false,
    });
    if (adminCount === 0) {
      logger.warn(
        'No active ADMIN account found in production. Run `npm run provision:admin --workspace=apps/api` to provision one.'
      );
    }
  }

  // 3. Ensure core Dark Stores & Service Areas exist in production without overwriting Admin changes
  for (const store of CORE_DARK_STORES) {
    await StoreModel.updateOne(
      { storeId: store.storeId },
      { $setOnInsert: store },
      { upsert: true }
    );
  }

  const areaCount = await ServiceAreaModel.countDocuments();
  if (areaCount === 0) {
    for (const area of CORE_SERVICE_AREAS) {
      await ServiceAreaModel.updateOne(
        { pincode: area.pincode },
        { $setOnInsert: area },
        { upsert: true }
      );
    }
    logger.info(
      { seededAreas: CORE_SERVICE_AREAS.length },
      '📍 Provisioned baseline Dark Store service areas'
    );
  }

  // 3b. Ensure AreaWaitlist uses partial unique indexes so phone-only rows don't collide
  try {
    const indexes = await AreaWaitlistModel.collection.indexes();
    const legacyIdx = indexes.find(
      (idx) => idx.name === 'email_1_pincode_1' && !idx.partialFilterExpression
    );
    if (legacyIdx) {
      await AreaWaitlistModel.collection.dropIndex('email_1_pincode_1');
    }
    await AreaWaitlistModel.syncIndexes();
  } catch (err) {
    logger.warn({ err }, 'Skipping AreaWaitlist index sync warning');
  }

  // 3c. Ensure Cart uses partial unique indexes scoped to $type: 'objectId' / 'string' so guest carts never collide
  try {
    const cartIndexes = await CartModel.collection.indexes();
    const legacyCartIdx = cartIndexes.find(
      (idx) => idx.name === 'userId_1_status_1' && !idx.partialFilterExpression?.userId
    );
    if (legacyCartIdx) {
      await CartModel.collection.dropIndex('userId_1_status_1');
    }
    await CartModel.syncIndexes();
  } catch (err) {
    logger.warn({ err }, 'Skipping Cart index sync warning');
  }

  // 4. Backfill missing TKN-XXX queue token numbers on legacy orders
  const missingTokens = await OrderModel.find({
    $or: [{ tokenNumber: { $exists: false } }, { tokenNumber: null }, { tokenNumber: '' }],
  })
    .sort({ createdAt: 1 })
    .select('_id tokenNumber')
    .lean();

  if (missingTokens.length > 0) {
    const existingTokens = await OrderModel.find({ tokenNumber: /^TKN-\d+$/ })
      .select('tokenNumber')
      .lean();
    let maxSeq = 100;
    for (const row of existingTokens) {
      const n = parseInt(String(row.tokenNumber || '').replace('TKN-', ''), 10);
      if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
    }

    const ops = missingTokens.map((ord, idx) => ({
      updateOne: {
        filter: { _id: ord._id },
        update: { $set: { tokenNumber: `TKN-${maxSeq + 1 + idx}` } },
      },
    }));
    await OrderModel.bulkWrite(ops);
    logger.info(
      { backfilledCount: ops.length },
      '🏷️ Backfilled TKN-XXX queue tokens on existing orders'
    );
  }

  // 5. Ensure missing canonical catalog SKUs exist for seeded merchants without overwriting edits
  const [freshGreensMerchant, desiKiranaMerchant] = await Promise.all([
    MerchantModel.findOne({ slug: 'fresh-greens-organics' }).select('_id').lean(),
    MerchantModel.findOne({ slug: 'desi-kirana-spices' }).select('_id').lean(),
  ]);

  const missingProductOps: mongoose.AnyBulkWriteOperation[] = [];
  if (freshGreensMerchant?._id) {
    for (const productData of SEED_PRODUCTS_FRESH_GREENS) {
      const keys = inferIngredientKeys(productData.name, productData.aliases);
      const loc = buildFallbackTranslationsForProduct(productData);
      missingProductOps.push({
        updateOne: {
          filter: { slug: productData.slug },
          update: {
            $setOnInsert: {
              ...productData,
              merchantId: freshGreensMerchant._id,
              ingredientKeys: keys,
              translations: loc.translations,
              searchAliases: loc.searchAliases,
              isVegetarian: true,
              isActive: true,
              approvalStatus: 'APPROVED',
            },
          },
          upsert: true,
        },
      });
    }
  }
  if (desiKiranaMerchant?._id) {
    for (const productData of SEED_PRODUCTS_DESI_KIRANA) {
      const keys = inferIngredientKeys(productData.name, productData.aliases);
      const loc = buildFallbackTranslationsForProduct(productData);
      missingProductOps.push({
        updateOne: {
          filter: { slug: productData.slug },
          update: {
            $setOnInsert: {
              ...productData,
              merchantId: desiKiranaMerchant._id,
              ingredientKeys: keys,
              translations: loc.translations,
              searchAliases: loc.searchAliases,
              isVegetarian: true,
              isActive: true,
              approvalStatus: 'APPROVED',
            },
          },
          upsert: true,
        },
      });
    }
  }

  let newlyInsertedProductIds: mongoose.Types.ObjectId[] = [];
  if (missingProductOps.length > 0) {
    const bulkRes = await ProductModel.bulkWrite(missingProductOps, { ordered: false });
    newlyInsertedProductIds = Object.values(bulkRes.upsertedIds || {}) as mongoose.Types.ObjectId[];
    if (newlyInsertedProductIds.length > 0) {
      logger.info(
        { insertedCount: newlyInsertedProductIds.length },
        '🛒 Backfilled missing canonical catalog SKUs'
      );
    }
  }

  // Non-destructively populate empty ingredientKeys on active products so AI matching works cleanly
  const unkeyedProducts = await ProductModel.find({
    isActive: true,
    $or: [{ ingredientKeys: { $exists: false } }, { ingredientKeys: { $size: 0 } }],
  })
    .select('_id name aliases')
    .lean();
  if (unkeyedProducts.length > 0) {
    await ProductModel.bulkWrite(
      unkeyedProducts.map((p) => ({
        updateOne: {
          filter: { _id: p._id },
          update: { $set: { ingredientKeys: inferIngredientKeys(p.name, p.aliases || []) } },
        },
      })),
      { ordered: false }
    );
  }

  // 5b. Initialize baseline FEFO inventory on newly added / uninitialized active Dark Stores
  //     (strictly skips hubs that already hold batches or positive onHand/inTransit stock).
  const activeStores = await StoreModel.find({ status: 'active' }).select('storeId').lean();
  let totalBootstrappedStoreSkus = 0;
  for (const s of activeStores) {
    totalBootstrappedStoreSkus += await InventoryService.seedUninitializedStoreInventory(s.storeId);
  }
  if (totalBootstrappedStoreSkus > 0) {
    logger.info(
      { totalBootstrappedStoreSkus },
      '🏪 Provisioned baseline Dark Store inventory for uninitialized active hubs'
    );
  }

  // Provision brand-new $setOnInsert SKUs into already-initialized active hubs too
  if (newlyInsertedProductIds.length > 0 && activeStores.length > 0) {
    const newProds = await ProductModel.find({ _id: { $in: newlyInsertedProductIds } })
      .select(
        '_id slug merchantId category availableStock supplyPricePaise pricePaise shelfLifeDays'
      )
      .lean();
    for (const s of activeStores) {
      const existingNewInv = await InventoryItemModel.find({
        storeId: s.storeId,
        productId: { $in: newlyInsertedProductIds },
      })
        .select('productId')
        .lean();
      const existingNewSet = new Set(existingNewInv.map((r) => r.productId.toString()));
      const newInvOps: mongoose.AnyBulkWriteOperation[] = [];
      const newBatches: any[] = [];
      const newLedgers: any[] = [];
      const storeTag = s.storeId.replace(/^store_/, '').toUpperCase();

      for (const prod of newProds) {
        const pIdStr = prod._id.toString();
        if (existingNewSet.has(pIdStr)) continue;
        const qty = Math.min(60, Math.max(25, Number(prod.availableStock) || 40));
        const unitSupplyPricePaise =
          prod.supplyPricePaise ?? Math.max(100, Math.round((prod.pricePaise || 0) * 0.78));
        const expiryDays = prod.shelfLifeDays || (prod.category === 'FRUITS_VEGETABLES' ? 5 : 14);
        const binLoc = `${String(prod.category || 'A1').slice(0, 2)}-01`;
        const batchNumber = `SEED-${storeTag}-${pIdStr.slice(-6).toUpperCase()}`;
        const batchId = new mongoose.Types.ObjectId();

        newInvOps.push({
          updateOne: {
            filter: { storeId: s.storeId, productId: prod._id },
            update: {
              $setOnInsert: {
                storeId: s.storeId,
                productId: prod._id,
                supplierId: prod.merchantId,
                onHand: qty,
                reserved: 0,
                damaged: 0,
                expired: 0,
                inTransit: 0,
                returned: 0,
                defaultBinLocation: binLoc,
              },
            },
            upsert: true,
          },
        });
        newBatches.push({
          _id: batchId,
          storeId: s.storeId,
          productId: prod._id,
          supplierId: prod.merchantId,
          batchNumber,
          binLocation: binLoc,
          expiryDate: new Date(Date.now() + expiryDays * 24 * 60 * 60 * 1000),
          unitSupplyPricePaise,
          initialQty: qty,
          qtyRemaining: qty,
          damagedQty: 0,
          status: 'ACTIVE',
        });
        newLedgers.push({
          storeId: s.storeId,
          productId: prod._id,
          supplierId: prod.merchantId,
          batchId,
          batchNumber,
          type: 'RECEIVED',
          quantityDelta: qty,
          reservedDelta: 0,
          onHandBefore: 0,
          onHandAfter: qty,
          reservedBefore: 0,
          reservedAfter: 0,
          unitSupplyPricePaise,
          actorId: 'SYSTEM',
          actorRole: 'SYSTEM',
          reason: `New canonical SKU baseline (${s.storeId})`,
          referenceType: 'BASELINE',
          referenceId: batchNumber,
        });
      }
      if (newInvOps.length > 0) await InventoryItemModel.bulkWrite(newInvOps, { ordered: false });
      if (newBatches.length > 0) {
        await InventoryBatchModel.insertMany(newBatches, { ordered: false }).catch(() => undefined);
      }
      if (newLedgers.length > 0) {
        await InventoryLedgerModel.insertMany(newLedgers, { ordered: false }).catch(
          () => undefined
        );
      }
    }
    await Promise.all(
      newlyInsertedProductIds.map((pid) => InventoryService.syncProductAggregateStock(pid))
    );
  }

  // 5c. Idempotently repair stale/broken Unsplash product URLs on canonical catalog items
  await syncCatalogProductImages();

  // 5d. Idempotently backfill multilingual categories, translations.{en,hi,gu} & searchAliases[]
  await backfillCatalogTranslations();

  // 6. Idempotently ensure canonical_ingredients and 100+ seeded recipes exist (without overwriting admin edits)
  await ensureAiLibrarySeeded(false);
}

/**
 * Populates canonical_ingredients (linked to real Product ObjectIds) and the 100+ seeded recipes
 * idempotently. Preserves admin-reviewed recipes when overwriteSeeds=false.
 */
export async function ensureAiLibrarySeeded(
  overwriteSeeds = false
): Promise<{ canonicalCount: number; recipeSeedCount: number }> {
  const products = await ProductModel.find({
    isActive: true,
    approvalStatus: { $nin: ['PENDING', 'REJECTED'] },
  })
    .select('_id name slug category aliases ingredientKeys availableStock')
    .sort({ availableStock: -1 })
    .lean();

  const productLinkBulkOps: mongoose.AnyBulkWriteOperation[] = [];
  const productMatchedIds = new Set<string>();

  const ingOps = SEED_CANONICAL_INGREDIENTS.map((item) => {
    const matchedProducts = products.filter((p) => {
      const lowerName = p.name.toLowerCase();
      const lowerSlug = (p.slug || '').toLowerCase();
      const pKeys = Array.isArray(p.ingredientKeys)
        ? p.ingredientKeys.map((k: string) => k.toLowerCase())
        : [];
      const pAliases = Array.isArray(p.aliases)
        ? p.aliases.map((a: string) => a.toLowerCase())
        : [];

      if (pKeys.includes(item.ingredientKey)) return true;
      if (item.aliases.some((al) => pAliases.includes(al) || pKeys.includes(al))) return true;
      return item.matchTerms.some(
        (term) => lowerName.includes(term.toLowerCase()) || lowerSlug.includes(term.toLowerCase())
      );
    });

    const matchedIds = matchedProducts.map((p) => p._id);
    const matchedSlugs = matchedProducts.map((p) => p.slug).filter(Boolean);

    for (const p of matchedProducts) {
      const pid = p._id.toString();
      if (!productMatchedIds.has(pid)) {
        productMatchedIds.add(pid);
        productLinkBulkOps.push({
          updateOne: {
            filter: { _id: p._id },
            update: {
              $set: {
                ingredientId: item.ingredientId,
                dietTags: item.dietTags,
                isVegetarian: !item.dietTags.includes('non_veg'),
              },
              $addToSet: { ingredientKeys: item.ingredientKey },
            },
          },
        });
      }
    }

    return {
      updateOne: {
        filter: { ingredientKey: item.ingredientKey },
        update: {
          $set: {
            ingredientId: item.ingredientId,
            displayName: item.displayName,
            aliases: item.aliases,
            category: item.category,
            baseUnit: item.baseUnit,
            defaultUnit: item.defaultUnit,
            isPantryBasic: item.isPantryBasic,
            dietTags: item.dietTags,
            unitConversions: item.unitConversions,
            perPersonRange: item.perPersonRange,
            productIds: matchedIds,
            productSlugs: matchedSlugs,
            substituteKeys: item.substituteKeys,
          },
        },
        upsert: true,
      },
    };
  });

  if (ingOps.length > 0) {
    await CanonicalIngredientModel.bulkWrite(ingOps, { ordered: false });
  }
  if (productLinkBulkOps.length > 0) {
    await ProductModel.bulkWrite(productLinkBulkOps, { ordered: false });
  }

  const recipeOps = SEED_RECIPES.map((recipe) => {
    const docData = {
      dishKey: recipe.dishKey,
      dishName: recipe.dishName,
      aliases: recipe.aliases,
      cuisine: recipe.cuisine,
      diet: 'VEGETARIAN' as const,
      servingsBase: recipe.servingsBase,
      ingredients: recipe.ingredients,
      sourceModel: 'seed',
      needsReview: recipe.needsReview ?? true,
    };

    return {
      updateOne: {
        filter: { dishKey: recipe.dishKey },
        update: overwriteSeeds
          ? { $set: docData, $setOnInsert: { hits: 10 } }
          : { $setOnInsert: { ...docData, hits: 10 } },
        upsert: true,
      },
    };
  });

  if (recipeOps.length > 0) {
    await RecipePlanModel.bulkWrite(recipeOps, { ordered: false });
  }

  return {
    canonicalCount: SEED_CANONICAL_INGREDIENTS.length,
    recipeSeedCount: SEED_RECIPES.length,
  };
}

/**
 * Safely repairs canonical product imageUrl fields when empty or pointing to legacy Unsplash URLs
 * without overwriting custom merchant-uploaded images.
 */
export async function syncCatalogProductImages(): Promise<number> {
  const ops = CANONICAL_PRODUCT_IMAGES.map((entry) => ({
    updateMany: {
      filter: {
        $or: [{ slug: { $in: entry.slugs } }, { name: { $in: entry.names } }],
        $and: [
          {
            $or: [
              { imageUrl: { $exists: false } },
              { imageUrl: null },
              { imageUrl: '' },
              { imageUrl: /^https:\/\/images\.unsplash\.com\// },
            ],
          },
          { imageUrl: { $ne: entry.imageUrl } },
        ],
      },
      update: { $set: { imageUrl: entry.imageUrl } },
    },
  }));

  if (ops.length === 0) return 0;
  const result = await ProductModel.bulkWrite(ops, { ordered: false });
  const modified = result.modifiedCount || 0;
  if (modified > 0) {
    logger.info({ modified }, '🖼️ Synchronized canonical product image URLs');
  }
  return modified;
}

// If executed directly from CLI: tsx src/database/seed.ts
if (process.argv[1]?.endsWith('seed.ts') || process.argv[1]?.endsWith('seed.js')) {
  runSeed(process.argv.includes('--clean'))
    .then(async () => {
      await disconnectDatabase();
      process.exit(0);
    })
    .catch(async (err) => {
      logger.error({ err }, '❌ Seeding failed with error');
      await disconnectDatabase();
      process.exit(1);
    });
}
