import http from 'http';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import WebSocket from 'ws';
import mongoose from 'mongoose';
import { createApp } from '../app.js';
import { setupTestDatabase, teardownTestDatabase } from './setup.js';
import { UserModel } from '../modules/users/user.model.js';
import { OrderModel } from '../modules/orders/order.model.js';
import { ProductModel } from '../modules/catalog/product.model.js';
import { AuthService } from '../modules/auth/auth.service.js';
import { realtimeService } from '../modules/realtime/websocket.service.js';
import { OutboxEventModel } from '../modules/realtime/outbox.model.js';
import { resetRateLimits } from '../common/middleware/rate-limiter.js';

function openWs(url: string): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    ws.once('open', () => resolve(ws));
    ws.once('error', reject);
  });
}

function nextMatchingMessage(
  ws: WebSocket,
  predicate: (msg: any) => boolean,
  timeoutMs = 2500
): Promise<any> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      ws.off('message', handler);
      reject(new Error('Timed out waiting for WebSocket message'));
    }, timeoutMs);
    const handler = (raw: WebSocket.RawData) => {
      try {
        const parsed = JSON.parse(raw.toString('utf8'));
        if (predicate(parsed)) {
          clearTimeout(timer);
          ws.off('message', handler);
          resolve(parsed);
        }
      } catch {
        // Ignore non-JSON frames while awaiting matching event
      }
    };
    ws.on('message', handler);
  });
}

