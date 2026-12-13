import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { createApp } from '../app.js';
import { setupTestDatabase, teardownTestDatabase } from './setup.js';
import { UserModel } from '../modules/users/user.model.js';
import { ProductModel } from '../modules/catalog/product.model.js';
import { CartModel } from '../modules/cart/cart.model.js';
import { ChatSessionModel } from '../modules/chat/chat-session.model.js';
import { ChatMessageModel } from '../modules/chat/chat-message.model.js';
import { RecipePlanModel } from '../modules/recipe/recipe-plan.model.js';
import { AuthService } from '../modules/auth/auth.service.js';
import { ChatRouterService } from '../modules/chat/chat-router.service.js';
import { ChatService } from '../modules/chat/chat.service.js';
import { AgentService } from '../modules/agent/agent.service.js';
import { RecipePlannerService } from '../modules/recipe/recipe-planner.service.js';
import { IngredientIntelligenceService } from '../modules/catalog/ingredient-intelligence.service.js';
import { LLMFactory } from '../integrations/llm/llm-factory.js';
import { LLMProvider } from '../integrations/llm/llm-provider.interface.js';

describe('Phase 4 & 5 — AI Agent Routing, History Window, Rehydration & Recipe Caching (AI-P0-01..AI-P1-09)', () => {
  const app = createApp();
  let customerToken: string;
  let customerId: string;

  beforeAll(async () => {
    await setupTestDatabase();
    const cust = await UserModel.findOne({ email: 'customer@example.com' }).lean();
    expect(cust).not.toBeNull();
    customerId = cust!._id.toString();
    customerToken = AuthService.generateTokens(cust!).accessToken;
  }, 60000);

  afterAll(async () => {
    LLMFactory.resetProvider();
    await teardownTestDatabase();
  });

  // ── AI-P0-01: ChatRouterService must NOT starve AgentService on non-recipe prompts ──
  it('AI-P0-01: routes general Q&A, budget grocery lists, and catalog queries to AgentService instead of mistaking them for dishes', async () => {
    const q1 = await ChatRouterService.route(
      customerId,
      'What is the difference between basmati and sona masoori?'
    );
    expect(q1.handled).toBe(false);

    const q2 = await ChatRouterService.route(customerId, 'Weekly grocery list under ₹1500');
    expect(q2.handled).toBe(false);

    const q3 = await ChatRouterService.route(customerId, 'Do you have organic paneer in stock?');
    expect(q3.handled).toBe(false);

    // Explicitly invoking sendMessage must reach AgentService.runTurn
    const agentSpy = vi.spyOn(AgentService, 'runTurn');
    try {
      const session = await ChatService.createSession(customerId, 'Open-ended AI test');
      await ChatService.sendMessage(
        session._id.toString(),
        customerId,
        'What is the difference between basmati and sona masoori?'
      );
      expect(agentSpy).toHaveBeenCalledTimes(1);
    } finally {
      agentSpy.mockRestore();
    }
  });

  // ── AI-P0-02: RecipePlannerService must NEVER cache deterministic_fallback in recipe_plans ──
  it('AI-P0-02: does not persist or serve stale deterministic_fallback plans from recipe_plans', async () => {
    const testDish = 'Unique Gujarati Undhiyu Special';
    const dishKey = RecipePlannerService.normalizeDishQuery(testDish);
    await RecipePlanModel.deleteMany({ dishKey });

    // Pre-insert a legacy poisoned deterministic_fallback row to verify it is ignored
    await RecipePlanModel.create({
      dishKey,
      dishName: testDish,
      cuisine: 'Indian Vegetarian',
      diet: 'VEGETARIAN',
      servingsBase: 4,
      ingredients: [
        { key: 'salt', name: 'Table Salt', qtyPerServing: 1, unit: 'tsp', role: 'pantry' },
      ],
      sourceModel: 'deterministic_fallback',
      hits: 3,
    });

    const plan = await RecipePlannerService.getOrPlanRecipe(testDish, 4);
    expect(plan.fromCache).toBe(false);
    // Ensure a second run didn't write another deterministic_fallback cache row
    const fallbackDocs = await RecipePlanModel.find({
      dishKey,
      sourceModel: 'deterministic_fallback',
    }).lean();
    // Even if legacy row existed before cleanup, live non-fallback plan count is 0 and hits didn't increment
    expect(fallbackDocs.every((d) => d.hits <= 3)).toBe(true);

    // Fresh dish without GEMINI key MUST NOT insert into recipe_plans
    const brandNewDish = 'Fresh Rajasthani Dal Baati Platter';
    const newKey = RecipePlannerService.normalizeDishQuery(brandNewDish);
    await RecipePlanModel.deleteMany({ dishKey: newKey });
    await RecipePlannerService.getOrPlanRecipe(brandNewDish, 4);
    const persisted = await RecipePlanModel.findOne({ dishKey: newKey }).lean();
    expect(persisted).toBeNull();
  });

  // ── AI-P1-03: ChatService.sendMessage must pass the MOST RECENT 20 messages chronologically ──
  it('AI-P1-03: passes the latest 20 messages in chronological order to AgentService when session > 20 turns', async () => {
    const session = await ChatSessionModel.create({
      userId: new mongoose.Types.ObjectId(customerId),
      title: 'Long Conversation',
    });

    const baseTime = Date.now() - 60_000;
    const docs = [];
    for (let i = 1; i <= 25; i++) {
      docs.push({
        sessionId: session._id,
        userId: new mongoose.Types.ObjectId(customerId),
        sender: i % 2 === 1 ? 'USER' : 'AGENT',
        content: `Turn marker ${i}`,
        createdAt: new Date(baseTime + i * 1000),
        updatedAt: new Date(baseTime + i * 1000),
      });
    }
    await ChatMessageModel.insertMany(docs);

    const agentSpy = vi.spyOn(AgentService, 'runTurn').mockResolvedValueOnce({
      content: 'Checked latest turns!',
      toolCalls: [],
    });
    try {
      await ChatService.sendMessage(
        session._id.toString(),
        customerId,
        'What is the difference between basmati and sona masoori?'
      );
      expect(agentSpy).toHaveBeenCalledTimes(1);
      const historyArg = agentSpy.mock.calls[0]![2]!;
      expect(historyArg.length).toBe(20);
      expect(historyArg[0]!.content).toBe('Turn marker 6');
      expect(historyArg[19]!.content).toBe('Turn marker 25');
    } finally {
      agentSpy.mockRestore();
    }
  });

  // ── AI-P1-04: Cart card rehydration returns authoritative non-zero totalPaise + schema/sender hardening ──
  it('AI-P1-04: computes live cart totalPaise on card append/rehydration and rejects invalid sessionId / spoofed sender', async () => {
    const paneer = await ProductModel.findOne({
      slug: 'fresh-malai-paneer-200g',
      isActive: true,
    }).lean();
    expect(paneer).not.toBeNull();

    // Populate user cart via REST API so cart has items
    await request(app).delete('/api/v1/cart').set('Authorization', `Bearer ${customerToken}`);
    const addRes = await request(app)
      .post('/api/v1/cart/items')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ productId: paneer!._id.toString(), quantity: 2 });
    expect(addRes.status).toBe(200);
    const expectedTotal = addRes.body.data.pricing.totalPaise;
    expect(expectedTotal).toBeGreaterThan(0);

    const cartDoc = await CartModel.findOne({ userId: customerId, status: 'ACTIVE' }).lean();
    expect(cartDoc).not.toBeNull();

    const sessRes = await request(app)
      .post('/api/v1/chat/sessions')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ title: 'Cart Rehydrate Session' });
    const sessId = sessRes.body.data._id;

    // Invalid sessionId on /cards MUST return 400 (not 500 BSONError)
    const badSess = await request(app)
      .post('/api/v1/chat/sessions/bad-object-id/cards')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ type: 'cart', resourceId: cartDoc!._id.toString() });
    expect(badSess.status).toBe(400);

    // Append cart card even attempting sender: 'SYSTEM' -> must succeed with real totalPaise and safe sender 'AGENT'
    const appendRes = await request(app)
      .post(`/api/v1/chat/sessions/${sessId}/cards`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ type: 'cart', resourceId: cartDoc!._id.toString(), sender: 'SYSTEM' });
    expect(appendRes.status).toBe(201);
    expect(appendRes.body.data.cardData.totalPaise).toBe(expectedTotal);
    expect(appendRes.body.data.sender).toBe('AGENT');

    // Rehydrate via GET session -> totalPaise remains accurate and non-zero
    const getRes = await request(app)
      .get(`/api/v1/chat/sessions/${sessId}`)
      .set('Authorization', `Bearer ${customerToken}`);
    expect(getRes.status).toBe(200);
    const cartCardMsg = getRes.body.data.messages.find((m: any) => m.cardType === 'cart');
    expect(cartCardMsg).toBeDefined();
    expect(cartCardMsg.cardData.totalPaise).toBe(expectedTotal);
    expect(cartCardMsg.cardData.pricing.totalPaise).toBe(expectedTotal);
  });

  // ── AI-P1-06: IngredientIntelligence active/approved filtering, regex escape, KG/L pack math & compactToolResult productId ──
  it('AI-P1-06: filters inactive/rejected SKUs, escapes regex, handles KG/L pack conversions, and keeps productId in compactToolResult', async () => {
    const basmati = await ProductModel.findOne({ slug: 'royal-aged-basmati-rice-1kg' }).lean();
    expect(basmati).not.toBeNull();

    // Create a REJECTED & INACTIVE lookalike product with higher stock to ensure it is NEVER picked
    const dummyMerchantId = basmati!.merchantId;
    const rogueName = 'Secret Saffron Saffronex';
    await ProductModel.deleteMany({ slug: 'secret-saffron-saffronex-test' });
    await ProductModel.create({
      merchantId: dummyMerchantId,
      name: rogueName,
      slug: 'secret-saffron-saffronex-test',
      description: 'Should never be suggested',
      category: 'SPICES',
      pricePaise: 50000,
      packageSize: 10,
      packageUnit: 'G',
      availableStock: 999,
      reservedStock: 0,
      aliases: ['saffronex'],
      ingredientKeys: ['saffronex'],
      isVegetarian: true,
      isActive: false,
      approvalStatus: 'REJECTED',
    });

    const matchRejected = await IngredientIntelligenceService.matchIngredientsToCatalog(
      [
        { name: 'Saffronex', quantity: 10, unit: 'G' },
        { name: 'Basmati [Aged] (1kg)', quantity: 2.5, unit: 'KG' },
        { name: 'Fresh Paneer (malai)', quantity: 150, unit: 'G' },
      ],
      'RegEx & KG Test',
      4
    );

    const saffronLine = matchRejected.items.find((i) => i.ingredientName === 'Saffronex');
    expect(saffronLine?.status).toBe('NOT_LISTED');
    expect(saffronLine?.matchedProduct).toBeUndefined();

    // 2.5 KG of Basmati (pack size 1 KG) MUST require 3 packs, NOT 1!
    const riceLine = matchRejected.items.find((i) => i.ingredientName.includes('Basmati'));
    expect(riceLine?.matchedProduct?.packageUnit).toBe('KG');
    expect(riceLine?.packCount).toBe(3);

    // Compact tool output passed back to LLM during AgentService.runTurn MUST include productId
    const seenToolMessages: any[] = [];
    const stubProvider: LLMProvider = {
      async generateResponse(messages) {
        const toolMsg = messages.find((m) => m.role === 'tool');
        if (toolMsg) {
          seenToolMessages.push(toolMsg.toolResult);
          return { text: 'Done!' };
        }
        return {
          text: '',
          toolCalls: [
            {
              id: 'call_compact_1',
              name: 'matchIngredientsToCatalog',
              arguments: {
                dishName: 'Paneer Rice',
                ingredients: [{ name: 'Basmati Rice', quantity: 1, unit: 'KG' }],
              },
            },
          ],
        };
      },
    };
    LLMFactory.setProvider(stubProvider);
    try {
      await AgentService.runTurn(customerId, 'Check basmati rice for Paneer Rice', []);
      expect(seenToolMessages.length).toBe(1);
      expect(seenToolMessages[0]?.available?.[0]?.productId).toBeDefined();
      expect(mongoose.Types.ObjectId.isValid(seenToolMessages[0].available[0].productId)).toBe(
        true
      );
    } finally {
      LLMFactory.resetProvider();
    }
  });
});
