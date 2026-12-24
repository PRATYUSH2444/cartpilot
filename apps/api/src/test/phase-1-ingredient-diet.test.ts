import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { setupTestDatabase, teardownTestDatabase } from './setup.js';
import { ProductModel } from '../modules/catalog/product.model.js';
import { CanonicalIngredientModel } from '../modules/recipe/canonical-ingredient.model.js';
import { MerchantModel } from '../modules/merchants/merchant.model.js';
import { MerchantService } from '../modules/merchants/merchant.service.js';
import { SupplyService } from '../modules/supply/supply.service.js';
import { UserModel } from '../modules/users/user.model.js';

describe('Phase 1 — Canonical Ingredient IDs, Unit Conversions, Ranges & Diet Preference', () => {
  const app = createApp();

  beforeAll(async () => {
    await setupTestDatabase();
  }, 60000);

  afterAll(async () => {
    await teardownTestDatabase();
  });

  it('P1-01: maps 100% of active approved catalog products to a CanonicalIngredient (ing_*) with conversions & range', async () => {
    const products = await ProductModel.find({ isActive: true, approvalStatus: 'APPROVED' }).lean();
    expect(products.length).toBeGreaterThanOrEqual(70);

    const canonicals = await CanonicalIngredientModel.find().lean();
    const byId = new Map(canonicals.map((c) => [c.ingredientId, c]));

    const unmapped: string[] = [];
    for (const p of products) {
      if (!p.ingredientId || !byId.has(p.ingredientId)) {
        unmapped.push(`${p.slug} (ingredientId=${p.ingredientId || 'missing'})`);
      }
    }
    expect(unmapped).toEqual([]);

    // Spot check specific kitchen conversions & diet tags
    const jeera = byId.get('ing_jeera');
    expect(jeera).toBeDefined();
    expect(jeera?.unitConversions?.tspGrams).toBeCloseTo(3, 1);
    expect(jeera?.unitConversions?.preferredKitchenUnit).toBe('tsp');
    expect(jeera?.perPersonRange?.maxPerServing).toBeLessThanOrEqual(30);
    expect(jeera?.dietTags).toContain('jain');

    const onion = byId.get('ing_onion');
    expect(onion?.dietTags).toContain('veg');
    expect(onion?.dietTags).toContain('vegan');
    expect(onion?.dietTags).not.toContain('jain');
  });

  it('P1-02: allows non-vegetarian products without validation errors and filters diet only when selected', async () => {
    const customer = await UserModel.findOne({ email: 'customer@example.com' }).lean();
    expect(customer?.dietaryPreferences).toEqual([]);

    const merchant = await MerchantModel.findOne({ status: 'APPROVED' }).lean();
    expect(merchant).not.toBeNull();

    const chicken = await ProductModel.create({
      merchantId: merchant!._id,
      name: 'Fresh Curry Cut Chicken',
      slug: `fresh-chicken-curry-cut-${Date.now()}`,
      description: 'Fresh skinless chicken curry cut',
      category: 'INSTANT_FROZEN_FOOD',
      pricePaise: 24000,
      packageSize: 500,
      packageUnit: 'G',
      availableStock: 25,
      reservedStock: 0,
      aliases: ['chicken', 'murgh'],
      ingredientId: 'ing_chicken',
      ingredientKeys: ['chicken'],
      dietTags: ['non_veg'],
      isVegetarian: false,
      isActive: true,
      approvalStatus: 'APPROVED',
    });
    expect(chicken.isVegetarian).toBe(false);

    // Default diet=any / omitted returns non-veg product
    const allRes = await request(app).get('/api/v1/catalog?query=chicken');
    expect(allRes.status).toBe(200);
    expect(allRes.body.data.some((p: any) => p._id === chicken._id.toString())).toBe(true);

    // Explicit diet=veg or diet=jain excludes non-veg product cleanly
    const vegRes = await request(app).get('/api/v1/catalog?query=chicken&diet=veg');
    expect(vegRes.status).toBe(200);
    expect(vegRes.body.data.some((p: any) => p._id === chicken._id.toString())).toBe(false);

    const jainRes = await request(app).get('/api/v1/catalog?query=onion&diet=jain');
    expect(jainRes.status).toBe(200);
    expect(jainRes.body.data.some((p: any) => p.slug === 'red-onions-nashik-1kg')).toBe(false);
  });

  it('P1-03: auto-maps runtime MerchantService.addProduct and SupplyService.proposeProduct SKUs to ingredientId', async () => {
    const merchant = await MerchantModel.findOne({ status: 'APPROVED' }).lean();
    const merchantUser = await UserModel.findOne({ role: 'MERCHANT' }).lean();
    expect(merchant).not.toBeNull();
    expect(merchantUser).not.toBeNull();

    const mProd = await MerchantService.addProduct(
      merchant!._id.toString(),
      merchantUser!._id.toString(),
      {
        name: 'Organic Malabar Jeera Seeds',
        description: 'Whole aromatic cumin seeds',
        category: 'SPICES',
        pricePaise: 9500,
        packageSize: 100,
        packageUnit: 'G',
        aliases: ['cumin', 'jeera'],
      }
    );
    expect(mProd.ingredientId).toBe('ing_jeera');
    expect(mProd.ingredientKeys).toContain('jeera');

    const sProd = await SupplyService.proposeProduct(
      merchant!._id.toString(),
      merchantUser!._id.toString(),
      {
        name: 'Fresh Farm Paneer Block',
        description: 'Soft cow milk paneer block',
        category: 'DAIRY_BREAKFAST',
        supplyPricePaise: 8500,
        packageSize: 200,
        packageUnit: 'G',
      }
    );
    expect(sProd.ingredientId).toBe('ing_paneer');
    expect(sProd.ingredientKeys).toContain('paneer');
  });
});