describe('Phase 5 — Unified WebSocket Rooms, Outbox Persistence & Replay', () => {
  const app = createApp();
  let server: http.Server;
  let port: number;
  let customerToken: string;
  let customerId: string;
  let otherCustomerToken: string;
  let omsToken: string;
  let sampleOrderId: string;

  beforeAll(async () => {
    await setupTestDatabase();
    resetRateLimits();

    server = http.createServer(app);
    realtimeService.initialize(server);
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        port = typeof addr === 'object' && addr ? addr.port : 0;
        resolve();
      });
    });

    const cust = await UserModel.findOne({ email: 'customer@example.com' });
    expect(cust).not.toBeNull();
    customerId = cust!._id.toString();
    customerToken = AuthService.generateTokens(cust!).accessToken;

    const otherCust = await UserModel.create({
      name: 'Other Customer WS',
      phone: '+919988776655',
      email: 'other.ws@example.com',
      passwordHash: 'hash',
      role: 'CUSTOMER',
      isActive: true,
    });
    otherCustomerToken = AuthService.generateTokens(otherCust).accessToken;

    const omsUser = await UserModel.findOne({ email: 'oms@cartpilot.com' });
    expect(omsUser).not.toBeNull();
    omsToken = AuthService.generateTokens(omsUser!).accessToken;

    const prod = await ProductModel.findOne({});
    expect(prod).not.toBeNull();

    const orderDoc = await OrderModel.create({
      userId: cust!._id,
      merchantId: prod!.merchantId,
      orderNumber: 'CP-P5-ROOM-01',
      status: 'CONFIRMED',
      fulfilmentStatus: 'ROUTED',
      handoverOtp: '7412',
      items: [
        {
          productId: prod!._id,
          name: prod!.name,
          category: prod!.category,
          unitPricePaise: prod!.pricePaise,
          packageSize: prod!.packageSize,
          packageUnit: prod!.packageUnit,
          quantity: 1,
          subtotalPaise: prod!.pricePaise,
        },
      ],
      pricingSnapshot: {
        subtotalPaise: prod!.pricePaise,
        platformFeePaise: 500,
        deliveryFeePaise: 0,
        taxPaise: 0,
        discountPaise: 0,
        totalPaise: prod!.pricePaise + 500,
      },
      paymentMethod: 'COD',
      deliverySlot: 'MORNING',
      shippingAddressSnapshot: {
        street: '101 Test Lane',
        city: 'Patna',
        state: 'Bihar',
        postalCode: '800001',
      },
    });
    sampleOrderId = orderDoc._id.toString();
  }, 60000);

  afterAll(async () => {
    realtimeService.shutdown();
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await teardownTestDatabase();
  });

  it('authorizes order:subscribe for owning customer & OMS, rejects unrelated customer, and handles PING/PONG', async () => {
    const ownerWs = await openWs(`ws://127.0.0.1:${port}/ws?token=${customerToken}`);
    const otherWs = await openWs(`ws://127.0.0.1:${port}/ws?token=${otherCustomerToken}`);
    const omsWs = await openWs(`ws://127.0.0.1:${port}/ws?token=${omsToken}`);

    try {
      // PING -> PONG
      const pongP = nextMatchingMessage(ownerWs, (m) => m.type === 'PONG');
      ownerWs.send(JSON.stringify({ type: 'PING' }));
      const pong = await pongP;
      expect(typeof pong.timestamp).toBe('number');

      // Owner allowed
      const subOkP = nextMatchingMessage(
        ownerWs,
        (m) => m.type === 'order:subscribed' && m.orderId === sampleOrderId
      );
      ownerWs.send(JSON.stringify({ type: 'order:subscribe', orderId: sampleOrderId }));
      await subOkP;

      // OMS operator allowed
      const omsOkP = nextMatchingMessage(
        omsWs,
        (m) => m.type === 'order:subscribed' && m.orderId === sampleOrderId
      );
      omsWs.send(JSON.stringify({ type: 'order:subscribe', orderId: sampleOrderId }));
      await omsOkP;

      // Non-owner customer forbidden
      const deniedP = nextMatchingMessage(
        otherWs,
        (m) => m.type === 'error' && m.code === 'FORBIDDEN'
      );
      otherWs.send(JSON.stringify({ type: 'order:subscribe', orderId: sampleOrderId }));
      const denied = await deniedP;
      expect(denied.orderId).toBe(sampleOrderId);

      // Single deduplicated delivery per socket when order updated (and handoverOtp masked for OMS)
      let ownerCount = 0;
      const onOwnerMsg = (raw: WebSocket.RawData) => {
        const p = JSON.parse(raw.toString('utf8'));
        if (p.event === 'order:updated' && p.data?.orderNumber === 'CP-P5-ROOM-01') {
          ownerCount += 1;
        }
      };
      ownerWs.on('message', onOwnerMsg);
      const omsUpdateP = nextMatchingMessage(
        omsWs,
        (m) => m.event === 'order:updated' && m.data?.orderNumber === 'CP-P5-ROOM-01'
      );

      realtimeService.emitOrderUpdated(customerId, {
        _id: new mongoose.Types.ObjectId(sampleOrderId),
        orderNumber: 'CP-P5-ROOM-01',
        status: 'PACKED',
        handoverOtp: '7412',
      });

      const omsUpdate = await omsUpdateP;
      await new Promise((r) => setTimeout(r, 120));
      ownerWs.off('message', onOwnerMsg);

      expect(ownerCount).toBe(1);
      expect(omsUpdate.data.order.handoverOtp).toBeUndefined();
    } finally {
      ownerWs.close();
      otherWs.close();
      omsWs.close();
    }
  });

  it('persists chat:updated, substitution, location & preferences Outbox events and replays CUSTOMERS room on reconnect', async () => {
    const sinceTs = Date.now() - 500;

    realtimeService.emitChatUpdated(customerId, { sessionId: 'sess_p5_1' });
    realtimeService.emitSubstitutionEvent(customerId, 'substitution:requested', {
      _id: 'sub_p5_1',
      status: 'PENDING',
    });
    realtimeService.emitLocationServiceabilityChanged(
      { action: 'updated', pincode: '800001' },
      { action: 'updated', pincode: '800001' }
    );
    realtimeService.emitPreferencesUpdated(customerId, {
      preferredLanguage: 'hi',
      effectiveLanguage: 'hi',
    });

    await new Promise((r) => setTimeout(r, 120));

    const persistedEvents = await OutboxEventModel.find({
      createdAt: { $gte: new Date(sinceTs) },
      event: {
        $in: [
          'chat:updated',
          'substitution:requested',
          'location.serviceability.changed',
          'preferences:updated',
        ],
      },
    }).lean();

    expect(persistedEvents.map((e) => e.event)).toEqual(
      expect.arrayContaining([
        'chat:updated',
        'substitution:requested',
        'location.serviceability.changed',
        'preferences:updated',
      ])
    );

    const replayWs = await openWs(
      `ws://127.0.0.1:${port}/ws?token=${customerToken}&lastEventTs=${sinceTs}`
    );
    try {
      const replayedLoc = await nextMatchingMessage(
        replayWs,
        (m) => m.replayed === true && m.event === 'location.serviceability.changed'
      );
      expect(replayedLoc.data.pincode).toBe('800001');
    } finally {
      replayWs.close();
    }
  });
});
