import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { setupTestDatabase, teardownTestDatabase } from './setup.js';
import { UserModel } from '../modules/users/user.model.js';
import { ProductModel } from '../modules/catalog/product.model.js';
import { MerchantModel } from '../modules/merchants/merchant.model.js';
import { RecipePlanModel } from '../modules/recipe/recipe-plan.model.js';
import { PlanModel } from '../modules/recipe/plan.model.js';
import { DemandLogModel } from '../modules/recipe/demand-log.model.js';
import { CatalogMatcherService } from '../modules/recipe/catalog-matcher.service.js';
import { ChatService } from '../modules/chat/chat.service.js';
import { GeminiNluService } from '../modules/ai/gemini-nlu.service.js';
import { AiCacheModel } from '../modules/ai/ai-cache.model.js';
import { AiModelHealthModel } from '../modules/ai/ai-usage.model.js';
import { AuthService } from '../modules/auth/auth.service.js';

describe('Phase 3 — LLM-First Planner, Seed Backup, Least-Waste Pack Solver, Pantry Memory & Stale Guard', () => {
  const app = createApp();
  let customerId: string;
  let customerToken: string;

  beforeAll(async () => {
    await setupTestDatabase();
    const cust = await UserModel.findOne({ email: 'customer@example.com' }).lean();
    expect(cust).not.toBeNull();
    customerId = cust!._id.toString();
    customerToken = AuthService.generateTokens(cust!).accessToken;
  }, 60000);

  afterEach(async () => {
    GeminiNluService.setRunnerForTests();
    GeminiNluService.setRuntimeApiKey(null);
    GeminiNluService.resetHealthForTests();
    await AiModelHealthModel.deleteMany({});
  });

  afterAll(async () => {
    await teardownTestDatabase();
  });

  it('P3-01: routes unseen/seeded dish to LLM Mind first when live LLM is configured, then reuses learned MongoDB recipe at 0 tokens', async () => {
    // Seed backup contains dal_makhani (sourceModel: 'seed'), which must NOT block live LLM
    await RecipePlanModel.updateOne({ dishKey: 'dal_makhani' }, { $set: { sourceModel: 'seed' } });
    await AiCacheModel.deleteMany({});

    let llmCalls = 0;
    GeminiNluService.setRuntimeApiKey('AIzaFakePhase3LlmFirstKey12345');
    GeminiNluService.setRunnerForTests({
      async runInteraction() {
        llmCalls++;
        return {
          rawText: JSON.stringify({
            intent: 'plan',
            dishes: ['Dal Makhani'],
            servings: 2,
            items: [
              { canonicalName: 'Whole Urad Dal', quantity: 100, unit: 'g', optional: false },
              { canonicalName: 'Butter', quantity: 30, unit: 'g', optional: false },
              { canonicalName: 'Country Tomatoes', quantity: 150, unit: 'g', optional: false },
              { canonicalName: 'Whole Cumin Seeds', quantity: 3, unit: 'g', optional: true },
            ],
            clarification: null,
          }),
          inputTokens: 90,
          outputTokens: 60,
          cachedTokens: 0,
          totalTokens: 150,
        };
      },
    });

    const sess = await ChatService.createSession(customerId, 'LLM-First Mind');
    const res1 = await ChatService.sendMessage(
      sess._id.toString(),
      customerId,
      'Dal Makhani for 2'
    );
    expect(llmCalls).toBe(1); // LLM thought it out even though dal_makhani exists in 147 seed backups
    expect(res1.agentMessage.source).toBe('gemini');
    expect(res1.agentMessage.cardData?.servings).toBe(2);

    const learned = await RecipePlanModel.findOne({ dishKey: 'dal_makhani' }).lean();
    expect(learned?.sourceModel).toBe('gemini-3.5-flash-lite');

    // Second customer / second request for different servings hits learned MongoDB record with 0 LLM tokens!
    const sess2 = await ChatService.createSession(customerId, 'Repeat Dal Makhani');
    const res2 = await ChatService.sendMessage(
      sess2._id.toString(),
      customerId,
      'Dal Makhani for 6'
    );
    expect(llmCalls).toBe(1); // Zero extra LLM tokens spent!
    expect(res2.agentMessage.source).toBe('library');
    expect(res2.agentMessage.cardData?.servings).toBe(6);
  });

  it('P3-02: falls back to 147 seeded backup recipes only when live LLM is unavailable/failing', async () => {
    await AiCacheModel.deleteMany({});
    GeminiNluService.setRuntimeApiKey('AIzaFakePhase3OutageKey12345');
    GeminiNluService.setRunnerForTests({
      async runInteraction() {
        const err: any = new Error('503 LLM unavailable');
        err.status = 503;
        throw err;
      },
    });

    const sess = await ChatService.createSession(customerId, 'LLM Down Backup Test');
    const res = await ChatService.sendMessage(
      sess._id.toString(),
      customerId,
      'Paneer Bhurji for 4'
    );
    expect(res.agentMessage.source).toBe('library');
    expect(res.agentMessage.cardData?.dishName).toMatch(/Paneer Bhurji/i);
  });

  it('P3-03: chooses least-waste pack combo, emits cheaper single-pack tip, and separates kitchen vs pack units', async () => {
    const merchant = await MerchantModel.findOne({ status: 'APPROVED' }).lean();
    expect(merchant).not.toBeNull();

    // Case A: 200g (₹115) vs 500g (₹190) when 300g needed -> least extra = 2×200g (100g extra) + cheaper tip for 500g!
    const slug200 = `test-tofu-200g-${Date.now()}`;
    const slug500 = `test-tofu-500g-${Date.now()}`;
    const p200 = await ProductModel.create({
      merchantId: merchant!._id,
      name: 'Fresh Soya Tofu 200g',
      slug: slug200,
      description: 'Firm soy tofu',
      category: 'DAIRY_BREAKFAST',
      pricePaise: 11500,
      packageSize: 200,
      packageUnit: 'G',
      availableStock: 20,
      reservedStock: 0,
      aliases: ['soya tofu testpack'],
      ingredientKeys: ['soya_tofu_testpack'],
      ingredientId: 'ing_soya_tofu_testpack',
      isActive: true,
      approvalStatus: 'APPROVED',
    });
    const p500 = await ProductModel.create({
      merchantId: merchant!._id,
      name: 'Fresh Soya Tofu 500g',
      slug: slug500,
      description: 'Family pack soy tofu',
      category: 'DAIRY_BREAKFAST',
      pricePaise: 19000,
      packageSize: 500,
      packageUnit: 'G',
      availableStock: 20,
      reservedStock: 0,
      aliases: ['soya tofu testpack'],
      ingredientKeys: ['soya_tofu_testpack'],
      ingredientId: 'ing_soya_tofu_testpack',
      isActive: true,
      approvalStatus: 'APPROVED',
    });

    const matchA = await CatalogMatcherService.matchRecipeToCatalog(
      'tofu_tip_test',
      'Tofu Tip Test',
      [
        {
          key: 'soya_tofu_testpack',
          name: 'Soya Tofu Testpack',
          qtyPerServing: 75,
          qtyBase4: 300,
          unit: 'g',
          role: 'core',
        },
      ],
      4
    );
    const lineA = matchA.lines[0]!;
    expect(lineA.packCount).toBe(2);
    expect(lineA.product?.packageSize).toBe(200);
    expect(lineA.extraAmount).toBe(100);
    expect(lineA.extraLabel).toContain('Need 300 g');
    expect(lineA.cheaperPackTip).toContain('500 G');

    // Case B: Add 100g variant -> 300g needed now picks exact cover 1×200g + 1×100g (0g extra!)
    const p100 = await ProductModel.create({
      merchantId: merchant!._id,
      name: 'Fresh Soya Tofu 100g',
      slug: `test-tofu-100g-${Date.now()}`,
      description: 'Mini soy tofu',
      category: 'DAIRY_BREAKFAST',
      pricePaise: 6000,
      packageSize: 100,
      packageUnit: 'G',
      availableStock: 20,
      reservedStock: 0,
      aliases: ['soya tofu testpack'],
      ingredientKeys: ['soya_tofu_testpack'],
      ingredientId: 'ing_soya_tofu_testpack',
      isActive: true,
      approvalStatus: 'APPROVED',
    });

    const matchB = await CatalogMatcherService.matchRecipeToCatalog(
      'tofu_exact_cover_test',
      'Tofu Exact Cover Test',
      [
        {
          key: 'soya_tofu_testpack',
          name: 'Soya Tofu Testpack',
          qtyPerServing: 75,
          qtyBase4: 300,
          unit: 'g',
          role: 'core',
        },
      ],
      4
    );
    const lineB = matchB.lines[0]!;
    expect(lineB.extraAmount || 0).toBe(0);
    expect(lineB.selectedPacks?.length).toBe(2);
    expect(lineB.packDisplay).toContain('200 G × 1');
    expect(lineB.packDisplay).toContain('100 G × 1');

    // Case C: Small spice shows kitchenDisplay in tsp while packDisplay stays in g
    const jeeraMatch = await CatalogMatcherService.matchRecipeToCatalog(
      'jeera_unit_test',
      'Jeera Unit Test',
      [
        {
          key: 'jeera',
          name: 'Jeera',
          qtyPerServing: 0.75,
          qtyBase4: 3,
          unit: 'g',
          role: 'pantry',
          scaling: 'gentle',
        },
      ],
      4
    );
    expect(jeeraMatch.lines[0]?.kitchenDisplay).toContain('tsp');
    expect(jeeraMatch.lines[0]?.section).toBe('check_kitchen');
    expect(jeeraMatch.lines[0]?.defaultSelected).toBe(false);

    await ProductModel.deleteMany({ _id: { $in: [p200._id, p500._id, p100._id] } });
  });

  it('P3-04: splits To buy vs Check kitchen, persists pantry memory, logs missing demandLogs, and rejects stale plan versions', async () => {
    await DemandLogModel.deleteMany({ ingredientKey: 'exotic_saffron_strands' });

    // 1. Create chat session & plan Paneer Bhurji (starts v1)
    const sessRes = await request(app)
      .post('/api/v1/chat/sessions')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ title: 'Phase 3 Card Actions' });
    const sessId = sessRes.body.data._id;

    const msgRes = await request(app)
      .post(`/api/v1/chat/sessions/${sessId}/messages`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ content: 'Paneer Bhurji for 4' });
    expect(msgRes.status).toBe(200);

    const msg = msgRes.body.data.agentMessage;
    const planId = msg.cardData.planId;
    expect(planId).toMatch(/^plan_/);
    expect(msg.cardData.planVersion).toBe(1);

    const items = msg.cardData.items as Array<any>;
    const paneerLine = items.find((i) => i.ingredientKey === 'paneer');
    expect(paneerLine.section).toBe('to_buy');
    expect(paneerLine.defaultSelected).toBe(true);

    // 2. Mark paneer as "Already have in kitchen" -> persists onto UserModel & switches section/selection
    const pantryRes = await request(app)
      .post(`/api/v1/chat/sessions/${sessId}/pantry-have`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ ingredientKey: 'paneer', haveIt: true, messageId: msg._id });
    expect(pantryRes.status).toBe(200);
    expect(pantryRes.body.data.pantryStaples).toContain('paneer');
    const updatedPaneer = pantryRes.body.data.updatedCardData.items.find(
      (i: any) => i.ingredientKey === 'paneer'
    );
    expect(updatedPaneer.section).toBe('check_kitchen');
    expect(updatedPaneer.defaultSelected).toBe(false);
    // Clean up pantry preference after assertion
    await UserModel.updateOne({ _id: customerId }, { $pull: { pantryStaples: 'paneer' } });

    // 3. Bump plan to v2 by recalculating servings -> stale v1 add-to-cart is rejected with 409 STALE_PLAN_CARD!
    const recalcRes = await request(app)
      .post(`/api/v1/chat/sessions/${sessId}/recalculate`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        messageId: msg._id,
        dishKey: 'paneer_bhurji',
        servings: 6,
      });
    expect(recalcRes.status).toBe(200);
    expect(recalcRes.body.data.cardData.planVersion).toBe(2);

    const staleAdd = await request(app)
      .post(`/api/v1/chat/sessions/${sessId}/add-to-cart`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        messageId: msg._id,
        planId,
        planVersion: 1,
        items: [{ productId: paneerLine.productId, quantity: 1 }],
      });
    expect(staleAdd.status).toBe(409);
    expect(staleAdd.body.error.code).toBe('STALE_PLAN_CARD');

    // Fresh v2 succeeds and transitions plan stage -> CART
    const freshAdd = await request(app)
      .post(`/api/v1/chat/sessions/${sessId}/add-to-cart`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        messageId: msg._id,
        planId,
        planVersion: 2,
        items: [{ productId: paneerLine.productId, quantity: 1 }],
      });
    expect(freshAdd.status).toBe(200);
    const planV2 = await PlanModel.findOne({ planId, version: 2 }).lean();
    expect(planV2?.stage).toBe('CART');

    // 4. Verify missing ingredient logs to DemandLogModel with local-shop label
    const missingMatch = await CatalogMatcherService.matchRecipeToCatalog(
      'missing_demand_test',
      'Missing Demand Test',
      [
        {
          key: 'exotic_saffron_strands',
          name: 'Exotic Saffron Strands',
          qtyPerServing: 2,
          qtyBase4: 8,
          unit: 'g',
          role: 'core',
        },
      ],
      2
    );
    expect(missingMatch.lines[0]?.status).toBe('NOT_IN_CATALOG');
    expect(missingMatch.lines[0]?.statusLabel).toContain('local shop');
    // Wait briefly for fire-and-forget DemandLog bulkWrite
    await new Promise((r) => setTimeout(r, 150));
    const log = await DemandLogModel.findOne({ ingredientKey: 'exotic_saffron_strands' }).lean();
    expect(log?.requestCount).toBeGreaterThanOrEqual(1);
  });
});
