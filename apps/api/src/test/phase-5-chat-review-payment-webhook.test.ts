import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { createApp } from '../app.js';
import { setupTestDatabase, teardownTestDatabase } from './setup.js';
import { ProductModel } from '../modules/catalog/product.model.js';
import { InventoryItemModel } from '../modules/inventory/inventory-item.model.js';
import { InventoryBatchModel } from '../modules/inventory/inventory-batch.model.js';
import { ChatSessionModel } from '../modules/chat/chat-session.model.js';
import { ChatMessageModel } from '../modules/chat/chat-message.model.js';
import { OrderModel } from '../modules/orders/order.model.js';
import { ensureOperationalBootstrap, inferIngredientKeys } from '../database/seed.js';
import { InventoryService } from '../modules/inventory/inventory.service.js';
import { CatalogMatcherService } from '../modules/recipe/catalog-matcher.service.js';
import { CatalogService } from '../modules/catalog/catalog.service.js';
import { CartService } from '../modules/cart/cart.service.js';

const app = createApp();

describe('Phase 5: In-Chat Review Live Diffs, Checkout, Razorpay Verify & Webhook Recovery', () => {
  let authToken = '';
  let userId = '';
  let productId = '';
  let initialPricePaise = 0;
  let sessionId = '';
  let addressId = '';

  const phone = '+919876500505';

  beforeAll(async () => {
    await setupTestDatabase();

    // 1. Phone OTP login
    const sendRes = await request(app)
      .post('/api/v1/auth/phone/send-otp')
      .send({ phone, purpose: 'PHONE_LOGIN' });
    expect(sendRes.status).toBe(200);
    const code = sendRes.body.data.simulatedCode;

    const loginRes = await request(app).post('/api/v1/auth/phone/login').send({ phone, code });
    expect(loginRes.status).toBe(200);
    authToken = loginRes.body.data.accessToken;
    userId = loginRes.body.data.user.id;

    // 2. Pick a seeded available product
    const product = await ProductModel.findOne({
      isActive: true,
      availableStock: { $gte: 10 },
    }).lean();
    expect(product).toBeTruthy();
    productId = product!._id.toString();
    initialPricePaise = product!.pricePaise;

    // 3. Create a chat session & serviceable address
    const sessRes = await request(app)
      .post('/api/v1/chat/sessions')
      .set('Authorization', `Bearer ${authToken}`)
      .send({});
    expect(sessRes.status).toBe(201);
    sessionId = sessRes.body.data._id || sessRes.body.data.id || sessRes.body.data.session?._id;
    expect(sessionId).toBeTruthy();

    const addrRes = await request(app)
      .post(`/api/v1/chat/sessions/${sessionId}/address`)
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        newAddress: {
          fullName: 'Phase Five Shopper',
          phone,
          houseFlat: '12B',
          apartmentStreet: 'Kankarbagh Main Road',
          areaLocality: 'Kankarbagh',
          city: 'Patna',
          state: 'Bihar',
          pincode: '800020',
          addressType: 'HOME',
        },
        deliverySlot: 'Morning 6:00 AM - 10:00 AM',
      });
    expect(addrRes.status).toBe(200);
    const sessAfterAddr = await ChatSessionModel.findById(sessionId).lean();
    addressId =
      addrRes.body.data.selectedAddressId ||
      addrRes.body.data.selectedAddress?._id ||
      addrRes.body.data.selectedAddress?.id ||
      addrRes.body.data.address?._id ||
      addrRes.body.data.address?.id ||
      addrRes.body.data.cardData?.selectedAddressId ||
      sessAfterAddr?.activeState?.selectedAddressId ||
      '';
    expect(addressId).toBeTruthy();
  });

  afterAll(async () => {
    await teardownTestDatabase();
  });

  it('P5-01: detects live price diffs & Dark Store stock shortfalls during in-chat review and recovers cleanly', async () => {
    // Add 3 units to cart at initial price
    const addRes = await request(app)
      .post('/api/v1/cart/items')
      .set('Authorization', `Bearer ${authToken}`)
      .send({ productId, quantity: 3 });
    expect(addRes.status).toBe(200);

    // Open initial review to resolve Dark Store ID cleanly
    const review1 = await request(app)
      .post(`/api/v1/chat/sessions/${sessionId}/review`)
      .set('Authorization', `Bearer ${authToken}`)
      .send({ addressId });
    expect(review1.status).toBe(200);
    expect(review1.body.data.stage).toBe('REVIEW');
    expect(review1.body.data.cardData.canPlaceOrder).toBe(true);
    const darkStoreId = review1.body.data.cardData.darkStoreId as string;

    // Simulate live catalog price increase & Dark Store stock drop (onHand = 2 < requested 3)
    const updatedPricePaise = initialPricePaise + 1500;
    await ProductModel.updateOne(
      { _id: new mongoose.Types.ObjectId(productId) },
      { $set: { pricePaise: updatedPricePaise, availableStock: 2 } }
    );
    await InventoryItemModel.updateOne(
      { storeId: darkStoreId, productId: new mongoose.Types.ObjectId(productId) },
      { $set: { onHand: 2, reserved: 0 } },
      { upsert: true }
    );

    const review2 = await request(app)
      .post(`/api/v1/chat/sessions/${sessionId}/review`)
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        addressId,
        expectedItemPrices: { [productId]: initialPricePaise },
      });
    expect(review2.status).toBe(200);
    const card2 = review2.body.data.cardData;
    expect(card2.hasPriceDiff).toBe(true);
    expect(card2.priceChanges).toHaveLength(1);
    expect(card2.priceChanges[0].deltaPaise).toBe(1500);
    expect(card2.hasStockIssue).toBe(true);
    expect(card2.stockIssues[0].status).toBe('LOW_STOCK');
    expect(card2.stockIssues[0].availableStock).toBe(2);
    expect(card2.canPlaceOrder).toBe(false);

    // Adjust cart quantity down to available stock (2) -> unblocks order
    const patchCartRes = await request(app)
      .patch(`/api/v1/cart/items/${productId}`)
      .set('Authorization', `Bearer ${authToken}`)
      .send({ quantity: 2 });
    expect(patchCartRes.status).toBe(200);

    // Restore higher stock & price baseline for subsequent tests
    await InventoryItemModel.updateOne(
      { storeId: darkStoreId, productId: new mongoose.Types.ObjectId(productId) },
      { $set: { onHand: 20, reserved: 0 } }
    );
    await ProductModel.updateOne(
      { _id: new mongoose.Types.ObjectId(productId) },
      { $set: { availableStock: 20 } }
    );

    const review3 = await request(app)
      .post(`/api/v1/chat/sessions/${sessionId}/review`)
      .set('Authorization', `Bearer ${authToken}`)
      .send({ addressId });
    expect(review3.status).toBe(200);
    expect(review3.body.data.cardData.canPlaceOrder).toBe(true);
    expect(review3.body.data.cardData.hasStockIssue).toBe(false);
  });

  it('P5-02: enforces 409 PRICE_CHANGED on stale expectedTotalPaise, creates Razorpay payment card & verifies into TRACKING', async () => {
    const reviewRes = await request(app)
      .post(`/api/v1/chat/sessions/${sessionId}/review`)
      .set('Authorization', `Bearer ${authToken}`)
      .send({ addressId, deliverySlot: 'Morning 6:00 AM - 10:00 AM' });
    expect(reviewRes.status).toBe(200);
    const liveTotalPaise = reviewRes.body.data.cardData.pricing.totalPaise as number;
    const reviewMsgId = reviewRes.body.data.message._id as string;

    // Stale expectedTotalPaise must fail cleanly with 409 PRICE_CHANGED
    const staleCheckout = await request(app)
      .post(`/api/v1/chat/sessions/${sessionId}/checkout`)
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        addressId,
        deliverySlot: 'Morning 6:00 AM - 10:00 AM',
        paymentMethod: 'RAZORPAY',
        expectedTotalPaise: liveTotalPaise - 500,
        confirmMandateOverride: true,
        messageId: reviewMsgId,
      });
    expect(staleCheckout.status).toBe(409);
    expect(staleCheckout.body.error.code).toBe('PRICE_CHANGED');

    // Valid checkout creates server-owned PaymentCard and moves session -> PAYMENT
    const okCheckout = await request(app)
      .post(`/api/v1/chat/sessions/${sessionId}/checkout`)
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        addressId,
        deliverySlot: 'Morning 6:00 AM - 10:00 AM',
        paymentMethod: 'RAZORPAY',
        expectedTotalPaise: liveTotalPaise,
        confirmMandateOverride: true,
        deliveryNote: 'Leave near security desk',
        messageId: reviewMsgId,
      });
    expect(okCheckout.status).toBe(200);
    expect(okCheckout.body.data.stage).toBe('PAYMENT');
    expect(okCheckout.body.data.paymentMessage.cardType).toBe('payment');
    expect(okCheckout.body.data.order.status).toBe('PENDING_PAYMENT');
    const orderId = okCheckout.body.data.order._id as string;
    const razorpayOrderId = okCheckout.body.data.razorpay.orderId as string;

    // Verify Razorpay payment in chat -> CONFIRMED & TRACKING
    const verifyRes = await request(app)
      .post(`/api/v1/chat/sessions/${sessionId}/payment/verify`)
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        orderId,
        razorpayOrderId,
        razorpayPaymentId: `pay_chat_${Date.now()}`,
        razorpaySignature: 'simulated_test_signature',
      });
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.data.stage).toBe('TRACKING');
    expect(verifyRes.body.data.order.status).toBe('CONFIRMED');
    expect(verifyRes.body.data.orderMessage.cardType).toBe('order');
    expect(verifyRes.body.data.orderMessage.cardData.orderId).toBe(orderId);

    const updatedPaymentCard = await ChatMessageModel.findById(
      okCheckout.body.data.paymentMessage._id
    ).lean();
    expect(updatedPaymentCard?.cardData?.status).toBe('PAID');

    const sessAfter = await ChatSessionModel.findById(sessionId).lean();
    expect(sessAfter?.activeState?.stage).toBe('TRACKING');
  });

  it('P5-03: handles over-limit mandate override and recovers dropped-client Razorpay webhook idempotently', async () => {
    // Lower mandate autoApproveUpToPaise so review explicitly triggers mandate approval notice
    const mandateRes = await request(app)
      .put('/api/v1/mandate')
      .set('Authorization', `Bearer ${authToken}`)
      .send({ autoApproveUpToPaise: 100 });
    expect(mandateRes.status).toBe(200);

    // Add fresh items to start a second order in the same session
    const addRes = await request(app)
      .post('/api/v1/cart/items')
      .set('Authorization', `Bearer ${authToken}`)
      .send({ productId, quantity: 2 });
    expect(addRes.status).toBe(200);

    const reviewRes = await request(app)
      .post(`/api/v1/chat/sessions/${sessionId}/review`)
      .set('Authorization', `Bearer ${authToken}`)
      .send({ addressId, deliverySlot: 'Evening 5:00 PM - 9:00 PM' });
    expect(reviewRes.status).toBe(200);
    expect(reviewRes.body.data.cardData.policy.requiresApproval).toBe(true);
    const liveTotalPaise = reviewRes.body.data.cardData.pricing.totalPaise as number;

    // Without confirmMandateOverride -> blocked with 400 APPROVAL_REQUIRED
    const blockedRes = await request(app)
      .post(`/api/v1/chat/sessions/${sessionId}/checkout`)
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        addressId,
        deliverySlot: 'Evening 5:00 PM - 9:00 PM',
        paymentMethod: 'RAZORPAY',
        expectedTotalPaise: liveTotalPaise,
        confirmMandateOverride: false,
      });
    expect(blockedRes.status).toBe(400);
    expect(blockedRes.body.error.code).toBe('APPROVAL_REQUIRED');

    // With confirmMandateOverride: true -> creates Razorpay PENDING_PAYMENT order
    const checkoutRes = await request(app)
      .post(`/api/v1/chat/sessions/${sessionId}/checkout`)
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        addressId,
        deliverySlot: 'Evening 5:00 PM - 9:00 PM',
        paymentMethod: 'RAZORPAY',
        expectedTotalPaise: liveTotalPaise,
        confirmMandateOverride: true,
      });
    expect(checkoutRes.status).toBe(200);
    const orderId = checkoutRes.body.data.order._id as string;
    const razorpayOrderId = checkoutRes.body.data.razorpay.orderId as string;

    // Client disconnects before /payment/verify; Razorpay delivers webhook `payment.captured`
    const webhookRes = await request(app)
      .post('/api/v1/webhooks/razorpay')
      .set('x-razorpay-signature', 'test_webhook_signature')
      .send({
        event: 'payment.captured',
        payload: {
          payment: {
            entity: {
              id: `pay_wh_${Date.now()}`,
              order_id: razorpayOrderId,
              amount: liveTotalPaise,
              currency: 'INR',
              status: 'captured',
            },
          },
        },
      });
    expect(webhookRes.status).toBe(200);

    // Order is now CONFIRMED in DB & session synced to TRACKING
    const orderAfterWh = await OrderModel.findById(orderId).lean();
    expect(orderAfterWh?.status).toBe('CONFIRMED');

    // Client calls status reconciliation endpoint twice -> idempotent recovery, single order card
    const statusRes1 = await request(app)
      .get(`/api/v1/chat/sessions/${sessionId}/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${authToken}`);
    expect(statusRes1.status).toBe(200);
    expect(statusRes1.body.data.recovered).toBe(true);
    expect(statusRes1.body.data.status).toBe('CONFIRMED');
    expect(statusRes1.body.data.orderMessage.cardData.orderId).toBe(orderId);

    const statusRes2 = await request(app)
      .get(`/api/v1/chat/sessions/${sessionId}/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${authToken}`);
    expect(statusRes2.status).toBe(200);

    const orderMessages = await ChatMessageModel.find({
      sessionId: new mongoose.Types.ObjectId(sessionId),
      userId: new mongoose.Types.ObjectId(userId),
      cardType: 'order',
      resourceId: new mongoose.Types.ObjectId(orderId),
    }).lean();
    expect(orderMessages).toHaveLength(1);
  });

  it('P5-04: isolates empty guest sessions on login, matches legacy products missing approvalStatus, and handles guest Hinglish cart add', async () => {
    // 1. Simulate an empty guest session opened passively before login + guest Hinglish add on another token
    const emptyGuestToken = `guest_empty_iso_${Date.now()}`;
    const guestInit = await request(app)
      .get('/api/v1/chat/guest/session')
      .set('x-guest-token', emptyGuestToken);
    expect(guestInit.status).toBe(200);

    // Separate active guest token performs Hinglish cart mutation cleanly
    const activeGuestToken = `guest_active_iso_${Date.now()}`;
    const hinglishRes = await request(app)
      .post('/api/v1/chat/guest/messages')
      .set('x-guest-token', activeGuestToken)
      .send({ content: '2 kilo aloo daal do' });
    expect(hinglishRes.status).toBe(200);

    // Logging in with emptyGuestToken discards empty "Guest Grocery Session" cleanly
    const freshPhone = '+919876500999';
    const sendOtpRes = await request(app)
      .post('/api/v1/auth/phone/send-otp')
      .send({ phone: freshPhone, purpose: 'PHONE_LOGIN' });
    expect(sendOtpRes.status).toBe(200);

    const loginFreshRes = await request(app).post('/api/v1/auth/phone/login').send({
      phone: freshPhone,
      code: sendOtpRes.body.data.simulatedCode,
      guestToken: emptyGuestToken,
    });
    expect(loginFreshRes.status).toBe(200);
    expect(loginFreshRes.body.data.mergedGuest.migratedSessionsCount).toBe(0);
    const freshToken = loginFreshRes.body.data.accessToken as string;

    const listRes = await request(app)
      .get('/api/v1/chat/sessions')
      .set('Authorization', `Bearer ${freshToken}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data).toHaveLength(0);

    // 2. Simulate legacy Atlas catalog documents lacking explicit `approvalStatus`
    await ProductModel.collection.updateMany({}, { $unset: { approvalStatus: '' } });

    const newSessRes = await request(app)
      .post('/api/v1/chat/sessions')
      .set('Authorization', `Bearer ${freshToken}`)
      .send({});
    expect(newSessRes.status).toBe(201);
    const newSessId = newSessRes.body.data._id || newSessRes.body.data.id;

    const paneerRes = await request(app)
      .post(`/api/v1/chat/sessions/${newSessId}/messages`)
      .set('Authorization', `Bearer ${freshToken}`)
      .send({ content: "Let's cook paneer bhurji" });
    expect(paneerRes.status).toBe(200);
    expect(paneerRes.body.data.agentMessage.cardType).toBe('items');
    expect(paneerRes.body.data.agentMessage.cardData.availableCount).toBeGreaterThan(0);

    // Restore approvalStatus cleanly for subsequent tests
    await ProductModel.collection.updateMany(
      { approvalStatus: { $exists: false } },
      { $set: { approvalStatus: 'APPROVED' } }
    );
  });

  it('P5-05: prevents capsicum or chilli powder from matching Green Chillies via generic tokens', async () => {
    const capsicumKeys = inferIngredientKeys('Fresh Green Capsicum (Shimla Mirch)', [
      'shimla mirch',
      'bell pepper',
    ]);
    expect(capsicumKeys).not.toContain('green_chilli');

    const chilliPowderKeys = inferIngredientKeys('Kashmiri Red Chilli Powder', ['lal mirch']);
    expect(chilliPowderKeys).toContain('chilli_powder');
    expect(chilliPowderKeys).not.toContain('green_chilli');

    // When Capsicum is inactive/absent from catalog, Green Capsicum must NOT fall back to Green Chillies
    await ProductModel.updateMany(
      { name: { $regex: /capsicum|shimla/i } },
      { $set: { isActive: false } }
    );
    try {
      const result = await CatalogMatcherService.matchProductList([
        {
          canonicalName: 'Green Capsicum (Shimla Mirch)',
          quantity: 60,
          unit: 'g',
        },
      ]);
      expect(result.lines).toHaveLength(1);
      expect(result.lines[0]?.status).toBe('NOT_IN_CATALOG');
      expect(result.lines[0]?.product?.name || '').not.toMatch(/chilli/i);
    } finally {
      await ProductModel.updateMany(
        { name: { $regex: /capsicum|shimla/i } },
        { $set: { isActive: true } }
      );
    }
  });

  it('P5-06: enforces Dark Store scoped stock across Catalog, Recipe Matcher, and Cart for store_patna_01', async () => {
    const paneerProd = await ProductModel.findOne({
      slug: 'fresh-malai-paneer-200g',
      isActive: true,
    }).lean();
    expect(paneerProd).toBeTruthy();
    const pid = paneerProd!._id;

    // Ensure another hub holds stock while store_patna_01 has 0 sellable units
    await InventoryItemModel.findOneAndUpdate(
      { storeId: 'store_hub_01', productId: pid },
      { $set: { onHand: 12, reserved: 0 } },
      { upsert: true }
    );
    const prevPatnaInv = await InventoryItemModel.findOne({
      storeId: 'store_patna_01',
      productId: pid,
    }).lean();
    await InventoryItemModel.findOneAndUpdate(
      { storeId: 'store_patna_01', productId: pid },
      { $set: { onHand: 0, reserved: 0 } },
      { upsert: true }
    );
    // Zero out family pack at store_patna_01 too so no paneer alternative has Patna stock
    const famPaneer = await ProductModel.findOne({ slug: 'fresh-malai-paneer-500g' }).lean();
    const prevFamPatna = famPaneer
      ? await InventoryItemModel.findOne({
          storeId: 'store_patna_01',
          productId: famPaneer._id,
        }).lean()
      : null;
    if (famPaneer) {
      await InventoryItemModel.findOneAndUpdate(
        { storeId: 'store_patna_01', productId: famPaneer._id },
        { $set: { onHand: 0, reserved: 0 } },
        { upsert: true }
      );
    }

    try {
      // 1. Catalog search scoped to store_patna_01 reports 0 availableStock (never global)
      const patnaCat = await CatalogService.searchCatalog({
        query: 'Fresh Malai Paneer',
        storeId: 'store_patna_01',
        page: 1,
        limit: 10,
      });
      const patna200 = patnaCat.products.find((p) => p._id.toString() === pid.toString());
      expect(patna200?.availableStock).toBe(0);

      // 2. AI CatalogMatcherService scoped to store_patna_01 marks Paneer OUT_OF_STOCK
      const matchRes = await CatalogMatcherService.matchProductList(
        [{ canonicalName: 'Fresh Malai Paneer', quantity: 1, unit: 'piece' }],
        { storeId: 'store_patna_01' }
      );
      expect(matchRes.lines[0]?.status).toBe('OUT_OF_STOCK');

      // 3. CartService rejects adding 0-stock store_patna_01 item upfront (never deferred to Checkout!)
      await expect(
        CartService.addItem(userId, pid.toString(), 1, 'store_patna_01')
      ).rejects.toMatchObject({ code: 'INSUFFICIENT_STOCK' });

      // 4. CORS preflight permits x-store-id and x-guest-token across Cart and Catalog
      const preflightRes = await request(app)
        .options('/api/v1/cart')
        .set('Origin', 'http://localhost:5173')
        .set('Access-Control-Request-Method', 'GET')
        .set(
          'Access-Control-Request-Headers',
          'authorization,content-type,x-store-id,x-guest-token'
        );
      expect(preflightRes.status).toBe(204);
      expect(
        String(preflightRes.headers['access-control-allow-headers'] || '').toLowerCase()
      ).toContain('x-store-id');
    } finally {
      if (prevPatnaInv) {
        await InventoryItemModel.updateOne(
          { _id: prevPatnaInv._id },
          { $set: { onHand: prevPatnaInv.onHand, reserved: prevPatnaInv.reserved } }
        );
      } else {
        await InventoryItemModel.deleteOne({ storeId: 'store_patna_01', productId: pid });
      }
      if (famPaneer) {
        if (prevFamPatna) {
          await InventoryItemModel.updateOne(
            { _id: prevFamPatna._id },
            { $set: { onHand: prevFamPatna.onHand, reserved: prevFamPatna.reserved } }
          );
        } else {
          await InventoryItemModel.deleteOne({
            storeId: 'store_patna_01',
            productId: famPaneer._id,
          });
        }
      }
    }
  });

  it('P5-07: ensureOperationalBootstrap initializes zero-batch/0-stock hub (store_patna_01) & core staples (Capsicum + Salt) without overriding active hubs', async () => {
    const capsicumProd = await ProductModel.findOne({ slug: 'fresh-green-capsicum-500g' }).lean();
    const saltProd = await ProductModel.findOne({ slug: 'tata-salt-iodized-1kg' }).lean();
    expect(capsicumProd).toBeTruthy();
    expect(saltProd).toBeTruthy();

    // Save existing state for restore
    const prevPatnaItems = await InventoryItemModel.find({ storeId: 'store_patna_01' }).lean();
    const prevPatnaBatches = await InventoryBatchModel.find({ storeId: 'store_patna_01' }).lean();
    const paneerProd = await ProductModel.findOne({ slug: 'fresh-malai-paneer-200g' }).lean();
    expect(paneerProd).toBeTruthy();
    const ncrPaneerBefore = await InventoryItemModel.findOne({
      storeId: 'store_ncr_01',
      productId: paneerProd!._id,
    }).lean();

    try {
      // Simulate live Atlas condition: Patna hub had 0-stock shell rows and zero batches,
      // and Capsicum + Salt were missing from an older Atlas products collection.
      await InventoryBatchModel.deleteMany({
        $or: [
          { storeId: 'store_patna_01' },
          { productId: { $in: [capsicumProd!._id, saltProd!._id] } },
        ],
      });
      await InventoryItemModel.deleteMany({
        $or: [
          { storeId: 'store_patna_01' },
          { productId: { $in: [capsicumProd!._id, saltProd!._id] } },
        ],
      });
      await ProductModel.deleteMany({ _id: { $in: [capsicumProd!._id, saltProd!._id] } });
      await InventoryItemModel.create({
        storeId: 'store_patna_01',
        productId: paneerProd!._id,
        supplierId: paneerProd!.merchantId,
        onHand: 0,
        reserved: 0,
      });

      // Simulate Admin customizing store_ncr_01 stock so we verify it is NEVER overwritten
      await InventoryItemModel.updateOne(
        { storeId: 'store_ncr_01', productId: paneerProd!._id },
        { $set: { onHand: 17, reserved: 2 } }
      );

      await ensureOperationalBootstrap();

      // Newly backfilled Capsicum & Salt must exist and be in stock at BOTH store_patna_01 and store_ncr_01
      const restoredCapsicum = await ProductModel.findOne({
        slug: 'fresh-green-capsicum-500g',
      }).lean();
      const restoredSalt = await ProductModel.findOne({ slug: 'tata-salt-iodized-1kg' }).lean();
      expect(restoredCapsicum).toBeTruthy();
      expect(restoredSalt).toBeTruthy();
      const ncrCapsicumInv = await InventoryItemModel.findOne({
        storeId: 'store_ncr_01',
        productId: restoredCapsicum!._id,
      }).lean();
      expect((ncrCapsicumInv?.onHand || 0) - (ncrCapsicumInv?.reserved || 0)).toBeGreaterThan(0);

      // store_patna_01 must now be initialized with active FEFO stock & batches
      const patnaBatchesAfter = await InventoryBatchModel.countDocuments({
        storeId: 'store_patna_01',
        status: 'ACTIVE',
      });
      expect(patnaBatchesAfter).toBeGreaterThan(0);

      // store_ncr_01 custom Admin/OMS stock must remain untouched
      const ncrPaneerAfter = await InventoryItemModel.findOne({
        storeId: 'store_ncr_01',
        productId: paneerProd!._id,
      }).lean();
      expect(ncrPaneerAfter?.onHand).toBe(17);
      expect(ncrPaneerAfter?.reserved).toBe(2);

      // Paneer Bhurji recipe matching against store_patna_01 must now resolve Paneer, Capsicum, and Salt as IN_STOCK
      const matchRes = await CatalogMatcherService.matchRecipeToCatalog(
        'paneer_bhurji',
        'Paneer Bhurji',
        [
          { key: 'paneer', name: 'Fresh Malai Paneer', qtyPerServing: 90, unit: 'g', role: 'core' },
          {
            key: 'capsicum',
            name: 'Green Capsicum (Shimla Mirch)',
            qtyPerServing: 30,
            unit: 'g',
            role: 'core',
          },
          {
            key: 'salt',
            name: 'Iodized Table Salt (Namak)',
            qtyPerServing: 1,
            unit: 'tsp',
            role: 'pantry',
          },
        ],
        2,
        { storeId: 'store_patna_01', includePantryByDefault: false }
      );

      const paneerLine = matchRes.lines.find((l) => l.ingredientKey === 'paneer');
      const capsicumLine = matchRes.lines.find((l) => l.ingredientKey === 'capsicum');
      const saltLine = matchRes.lines.find((l) => l.ingredientKey === 'salt');
      expect(paneerLine?.status).toBe('IN_STOCK');
      expect(capsicumLine?.status).toBe('IN_STOCK');
      expect(saltLine?.status).toBe('IN_STOCK');

      // Calling seedUninitializedStoreInventory again on an already initialized hub returns 0 (idempotent)
      const secondRunCount =
        await InventoryService.seedUninitializedStoreInventory('store_patna_01');
      expect(secondRunCount).toBe(0);
    } finally {
      await InventoryBatchModel.deleteMany({ storeId: 'store_patna_01' });
      await InventoryItemModel.deleteMany({ storeId: 'store_patna_01' });
      if (prevPatnaItems.length > 0) {
        await InventoryItemModel.insertMany(prevPatnaItems);
      }
      if (prevPatnaBatches.length > 0) {
        await InventoryBatchModel.insertMany(prevPatnaBatches);
      }
      if (ncrPaneerBefore) {
        await InventoryItemModel.updateOne(
          { _id: ncrPaneerBefore._id },
          { $set: { onHand: ncrPaneerBefore.onHand, reserved: ncrPaneerBefore.reserved } }
        );
      }
    }
  });
});
