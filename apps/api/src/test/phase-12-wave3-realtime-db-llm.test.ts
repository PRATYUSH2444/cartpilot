import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { createServer, Server } from 'http';
import WebSocket from 'ws';
import mongoose from 'mongoose';
import { setupTestDatabase, teardownTestDatabase } from './setup.js';
import { createApp } from '../app.js';
import { UserModel } from '../modules/users/user.model.js';
import { MerchantUserModel } from '../modules/merchants/merchant-user.model.js';
import { AuthService } from '../modules/auth/auth.service.js';
import { OutboxEventModel } from '../modules/realtime/outbox.model.js';
import { realtimeService } from '../modules/realtime/websocket.service.js';
import { IngredientIntelligenceService } from '../modules/catalog/ingredient-intelligence.service.js';
import { OpenAIProvider } from '../integrations/llm/openai.provider.js';
import * as httpClient from '../common/http/http-client.js';

describe('Wave 3 — Multi-Instance Outbox Relay, Ingredient Matching Batching & OpenAIProvider', () => {
  let httpServer: Server;
  let wsPort = 0;

  beforeAll(async () => {
    await setupTestDatabase();
    const app = createApp();
    httpServer = createServer(app);
    realtimeService.initialize(httpServer);
    await new Promise<void>((resolve) => {
      httpServer.listen(0, '127.0.0.1', () => {
        const addr = httpServer.address();
        wsPort = typeof addr === 'object' && addr ? addr.port : 0;
        resolve();
      });
    });
  }, 60000);

  afterAll(async () => {
    realtimeService.shutdown();
    if (httpServer) {
      await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    }
    await teardownTestDatabase();
  });

  it('W3-1: OpenAIProvider parses plain text & tool calls cleanly and degrades gracefully when unconfigured', async () => {
    const unconfigured = new OpenAIProvider('');
    const fallback = await unconfigured.generateResponse(
      [{ role: 'user', content: 'hi' }],
      [],
      'System prompt'
    );
    expect(fallback.provider).toBe('openai');
    expect(fallback.text).toMatch(/maintenance/i);

    const spy = vi.spyOn(httpClient, 'httpRequest').mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        choices: [
          {
            message: {
              content: '',
              tool_calls: [
                {
                  id: 'call_123',
                  function: {
                    name: 'addCartItem',
                    arguments: JSON.stringify({
                      productId: '507f1f77bcf86cd799439011',
                      quantity: 2,
                    }),
                  },
                },
              ],
            },
          },
        ],
      }),
    } as any);

    const provider = new OpenAIProvider('sk-test-valid-key', 'gpt-4o-mini');
    const result = await provider.generateResponse(
      [
        { role: 'user', content: 'Add 2 paneer' },
        {
          role: 'assistant',
          content: '',
          toolCalls: [{ id: 'call_prev', name: 'searchCatalog', arguments: { q: 'paneer' } }],
        },
        { role: 'tool', toolCallId: 'call_prev', content: '{}', toolResult: { items: [] } },
      ],
      [
        {
          name: 'addCartItem',
          description: 'Add product to cart',
          parameters: { type: 'object', properties: { productId: { type: 'string' } } },
        },
      ],
      'You are CartPilot.'
    );

    expect(spy).toHaveBeenCalledTimes(1);
    expect(result.toolCalls).toHaveLength(1);
    expect(result.toolCalls?.[0]?.name).toBe('addCartItem');
    expect(result.toolCalls?.[0]?.arguments).toEqual({
      productId: '507f1f77bcf86cd799439011',
      quantity: 2,
    });
    spy.mockRestore();
  });

  it('W3-2: IngredientIntelligenceService batch-matches multiple ingredients in single catalog query', async () => {
    const matched = await IngredientIntelligenceService.matchIngredientsToCatalog(
      [
        { name: 'Fresh Tomatoes', quantity: 500, unit: 'G' },
        { name: 'Basmati Rice', quantity: 1, unit: 'KG' },
        { name: 'Fresh Paneer', quantity: 200, unit: 'G' },
      ],
      'Paneer Pulao',
      4
    );

    expect(matched.totalIngredientsCount).toBe(3);
    expect(matched.availableCount).toBeGreaterThanOrEqual(2);
    expect(matched.pricing.totalPaise).toBeGreaterThan(0);
  });

  it('W3-3: relays remote Outbox events (wallet, stock, shipment, customers) without Admin duplicate delivery', async () => {
    const customer = await UserModel.findOne({ role: 'CUSTOMER' });
    const omsOp = await UserModel.findOne({ role: 'OMS_OPERATOR' });
    const merchant = await UserModel.findOne({ role: 'MERCHANT' });
    const mLink = await MerchantUserModel.findOne({ userId: merchant!._id });

    const custToken = AuthService.generateAccessToken(customer!);
    const omsToken = AuthService.generateAccessToken(omsOp!);

    const custEvents: Array<{ event: string; data: any }> = [];
    const omsEvents: Array<{ event: string; data: any }> = [];

    const custWs = new WebSocket(`ws://127.0.0.1:${wsPort}/ws`, ['cartpilot-ws', custToken], {
      headers: { origin: 'http://localhost:5173' },
    });
    const omsWs = new WebSocket(`ws://127.0.0.1:${wsPort}/ws`, ['cartpilot-ws', omsToken], {
      headers: { origin: 'http://localhost:5173' },
    });

    await Promise.all([
      new Promise<void>((res) => custWs.once('open', () => res())),
      new Promise<void>((res) => omsWs.once('open', () => res())),
    ]);

    custWs.on('message', (raw) => custEvents.push(JSON.parse(raw.toString())));
    omsWs.on('message', (raw) => omsEvents.push(JSON.parse(raw.toString())));

    // Allow socket registration
    await new Promise((r) => setTimeout(r, 80));

    // Local emitStockChanged should deliver ONCE to customer and ONCE to OMS (no duplicate from CUSTOMERS room)
    realtimeService.emitStockChanged({
      storeId: 'DS-TEST-01',
      productId: new mongoose.Types.ObjectId().toString(),
      onHand: 10,
      reserved: 2,
      availableStock: 8,
      supplierId: mLink?.merchantId?.toString(),
    });

    await new Promise((r) => setTimeout(r, 80));
    const localOmsStockEvents = omsEvents.filter((e) => e.event === 'stock:changed');
    expect(localOmsStockEvents.length).toBe(1);

    // Insert simulated remote Outbox events from another worker instance
    await OutboxEventModel.create([
      {
        event: 'wallet:updated',
        roomType: 'USER',
        roomKey: customer!._id.toString(),
        originInstanceId: 'remote-instance-xyz',
        payload: { type: 'WALLET_BALANCE_UPDATED', balancePaise: 99900, balanceRupees: 999 },
      },
      {
        event: 'coupon_updated',
        roomType: 'CUSTOMERS',
        originInstanceId: 'remote-instance-xyz',
        payload: { action: 'created', couponId: 'c1' },
      },
      {
        event: 'shipment:sent',
        roomType: 'ADMIN',
        originInstanceId: 'remote-instance-xyz',
        payload: { type: 'SHIPMENT_SENT', shipment: { shipmentNumber: 'SHP-REM-1' } },
      },
    ]);

    const relayed = await realtimeService.relayRemoteOutboxEvents();
    expect(relayed).toBeGreaterThanOrEqual(3);

    await new Promise((r) => setTimeout(r, 80));
    expect(
      custEvents.some((e) => e.event === 'wallet:updated' && e.data.balancePaise === 99900)
    ).toBe(true);
    expect(custEvents.some((e) => e.event === 'coupon_updated')).toBe(true);
    expect(omsEvents.some((e) => e.event === 'shipment:sent')).toBe(true);

    custWs.close();
    omsWs.close();
  });
});
