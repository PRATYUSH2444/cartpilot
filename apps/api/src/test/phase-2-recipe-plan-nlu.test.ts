import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import { setupTestDatabase, teardownTestDatabase } from './setup.js';
import { UserModel } from '../modules/users/user.model.js';
import {
  RecipePlanModel,
  computeIngredientScaledQty,
} from '../modules/recipe/recipe-plan.model.js';
import { PlanModel } from '../modules/recipe/plan.model.js';
import { RecipePlannerService } from '../modules/recipe/recipe-planner.service.js';
import { CatalogMatcherService } from '../modules/recipe/catalog-matcher.service.js';
import { ChatSessionModel } from '../modules/chat/chat-session.model.js';
import { ChatService } from '../modules/chat/chat.service.js';
import { GeminiNluService } from '../modules/ai/gemini-nlu.service.js';
import { AiCacheModel } from '../modules/ai/ai-cache.model.js';
import { AiModelHealthModel } from '../modules/ai/ai-usage.model.js';

describe('Phase 2 — Whole-Phrase Matching, Base-4 Scaling, Versioned Plans & Section 5/6 NLU Guard', () => {
  let customerId: string;

  beforeAll(async () => {
    await setupTestDatabase();
    const cust = await UserModel.findOne({ email: 'customer@example.com' }).lean();
    expect(cust).not.toBeNull();
    customerId = cust!._id.toString();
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

  it('P2-01: enforces whole-phrase dish matching without swallowing modifiers or multi-dish prompts', async () => {
    expect(RecipePlannerService.normalizeDishQuery('Dal Makhani')).toBe('dal_makhani');
    expect(RecipePlannerService.normalizeDishQuery('Dal Makhani without butter')).toBe(
      'dal_makhani_without_butter'
    );
    expect(RecipePlannerService.normalizeDishQuery('Dal Makhani and Jeera Rice')).toBe(
      'dal_makhani_and_jeera_rice'
    );

    // Direct findInLibrary does NOT mistakenly return dal_makhani for modified/compound phrases
    const directModified = await RecipePlannerService.findInLibrary('Dal Makhani without butter');
    expect(directModified).toBeNull();

    // Chat planner resolves constrained dish (excluding butter + allergen notice) & multi-dish combo cleanly
    const sess = await ChatService.createSession(customerId, 'Modifiers & Multi-dish');
    const modRes = await ChatService.sendMessage(
      sess._id.toString(),
      customerId,
      'Dal Makhani without butter for 2'
    );
    expect(modRes.agentMessage.source).toBe('library');
    expect(modRes.agentMessage.cardData?.excludedKeys).toContain('butter');
    expect(modRes.agentMessage.cardData?.allergenNotice).toContain('check product labels');
    const hasButterLine = (modRes.agentMessage.cardData?.lines || []).some((l: any) =>
      String(l.ingredientKey).includes('butter')
    );
    expect(hasButterLine).toBe(false);

    const multiRes = await ChatService.sendMessage(
      sess._id.toString(),
      customerId,
      'Dal Makhani and Jeera Rice for 4'
    );
    expect(multiRes.agentMessage.source).toBe('library');
    expect(multiRes.agentMessage.cardData?.dishName).toMatch(/Dal Makhani/i);
    expect(multiRes.agentMessage.cardData?.dishName).toMatch(/Jeera Rice/i);
  });

  it('P2-02: defaults servings to 2, scales base-4 with linear/gentle/fixed rules, and saves bandChecks (9-20, 21-50)', async () => {
    expect(
      computeIngredientScaledQty(
        { qtyBase4: 400, qtyPerServing: 100, scaling: 'linear', unit: 'g', role: 'core' },
        8
      )
    ).toBe(800);
    expect(
      computeIngredientScaledQty(
        { qtyBase4: 4, qtyPerServing: 1, scaling: 'gentle', unit: 'tsp', role: 'pantry' },
        8
      )
    ).toBeCloseTo(4 * Math.pow(2, 0.8), 2);
    expect(
      computeIngredientScaledQty(
        { qtyBase4: 2, qtyPerServing: 0.5, scaling: 'fixed', unit: 'piece', role: 'pantry' },
        25
      )
    ).toBe(2);

    const sess = await ChatService.createSession(customerId, 'Default 2 Servings & Bands');
    const defaultRes = await ChatService.sendMessage(
      sess._id.toString(),
      customerId,
      "Let's cook Paneer Bhurji"
    );
    expect(defaultRes.agentMessage.cardData?.servings).toBe(2);
    expect(defaultRes.agentMessage.cardData?.planId).toMatch(/^plan_/);
    expect(defaultRes.agentMessage.cardData?.planVersion).toBe(1);

    // Trigger follow-up scaling to 12 (9-20 band) and 25 (21-50 band) -> saves bandChecks once on recipe
    const band9Res = await ChatService.sendMessage(
      sess._id.toString(),
      customerId,
      'for 12 people'
    );
    expect(band9Res.agentMessage.cardData?.servings).toBe(12);

    const band21Res = await ChatService.sendMessage(
      sess._id.toString(),
      customerId,
      'for 25 people'
    );
    expect(band21Res.agentMessage.cardData?.servings).toBe(25);

    const savedRecipe = await RecipePlanModel.findOne({ dishKey: 'paneer_bhurji' }).lean();
    expect(savedRecipe?.bandChecks?.['9-20']).toBeDefined();
    expect(savedRecipe?.bandChecks?.['21-50']).toBeDefined();
  });

  it('P2-03: versions plans in PlanModel and retries invalid LLM shape once before enforcing Section 6 Guard', async () => {
    await RecipePlanModel.deleteMany({ dishKey: 'dhaba_rajma_special' });
    await AiCacheModel.deleteMany({});

    let attempts = 0;
    GeminiNluService.setRuntimeApiKey('AIzaFakePhase2RetryKey12345');
    GeminiNluService.setRunnerForTests({
      async runInteraction({ model }) {
        attempts++;
        if (attempts === 1) {
          // Invalid shape/JSON on attempt 1 -> Section 6 retries once on same model
          return {
            rawText: '{"intent":"plan","dish":"broken"}',
            inputTokens: 50,
            outputTokens: 15,
            cachedTokens: 0,
            totalTokens: 65,
          };
        }
        return {
          rawText: JSON.stringify({
            intent: 'plan',
            dishes: ['Dhaba Rajma Special'],
            servings: 2,
            constraints: {
              diet: 'jain',
              exclude: ['dairy'],
              budgetRupees: 250,
            },
            items: [
              {
                canonicalName: 'Rajma',
                quantity: 250,
                unit: 'g',
                scaling: 'linear',
                role: 'core',
                optional: false,
              },
              {
                canonicalName: 'Ghee',
                quantity: 30,
                unit: 'ml',
                scaling: 'gentle',
                role: 'core',
                optional: false,
              },
              {
                canonicalName: 'Onion',
                quantity: 100,
                unit: 'g',
                scaling: 'linear',
                role: 'core',
                optional: false,
              },
              {
                canonicalName: 'Whole Cumin Seeds',
                quantity: 80,
                unit: 'tsp',
                scaling: 'gentle',
                role: 'pantry',
                optional: false,
              },
            ],
            assumptions: [`Generated by ${model} for 2 servings`],
            clarification: null,
          }),
          inputTokens: 110,
          outputTokens: 80,
          cachedTokens: 0,
          totalTokens: 190,
        };
      },
    });

    const sess = await ChatService.createSession(customerId, 'Section 5/6 NLU Retry & Guard');
    const res = await ChatService.sendMessage(
      sess._id.toString(),
      customerId,
      'Cook Dhaba Rajma Special jain without dairy under ₹250'
    );

    expect(attempts).toBe(2); // Retried once on same primary model cleanly
    expect(res.agentMessage.source).toBe('gemini');
    expect(res.agentMessage.modelUsed).toBe('gemini-3.5-flash-lite');

    // Verify dairy derivative (ghee) and non-jain ingredient (onion) are excluded
    const lineKeys = (res.agentMessage.cardData?.lines || []).map((l: any) => l.ingredientKey);
    expect(lineKeys).not.toContain('ghee');
    expect(lineKeys).not.toContain('onion');

    // Verify outlier warning triggered on 80 tsp cumin (~320g for 2 servings!)
    expect(res.agentMessage.cardData?.outlierWarnings?.length).toBeGreaterThan(0);
    expect(res.agentMessage.cardData?.allergenNotice).toContain('check product labels');
    expect(res.agentMessage.cardData?.budgetComparison?.statedBudgetPaise).toBe(25000);

    // Verify saved to recipes at servingsBase: 4 & status: 'auto'
    const persistedRecipe = await RecipePlanModel.findOne({
      dishKey: 'dhaba_rajma_special',
    }).lean();
    expect(persistedRecipe?.servingsBase).toBe(4);
    expect(persistedRecipe?.status).toBe('auto');

    // Verify PlanModel created & session linked, then follow-up bumps to version 2
    const planV1 = await PlanModel.findOne({
      planId: res.agentMessage.cardData?.planId,
      version: 1,
    }).lean();
    expect(planV1).not.toBeNull();
    expect(planV1?.stage).toBe('PLANNING');

    const followUp = await ChatService.sendMessage(
      sess._id.toString(),
      customerId,
      'make it for 6 people'
    );
    expect(followUp.agentMessage.cardData?.planId).toBe(planV1?.planId);
    expect(followUp.agentMessage.cardData?.planVersion).toBe(2);

    const updatedSession = await ChatSessionModel.findById(sess._id).lean();
    expect(updatedSession?.activePlanId).toBe(planV1?.planId);
    expect(updatedSession?.activePlanVersion).toBe(2);
  });

  it('P2-04: disables recipes after report threshold and excludes disabled recipes from lookup', async () => {
    const key = 'reportable_khichdi_test';
    await RecipePlanModel.deleteMany({ dishKey: key });
    await RecipePlanModel.create({
      dishKey: key,
      dishName: 'Reportable Khichdi Test',
      aliases: ['reportable khichdi test'],
      cuisine: 'Indian',
      diet: 'VEGETARIAN',
      servingsBase: 4,
      status: 'auto',
      ingredients: [
        {
          key: 'basmati_rice',
          name: 'Basmati Rice',
          qtyPerServing: 60,
          qtyBase4: 240,
          unit: 'g',
          role: 'core',
        },
      ],
    });

    for (let i = 0; i < 4; i++) {
      const r = await RecipePlannerService.reportRecipeIssue(key, 'too_much', customerId);
      expect(r?.status).toBe('auto');
    }
    const fifth = await RecipePlannerService.reportRecipeIssue(key, 'too_much', customerId);
    expect(fifth?.reportCount).toBe(5);
    expect(fifth?.status).toBe('disabled');

    const disabledLookup = await RecipePlannerService.findInLibrary('Reportable Khichdi Test');
    expect(disabledLookup).toBeNull();

    // Ensure CatalogMatcherService unit sanity works for small manual custom list
    const listMatch = await CatalogMatcherService.matchProductList([
      { canonicalName: 'Jeera', quantity: 1, unit: 'tsp' },
    ]);
    expect(listMatch.lines[0]?.requiredAmount).toBe(1);
    expect(listMatch.lines[0]?.requiredUnit).toBe('tsp');
  });
});
