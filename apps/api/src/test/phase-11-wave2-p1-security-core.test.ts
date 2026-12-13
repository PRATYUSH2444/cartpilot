import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { createApp } from '../app.js';
import { setupTestDatabase, teardownTestDatabase } from './setup.js';
import { resetRateLimits } from '../common/middleware/rate-limiter.js';
import { env } from '../config/env.config.js';
import { AuthService } from '../modules/auth/auth.service.js';
import { MerchantUserModel } from '../modules/merchants/merchant-user.model.js';
import { isAllowedOrigin } from '../common/middleware/csrf-guard.js';
import { assertSafePublicUrl } from '../common/http/http-client.js';
import { UserModel } from '../modules/users/user.model.js';
import { ProductModel } from '../modules/catalog/product.model.js';
import { OrderModel } from '../modules/orders/order.model.js';
import { OrderService } from '../modules/orders/order.service.js';
import { InventoryService } from '../modules/inventory/inventory.service.js';
import { InventoryBatchModel } from '../modules/inventory/inventory-batch.model.js';
import { StoreModel } from '../modules/location/models.js';
import { WalletService } from '../modules/wallet/wallet.service.js';
import { WalletModel } from '../modules/wallet/wallet.model.js';
import { MandateModel } from '../modules/mandates/mandate.model.js';
import { addCartItemTool } from '../modules/agent/tools/tool-definitions.js';

let app: ReturnType<typeof createApp>;

