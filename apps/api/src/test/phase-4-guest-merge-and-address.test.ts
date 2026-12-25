import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { setupTestDatabase, teardownTestDatabase } from './setup.js';
import { ProductModel } from '../modules/catalog/product.model.js';
import { CartModel } from '../modules/cart/cart.model.js';
import { ChatSessionModel } from '../modules/chat/chat-session.model.js';
import { PlanModel } from '../modules/recipe/plan.model.js';

describe('Phase 4 — Pre-Login Guest Plan/Cart Merge & In-Chat Address Stage', () => {
  const app = createApp();
  const guestToken = 'guest_phase4_e2e_token_001';
  const phone = '+919876543299';
  let authToken: string;
  let userId: string;
  let guestSessionId: string;
  let seededProductId: string;

  beforeAll(async () => {
    await setupTestDatabase();
    const prod = await ProductModel.findOne({ isActive: true, availableStock: { $gt: 2 } }).lean();
    expect(prod).not.toBeNull();
    seededProductId = prod!._id.toString();
  }, 120000);

  afterAll(async () => {
    await teardownTestDatabase();
  });

  it('P4-01: keeps /cart and /chat/sessions protected while allowing guest plan + cart via x-guest-token', async () => {
    const unauthCart = await request(app).get('/api/v1/cart');
    expect(unauthCart.status).toBe(401);

    const unauthChat = await request(app).post('/api/v1/chat/sessions').send({ title: 'Test' });
    expect(unauthChat.status).toBe(401);

    const guestSessRes = await request(app)
      .get('/api/v1/chat/guest/session')
      .set('x-guest-token', guestToken);
    expect(guestSessRes.status).toBe(200);
    guestSessionId = guestSessRes.body.data.session._id;
    expect(guestSessionId).toBeDefined();

    const msgRes = await request(app)
      .post('/api/v1/chat/guest/messages')
      .set('x-guest-token', guestToken)
      .send({ content: 'Paneer Butter Masala for 2', sessionId: guestSessionId });
    expect(msgRes.status).toBe(200);
    expect(msgRes.body.data.agentMessage.cardType).toBe('items');

    const cardData = msgRes.body.data.agentMessage.cardData;
    const recalcRes = await request(app)
      .post('/api/v1/chat/guest/recalculate')
      .set('x-guest-token', guestToken)
      .send({
        sessionId: guestSessionId,
        dishKey: cardData.dishKey,
        servings: 4,
      });
    expect(recalcRes.status).toBe(200);
    expect(recalcRes.body.data.cardData.servings).toBe(4);

    const addRes = await request(app)
      .post('/api/v1/chat/guest/add-to-cart')
      .set('x-guest-token', guestToken)
      .send({
        sessionId: guestSessionId,
        planId: recalcRes.body.data.cardData.planId,
        planVersion: recalcRes.body.data.cardData.planVersion,
        items: [{ productId: seededProductId, quantity: 2 }],
      });
    expect(addRes.status).toBe(200);
    expect(addRes.body.data.cart.itemCount).toBe(2);

    const guestCartRes = await request(app)
      .get('/api/v1/cart/guest')
      .set('x-guest-token', guestToken);
    expect(guestCartRes.status).toBe(200);
    expect(guestCartRes.body.data.itemCount).toBe(2);

    // Asking to checkout before login emits login-prompted address card
    const checkoutPrompt = await request(app)
      .post('/api/v1/chat/guest/messages')
      .set('x-guest-token', guestToken)
      .send({ content: 'checkout', sessionId: guestSessionId });
    expect(checkoutPrompt.status).toBe(200);
    expect(checkoutPrompt.body.data.agentMessage.cardType).toBe('address');
    expect(checkoutPrompt.body.data.agentMessage.cardData.requiresLogin).toBe(true);
  });

  it('P4-02: merges guest cart, plans, and chat sessions on phone OTP login idempotently', async () => {
    const sendRes = await request(app)
      .post('/api/v1/auth/phone/send-otp')
      .send({ phone, purpose: 'PHONE_LOGIN' });
    expect(sendRes.status).toBe(200);
    const code = sendRes.body.data.simulatedCode;
    expect(code).toMatch(/^\d{6}$/);

    const loginRes = await request(app)
      .post('/api/v1/auth/phone/login')
      .send({ phone, code, guestToken });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.data.mergedGuest).toBeDefined();
    expect(loginRes.body.data.mergedGuest.mergedItemsCount).toBe(2);
    expect(loginRes.body.data.mergedGuest.migratedSessionsCount).toBeGreaterThanOrEqual(1);

    authToken = loginRes.body.data.accessToken;
    userId = loginRes.body.data.user.id;

    // Guest session & plan now belong to userId
    const migratedSess = await ChatSessionModel.findById(guestSessionId).lean();
    expect(migratedSess?.userId?.toString()).toBe(userId);
    expect(migratedSess?.guestToken).toBeUndefined();

    const migratedPlan = await PlanModel.findOne({ sessionId: guestSessionId }).lean();
    expect(migratedPlan?.userId?.toString()).toBe(userId);

    const guestCartAfter = await CartModel.findOne({ guestToken, status: 'ACTIVE' }).lean();
    expect(guestCartAfter).toBeNull();

    // Calling merge-guest a second time is strictly idempotent (no duplicate items)
    const secondMerge = await request(app)
      .post('/api/v1/auth/merge-guest')
      .set('Authorization', `Bearer ${authToken}`)
      .send({ guestToken });
    expect(secondMerge.status).toBe(200);
    expect(secondMerge.body.data.mergedItemsCount).toBe(0);
    expect(secondMerge.body.data.cart.itemCount).toBe(2);
  });

  it('P4-03: transitions PLANNING/CART -> ADDRESS inside chat, creates serviceable address & rejects out-of-zone PIN', async () => {
    const proceedRes = await request(app)
      .post(`/api/v1/chat/sessions/${guestSessionId}/proceed-address`)
      .set('Authorization', `Bearer ${authToken}`)
      .send({});
    expect(proceedRes.status).toBe(200);
    expect(proceedRes.body.data.message.cardType).toBe('address');
    expect(proceedRes.body.data.cardData.stage).toBe('ADDRESS');
    expect(proceedRes.body.data.cardData.requiresLogin).toBe(false);
    expect(proceedRes.body.data.cardData.deliverySlots.length).toBeGreaterThanOrEqual(2);

    const msgId = proceedRes.body.data.message._id;

    // Unserviceable PIN must be rejected cleanly
    const badPinRes = await request(app)
      .post(`/api/v1/chat/sessions/${guestSessionId}/address`)
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        newAddress: {
          houseFlat: '99',
          apartmentStreet: 'Far Away Road',
          areaLocality: 'Remote Zone',
          city: 'Unknown City',
          state: 'Bihar',
          pincode: '999999',
        },
        deliverySlot: 'Morning 6:00 AM - 10:00 AM',
        messageId: msgId,
      });
    expect(badPinRes.status).toBe(400);

    // Serviceable Patna PIN 800020 succeeds & advances session + plan stage to ADDRESS
    const goodRes = await request(app)
      .post(`/api/v1/chat/sessions/${guestSessionId}/address`)
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        newAddress: {
          houseFlat: '302',
          apartmentStreet: 'Kankarbagh Main Road',
          areaLocality: 'Lohia Nagar',
          city: 'Patna',
          state: 'Bihar',
          pincode: '800020',
          addressType: 'HOME',
        },
        deliverySlot: 'Evening 5:00 PM - 9:00 PM',
        messageId: msgId,
      });
    expect(goodRes.status).toBe(200);
    expect(goodRes.body.data.stage).toBe('ADDRESS');
    expect(goodRes.body.data.cardData.confirmed).toBe(true);
    expect(goodRes.body.data.deliverySlot).toBe('Evening 5:00 PM - 9:00 PM');
    expect(goodRes.body.data.address.pincode).toBe('800020');

    const sessAfter = await ChatSessionModel.findById(guestSessionId).lean();
    expect(sessAfter?.activeState?.stage).toBe('ADDRESS');
    expect(sessAfter?.activeState?.selectedAddressId).toBe(goodRes.body.data.address._id);
    expect(sessAfter?.activeState?.selectedDeliverySlot).toBe('Evening 5:00 PM - 9:00 PM');

    const planAfter = await PlanModel.findOne({ sessionId: guestSessionId })
      .sort({ version: -1 })
      .lean();
    expect(planAfter?.stage).toBe('ADDRESS');
  });

  it('permits x-guest-token header on CORS preflight requests from allowed origins', async () => {
    const preflightRes = await request(app)
      .options('/api/v1/cart/guest')
      .set('Origin', 'http://localhost:5173')
      .set('Access-Control-Request-Method', 'GET')
      .set('Access-Control-Request-Headers', 'x-guest-token,content-type');

    expect(preflightRes.status).toBe(204);
    const allowHeaders = String(
      preflightRes.headers['access-control-allow-headers'] || ''
    ).toLowerCase();
    expect(allowHeaders).toContain('x-guest-token');
  });
});