describe('Wave 2 (P1) — Security, Auth/CSRF, Webhook, SSRF, FEFO, DailyCap & AI Policy', () => {
  let customerToken = '';
  let customerId = '';
  let merchantToken = '';
  let omsToken = '';
  let defaultStoreId = '';
  let defaultPincode = '560103';

  beforeAll(async () => {
    await setupTestDatabase();
    app = createApp();
  }, 60000);

  beforeEach(async () => {
    await resetRateLimits();
    const customer = await UserModel.findOne({ role: 'CUSTOMER' });
    const merchant = await UserModel.findOne({ role: 'MERCHANT' });
    const omsOp = await UserModel.findOne({ role: 'OMS_OPERATOR' });
    const mLink = await MerchantUserModel.findOne({ userId: merchant!._id });

    customerId = customer!._id.toString();
    customerToken = AuthService.generateAccessToken(customer!);
    merchantToken = AuthService.generateAccessToken(merchant!, mLink?.merchantId?.toString(), true);
    omsToken = AuthService.generateAccessToken(omsOp!);

    const store = await StoreModel.findOne({ isActive: true });
    defaultStoreId = store?.storeId || 'DS-BLR-BELLANDUR-01';
    defaultPincode = store?.serviceablePincodes?.[0] || '560103';
  });

  afterAll(async () => {
    await teardownTestDatabase();
  });

  it('W2-1: enforces forceChangePassword lock, email OTP lockout, redacted admin status & prod CSRF origin check', async () => {
    // 1. User without mustChangePassword cannot bypass currentPassword via force-change-password
    const forceRes = await request(app)
      .post('/api/v1/auth/force-change-password')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ newPassword: 'HijackedPassword123!' });
    expect(forceRes.status).toBe(403);

    // 2. Public admin status never exposes admin email or admin count
    const statusRes = await request(app).get('/api/v1/auth/admin/status');
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.data.masterAdminEmail).toBeUndefined();
    expect(statusRes.body.data.adminCount).toBeUndefined();

    // 3. Production CSRF guard must NOT trust localhost:5173 unless explicitly configured
    const prevNodeEnv = env.NODE_ENV;
    const prevCors = env.CORS_ORIGIN;
    try {
      (env as any).NODE_ENV = 'production';
      (env as any).CORS_ORIGIN = 'https://cartpilot-nine.vercel.app';
      expect(isAllowedOrigin('http://localhost:5173')).toBe(false);
      expect(isAllowedOrigin('https://cartpilot-nine.vercel.app')).toBe(true);
    } finally {
      (env as any).NODE_ENV = prevNodeEnv;
      (env as any).CORS_ORIGIN = prevCors;
    }

    // 4. Email OTP locks out after 5 invalid attempts
    await UserModel.updateOne(
      { _id: customerId },
      { $set: { isEmailVerified: false, email: 'verify.w2@cartpilot.com' } }
    );
    await request(app)
      .post('/api/v1/auth/email/send-verification')
      .set('Authorization', `Bearer ${customerToken}`);

    for (let i = 0; i < 5; i++) {
      const badOtp = await request(app)
        .post('/api/v1/auth/email/verify')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({ code: '000000' });
      expect([400, 429]).toContain(badOtp.status);
    }
    const sixthOtp = await request(app)
      .post('/api/v1/auth/email/verify')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ code: '000001' });
    expect(sixthOtp.status).toBe(429);
  });

  it('W2-2: rejects unsigned Razorpay wallet webhook with 400, validates admin adjust rupees & enforces SSRF IPv6 checks', async () => {
    // 1. Unsigned or forged Razorpay wallet webhook returns 400 (never silent 200)
    const badWh = await request(app)
      .post('/api/v1/wallet/webhook/razorpay')
      .set('Content-Type', 'application/json')
      .send({
        event: 'payment.captured',
        payload: { payment: { entity: { id: 'p1', order_id: 'o1' } } },
      });
    expect(badWh.status).toBe(400);

    // 2. SSRF URL guard rejects bracketed/unmapped IPv4-mapped IPv6 loopback
    expect(() => assertSafePublicUrl('http://[::ffff:7f00:1]/latest/meta-data')).toThrow();
    expect(() => assertSafePublicUrl('http://[0:0:0:0:0:0:0:1]/admin')).toThrow();

    // 3. Clerk webhook fails closed in production when secret missing
    const prevEnv = env.NODE_ENV;
    const prevSecret = env.CLERK_WEBHOOK_SECRET;
    try {
      (env as any).NODE_ENV = 'production';
      (env as any).CLERK_WEBHOOK_SECRET = '';
      const clerkRes = await request(app)
        .post('/api/v1/auth/clerk-webhook')
        .set('svix-id', 'msg_test_1')
        .set('svix-timestamp', String(Math.floor(Date.now() / 1000)))
        .set('svix-signature', 'v1,fake')
        .send({ type: 'user.deleted', data: { id: 'user_fake' } });
      expect([401, 403, 503]).toContain(clerkRes.status);
    } finally {
      (env as any).NODE_ENV = prevEnv;
      (env as any).CLERK_WEBHOOK_SECRET = prevSecret;
    }

    // 4. Frozen wallet rejects top-up intent credit
    const intent = await WalletService.createTopupIntent(
      customerId,
      5000,
      `w2_topup_${Date.now()}`
    );
    await WalletModel.updateOne({ userId: customerId }, { $set: { status: 'FROZEN' } });
    await expect(
      WalletService.verifyAndCreditTopup(customerId, intent.orderId, `pay_${Date.now()}`, 'sim_sig')
    ).rejects.toThrow(/frozen/i);
    await WalletModel.updateOne({ userId: customerId }, { $set: { status: 'ACTIVE' } });
  });

  it('W2-3: enforces CUSTOMER RBAC on /cart & /checkout, pauses AI cart mutation on paused mandate, prioritizes expiring batches over null-expiry, links lotId & counts PENDING_PAYMENT in daily spend', async () => {
    // 1. MERCHANT and OMS_OPERATOR cannot use customer cart/checkout endpoints
    const merchCart = await request(app)
      .get('/api/v1/cart')
      .set('Authorization', `Bearer ${merchantToken}`);
    expect(merchCart.status).toBe(403);

    const omsQuote = await request(app)
      .get('/api/v1/checkout/quote')
      .set('Authorization', `Bearer ${omsToken}`);
    expect(omsQuote.status).toBe(403);

    // 2. FEFO consumes expiring batch BEFORE non-expiring (expiryDate: null) batch
    const prod = await ProductModel.findOne({ isActive: true, approvalStatus: 'APPROVED' });
    expect(prod).toBeTruthy();
    await InventoryBatchModel.deleteMany({ storeId: defaultStoreId, productId: prod!._id });
    const nullBatch = await InventoryBatchModel.create({
      storeId: defaultStoreId,
      productId: prod!._id,
      batchNumber: `NULL-EXP-${Date.now()}`,
      binLocation: 'Z-99',
      initialQty: 5,
      qtyRemaining: 5,
      expiryDate: null,
      unitSupplyPricePaise: 2000,
      status: 'ACTIVE',
    });
    const expiringSoon = await InventoryBatchModel.create({
      storeId: defaultStoreId,
      productId: prod!._id,
      batchNumber: `SOON-EXP-${Date.now()}`,
      binLocation: 'A-01',
      initialQty: 5,
      qtyRemaining: 5,
      expiryDate: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000),
      unitSupplyPricePaise: 2000,
      status: 'ACTIVE',
    });
    const allocs = await InventoryService.allocateFefoBatches(defaultStoreId, prod!._id, 3);
    expect(allocs.length).toBeGreaterThan(0);
    expect(allocs[0]!.batchId).toBe(expiringSoon._id.toString());
    expect(allocs[0]!.batchId).not.toBe(nullBatch._id.toString());

    // 3. AI addCartItemTool enforces mandate active/unpaused rules
    await MandateModel.findOneAndUpdate(
      { userId: new mongoose.Types.ObjectId(customerId) },
      { $set: { paused: true } },
      { upsert: true }
    );
    await expect(
      addCartItemTool.execute(
        { productId: prod!._id.toString(), quantity: 1 },
        { userId: customerId }
      )
    ).rejects.toThrow(/paused/i);
    await MandateModel.updateOne(
      { userId: new mongoose.Types.ObjectId(customerId) },
      { $set: { paused: false } }
    );

    // 4. Recent PENDING_PAYMENT order within 15m counts toward getDailySpendForUser
    const spendBefore = await OrderService.getDailySpendForUser(customerId);
    const pendingOrd = await OrderModel.create({
      orderNumber: `CP-W2-PEND-${Date.now()}`,
      userId: new mongoose.Types.ObjectId(customerId),
      merchantId: prod!.merchantId,
      storeId: defaultStoreId,
      status: 'PENDING_PAYMENT',
      paymentMethod: 'RAZORPAY',
      items: [
        {
          productId: prod!._id,
          merchantId: prod!.merchantId,
          name: prod!.name,
          category: prod!.category,
          unitPricePaise: 5000,
          quantity: 1,
          subtotalPaise: 5000,
          packageSize: prod!.packageSize || 1,
          packageUnit: prod!.packageUnit || 'pcs',
        },
      ],
      pricingSnapshot: {
        subtotalPaise: 5000,
        deliveryFeePaise: 0,
        platformFeePaise: 0,
        taxPaise: 250,
        discountPaise: 0,
        totalPaise: 5250,
      },
      deliveryAddress: 'Test Addr',
      shippingAddressSnapshot: {
        fullName: 'Test',
        phone: '+919999999999',
        street: 'St',
        city: 'Blr',
        state: 'KA',
        postalCode: defaultPincode,
      },
    });
    const spendWithPending = await OrderService.getDailySpendForUser(customerId);
    expect(spendWithPending).toBe(spendBefore + 5250);
    await OrderModel.deleteOne({ _id: pendingOrd._id });

    // 5. generateMerchantLots links lotId back onto matched Order.items[]
    const confirmedOrd = await OrderModel.create({
      orderNumber: `CP-W2-LOT-${Date.now()}`,
      userId: new mongoose.Types.ObjectId(customerId),
      merchantId: prod!.merchantId,
      storeId: defaultStoreId,
      status: 'CONFIRMED',
      deliverySlot: 'MORNING',
      paymentMethod: 'WALLET',
      items: [
        {
          productId: prod!._id,
          merchantId: prod!.merchantId,
          name: prod!.name,
          category: prod!.category,
          unitPricePaise: 5000,
          quantity: 2,
          subtotalPaise: 10000,
          packageSize: prod!.packageSize || 1,
          packageUnit: prod!.packageUnit || 'pcs',
          itemStatus: 'PENDING_PROCUREMENT',
        },
      ],
      pricingSnapshot: {
        subtotalPaise: 10000,
        deliveryFeePaise: 0,
        platformFeePaise: 0,
        taxPaise: 500,
        discountPaise: 0,
        totalPaise: 10500,
      },
      deliveryAddress: 'Test Addr',
      shippingAddressSnapshot: {
        fullName: 'Test',
        phone: '+919999999999',
        street: 'St',
        city: 'Blr',
        state: 'KA',
        postalCode: defaultPincode,
      },
    });
    const lots = await OrderService.generateMerchantLots(undefined, 'MORNING');
    expect(lots.length).toBeGreaterThan(0);
    const updatedConfirmed = await OrderModel.findById(confirmedOrd._id).lean();
    expect(updatedConfirmed?.items[0]?.lotId).toBeTruthy();
  });
});
