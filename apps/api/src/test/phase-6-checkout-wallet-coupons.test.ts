import crypto from 'crypto';
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { createApp } from '../app.js';
import { setupTestDatabase, teardownTestDatabase } from './setup.js';
import { UserModel } from '../modules/users/user.model.js';
import { ProductModel } from '../modules/catalog/product.model.js';
import { OrderModel } from '../modules/orders/order.model.js';
import { CartModel } from '../modules/cart/cart.model.js';
import { CouponModel } from '../modules/coupons/coupon.model.js';
import { MandateModel } from '../modules/mandates/mandate.model.js';
import { ApprovalModel } from '../modules/approvals/approval.model.js';
import { WalletModel } from '../modules/wallet/wallet.model.js';
import { AuthService } from '../modules/auth/auth.service.js';
import { OrderService } from '../modules/orders/order.service.js';
import { WalletService } from '../modules/wallet/wallet.service.js';
import { PaymentService } from '../modules/payments/payment.service.js';
import { env } from '../config/env.config.js';
import { resetRateLimits } from '../common/middleware/rate-limiter.js';

describe('Phase 6 — Checkout, Cart, Coupons, Payments & Wallet Concurrency Hardening', () => {
  const app = createApp();
  let customerToken: string;
  let customerId: string;
  let secondUserToken: string;
  let secondUserId: string;
  let productA: any;
  let productB: any;

  beforeAll(async () => {
    await setupTestDatabase();
    resetRateLimits();

    const cust = await UserModel.findOne({ email: 'customer@example.com' });
    expect(cust).not.toBeNull();
    customerId = cust!._id.toString();
    customerToken = AuthService.generateTokens(cust!).accessToken;

    const u2 = await UserModel.create({
      name: 'Phase6 Second Shopper',
      email: 'phase6.second@cartpilot.in',
      passwordHash: 'hash_not_used',
      role: 'CUSTOMER',
      isActive: true,
      isEmailVerified: true,
      isPhoneVerified: true,
    });
    secondUserId = u2._id.toString();
    secondUserToken = AuthService.generateTokens(u2).accessToken;

    for (const uid of [cust!._id, u2._id]) {
      await MandateModel.findOneAndUpdate(
        { userId: uid },
        {
          $set: {
            autoApproveUpToPaise: 500000,
            perOrderCapPaise: 500000,
            maxOrderAmountPaise: 500000,
            dailyCapPaise: 1000000,
            dailyBudgetPaise: 1000000,
            requireExplicitApproval: false,
            isActive: true,
            revoked: false,
            paused: false,
            allowedMerchantIds: [],
          },
        },
        { upsert: true }
      );
    }

    const prods = await ProductModel.find({ isActive: true, approvalStatus: 'APPROVED' })
      .limit(2)
      .lean();
    expect(prods.length).toBeGreaterThanOrEqual(2);
    productA = prods[0]!;
    productB = prods[1]!;
  }, 60000);

  afterAll(async () => {
    vi.restoreAllMocks();
    await teardownTestDatabase();
  });

  // ── CHK-P1-01: Checkout idempotency & single-use Approval consumption ──
  it('CHK-P1-01: enforces initiateCheckout idempotencyKey and single-use CONSUMED approval tokens', async () => {
    await request(app).delete('/api/v1/cart').set('Authorization', `Bearer ${customerToken}`);
    await request(app)
      .post('/api/v1/cart/items')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ productId: productA._id.toString(), quantity: 1 });

    // 1. Duplicate idempotencyKey must return the SAME order without creating 2 orders
    const key = `idemp_chk_${Date.now()}`;
    const res1 = await request(app)
      .post('/api/v1/checkout/initiate')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        paymentMethod: 'COD',
        idempotencyKey: key,
        shippingAddress: {
          name: 'Idemp Tester',
          phone: '+919900112233',
          street: 'Bellandur Main',
          city: 'Bengaluru',
          state: 'Karnataka',
          postalCode: '560103',
        },
      });
    expect(res1.status).toBe(201);

    const res2 = await request(app)
      .post('/api/v1/checkout/initiate')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        paymentMethod: 'COD',
        idempotencyKey: key,
        shippingAddress: {
          name: 'Idemp Tester',
          phone: '+919900112233',
          street: 'Bellandur Main',
          city: 'Bengaluru',
          state: 'Karnataka',
          postalCode: '560103',
        },
      });
    expect(res2.status).toBe(201);
    expect(res2.body.data.order._id).toBe(res1.body.data.order._id);
    expect(res2.body.data.razorpay.orderId).toBe(res1.body.data.razorpay.orderId);

    // 2. Single-use approval: once used to initiate checkout, approval transitions to CONSUMED and cannot be replayed or rejected
    await MandateModel.updateOne(
      { userId: customerId },
      { $set: { requireExplicitApproval: true } }
    );
    try {
      const evalRes = await request(app)
        .get('/api/v1/policy/evaluate')
        .set('Authorization', `Bearer ${customerToken}`);
      expect(evalRes.status).toBe(200);
      const approvalId = evalRes.body.data.approvalId;
      expect(approvalId).toBeDefined();

      const approveRes = await request(app)
        .post(`/api/v1/approvals/${approvalId}/approve`)
        .set('Authorization', `Bearer ${customerToken}`);
      expect(approveRes.status).toBe(200);

      // Cannot reject an already APPROVED token
      const rejectAfterApprove = await request(app)
        .post(`/api/v1/approvals/${approvalId}/reject`)
        .set('Authorization', `Bearer ${customerToken}`)
        .send({ reason: 'Too late' });
      expect(rejectAfterApprove.status).toBe(400);

      // Consume once on checkout
      const firstApprovedChk = await request(app)
        .post('/api/v1/checkout/initiate')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          paymentMethod: 'COD',
          shippingAddress: {
            name: 'Approval Tester',
            phone: '+919900112233',
            street: 'Bellandur Main',
            city: 'Bengaluru',
            state: 'Karnataka',
            postalCode: '560103',
          },
        });
      expect(firstApprovedChk.status).toBe(201);

      const usedApproval = await ApprovalModel.findById(approvalId).lean();
      expect(usedApproval?.status).toBe('CONSUMED');

      // Re-attempting checkout without a fresh approval MUST fail with 400 APPROVAL_REQUIRED
      const replayChk = await request(app)
        .post('/api/v1/checkout/initiate')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          paymentMethod: 'COD',
          shippingAddress: {
            name: 'Approval Tester',
            phone: '+919900112233',
            street: 'Bellandur Main',
            city: 'Bengaluru',
            state: 'Karnataka',
            postalCode: '560103',
          },
        });
      expect(replayChk.status).toBe(400);
      expect(replayChk.body.error.code).toBe('APPROVAL_REQUIRED');
    } finally {
      await MandateModel.updateOne(
        { userId: customerId },
        { $set: { requireExplicitApproval: false } }
      );
    }
  });

  // ── CHK-P1-02: IST cutoff + IST daily spend including OMS statuses ──
  it('CHK-P1-02: computes getDailySpendForUser using IST bounds and OMS statuses, and derives checkout slot using IST clock', async () => {
    const freshUser = await UserModel.create({
      name: 'IST Spend Tester',
      email: 'ist.spend@cartpilot.in',
      passwordHash: 'hash',
      role: 'CUSTOMER',
      isActive: true,
      isEmailVerified: true,
      isPhoneVerified: true,
    });

    await OrderModel.create({
      orderNumber: `CP-IST-${Date.now()}`,
      tokenNumber: 'TKN-901',
      userId: freshUser._id,
      merchantId: productA.merchantId,
      storeId: 'store_blr_01',
      status: 'PACKED',
      items: [
        {
          productId: productA._id,
          merchantId: productA.merchantId,
          name: productA.name,
          category: productA.category,
          packageSize: productA.packageSize,
          packageUnit: productA.packageUnit,
          unitPricePaise: productA.pricePaise,
          quantity: 1,
          subtotalPaise: productA.pricePaise,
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
      shippingAddressSnapshot: {
        street: 'Bellandur',
        city: 'Bengaluru',
        state: 'Karnataka',
        postalCode: '560103',
      },
      paymentMethod: 'COD',
      placedAt: new Date(),
    });

    const dailySpend = await OrderService.getDailySpendForUser(freshUser._id.toString());
    expect(dailySpend).toBe(10500);

    // At 10:30 UTC (= 16:00 IST, PAST 14:00 IST cutoff), slot MUST be next-day MORNING, not EVENING!
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-10T10:30:00.000Z'));
    try {
      await request(app).delete('/api/v1/cart').set('Authorization', `Bearer ${customerToken}`);
      await request(app)
        .post('/api/v1/cart/items')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({ productId: productA._id.toString(), quantity: 1 });

      const istChk = await request(app)
        .post('/api/v1/checkout/initiate')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          paymentMethod: 'COD',
          shippingAddress: {
            name: 'IST Cutoff User',
            phone: '+919900112233',
            street: 'Bellandur Main',
            city: 'Bengaluru',
            state: 'Karnataka',
            postalCode: '560103',
          },
        });
      expect(istChk.status).toBe(201);
      expect(istChk.body.data.order.deliverySlot).toBe('MORNING');
    } finally {
      vi.useRealTimers();
    }
  });

  // ── CHK-P2-03: allowedMerchantIds, remedy validation & approval ObjectId check ──
  it('CHK-P2-03: enforces allowedMerchantIds in PolicyService, validates apply-remedy caps, and checks approval ObjectIds', async () => {
    const badApprove = await request(app)
      .post('/api/v1/approvals/not-an-object-id/approve')
      .set('Authorization', `Bearer ${customerToken}`);
    expect(badApprove.status).toBe(400);

    const negRemedy = await request(app)
      .post('/api/v1/policy/apply-remedy')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ action: 'RAISE_CAP', requiredCapPaise: -500 });
    expect(negRemedy.status).toBe(400);

    // Allowed merchant restriction
    const blockedMerchantId = new mongoose.Types.ObjectId();
    await MandateModel.updateOne(
      { userId: customerId },
      { $set: { allowedMerchantIds: [blockedMerchantId] } }
    );
    try {
      await request(app).delete('/api/v1/cart').set('Authorization', `Bearer ${customerToken}`);
      await request(app)
        .post('/api/v1/cart/items')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({ productId: productA._id.toString(), quantity: 1 });

      const merchEval = await request(app)
        .get('/api/v1/policy/evaluate')
        .set('Authorization', `Bearer ${customerToken}`);
      expect(merchEval.status).toBe(200);
      expect(merchEval.body.data.outcome).toBe('DENY');
      expect(merchEval.body.data.reasonCode).toBe('MERCHANT_NOT_ALLOWED');
    } finally {
      await MandateModel.updateOne({ userId: customerId }, { $set: { allowedMerchantIds: [] } });
    }
  });

  // ── CART-P1-01: Concurrent cart additions do not lose updates or skip versions ──
  it('CART-P1-01: serializes concurrent cart mutations atomically via optimistic version retry without losing items', async () => {
    await request(app).delete('/api/v1/cart').set('Authorization', `Bearer ${secondUserToken}`);
    const initCart = await request(app)
      .get('/api/v1/cart')
      .set('Authorization', `Bearer ${secondUserToken}`);
    const baseVer = initCart.body.data.version;

    const [r1, r2] = await Promise.all([
      request(app)
        .post('/api/v1/cart/items')
        .set('Authorization', `Bearer ${secondUserToken}`)
        .send({ productId: productA._id.toString(), quantity: 1 }),
      request(app)
        .post('/api/v1/cart/items')
        .set('Authorization', `Bearer ${secondUserToken}`)
        .send({ productId: productB._id.toString(), quantity: 1 }),
    ]);

    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);

    const finalCart = await request(app)
      .get('/api/v1/cart')
      .set('Authorization', `Bearer ${secondUserToken}`);
    expect(finalCart.body.data.items.length).toBe(2);
    expect(finalCart.body.data.version).toBe(baseVer + 2);
  });

  // ── CPN-P1-01: Atomic coupon usageLimit, failure reversal & single-use per user ──
  it('CPN-P1-01: prevents coupon usageLimit race, reverses usage on payment failure, and enforces single-use per user', async () => {
    await CouponModel.deleteMany({ code: { $in: ['RACE1LIMIT', 'SINGLEUSEP6'] } });
    await CouponModel.create({
      code: 'RACE1LIMIT',
      title: 'Limited 1 Use',
      description: 'Max 1 redemption globally',
      discountType: 'FLAT',
      discountValue: 50,
      minOrderPaise: 1000,
      maxDiscountPaise: 5000,
      usageLimit: 1,
      usageCount: 0,
      isActive: true,
    });

    const prepUserCart = async (token: string) => {
      await request(app).delete('/api/v1/cart').set('Authorization', `Bearer ${token}`);
      await request(app)
        .post('/api/v1/cart/items')
        .set('Authorization', `Bearer ${token}`)
        .send({ productId: productA._id.toString(), quantity: 2 });
    };
    await Promise.all([prepUserCart(customerToken), prepUserCart(secondUserToken)]);

    const chk = (token: string) =>
      request(app)
        .post('/api/v1/checkout/initiate')
        .set('Authorization', `Bearer ${token}`)
        .send({
          paymentMethod: 'RAZORPAY',
          couponCode: 'RACE1LIMIT',
          shippingAddress: {
            name: 'Race Coupon User',
            phone: '+919900112233',
            street: 'Bellandur Main',
            city: 'Bengaluru',
            state: 'Karnataka',
            postalCode: '560103',
          },
        });

    const [c1, c2] = await Promise.all([chk(customerToken), chk(secondUserToken)]);
    const statuses = [c1.status, c2.status].sort((a, b) => a - b);
    expect(statuses).toEqual([201, 400]);

    const couponAfterRace = await CouponModel.findOne({ code: 'RACE1LIMIT' }).lean();
    expect(couponAfterRace?.usageCount).toBe(1);

    // Winner's payment fails HMAC verification -> coupon usageCount MUST reverse back to 0!
    const winnerRes = c1.status === 201 ? c1 : c2;
    const winnerToken = c1.status === 201 ? customerToken : secondUserToken;
    const winnerOrder = winnerRes.body.data.order;

    const failVerify = await request(app)
      .post('/api/v1/payments/verify')
      .set('Authorization', `Bearer ${winnerToken}`)
      .send({
        orderId: winnerOrder._id,
        razorpayOrderId: winnerRes.body.data.razorpay.orderId,
        razorpayPaymentId: 'pay_bad_coupon',
        razorpaySignature: 'invalid_hmac_bad_signature',
      });
    expect(failVerify.status).toBe(400);

    const couponAfterFail = await CouponModel.findOne({ code: 'RACE1LIMIT' }).lean();
    expect(couponAfterFail?.usageCount).toBe(0);

    // Single-use coupon enforcement per user
    await CouponModel.create({
      code: 'SINGLEUSEP6',
      title: 'Single Use Test',
      description: 'Single use per shopper',
      discountType: 'FLAT',
      discountValue: 50,
      minOrderPaise: 1000,
      maxDiscountPaise: 5000,
      usageLimit: 10,
      isActive: true,
    });
    await prepUserCart(secondUserToken);
    const firstOrder = await request(app)
      .post('/api/v1/checkout/initiate')
      .set('Authorization', `Bearer ${secondUserToken}`)
      .send({
        paymentMethod: 'COD',
        couponCode: 'SINGLEUSEP6',
        shippingAddress: {
          name: 'Single Use',
          phone: '+919900112233',
          street: 'Bellandur Main',
          city: 'Bengaluru',
          state: 'Karnataka',
          postalCode: '560103',
        },
      });
    expect(firstOrder.status).toBe(201);

    await prepUserCart(secondUserToken);
    const secondAttempt = await request(app)
      .post('/api/v1/checkout/initiate')
      .set('Authorization', `Bearer ${secondUserToken}`)
      .send({
        paymentMethod: 'COD',
        couponCode: 'SINGLEUSEP6',
        shippingAddress: {
          name: 'Single Use',
          phone: '+919900112233',
          street: 'Bellandur Main',
          city: 'Bengaluru',
          state: 'Karnataka',
          postalCode: '560103',
        },
      });
    expect(secondAttempt.status).toBe(400);
  });

  // ── PAY-P1-01: Payment webhook clears cart + production gateway fails closed ──
  it('PAY-P1-01: clears shopper cart on Razorpay webhook capture and fails closed on production gateway error', async () => {
    await request(app).delete('/api/v1/cart').set('Authorization', `Bearer ${customerToken}`);
    await request(app)
      .post('/api/v1/cart/items')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ productId: productA._id.toString(), quantity: 1 });

    const chkRes = await request(app)
      .post('/api/v1/checkout/initiate')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        paymentMethod: 'RAZORPAY',
        shippingAddress: {
          name: 'Webhook Buyer',
          phone: '+919900112233',
          street: 'Bellandur Main',
          city: 'Bengaluru',
          state: 'Karnataka',
          postalCode: '560103',
        },
      });
    expect(chkRes.status).toBe(201);
    const gwOrderId = chkRes.body.data.razorpay.orderId;

    const webhookPayload = JSON.stringify({
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: `pay_wh_${Date.now()}`,
            order_id: gwOrderId,
          },
        },
      },
    });
    const whSig = crypto
      .createHmac('sha256', env.RAZORPAY_WEBHOOK_SECRET)
      .update(webhookPayload)
      .digest('hex');

    const whRes = await request(app)
      .post('/api/v1/webhooks/razorpay')
      .set('x-razorpay-signature', whSig)
      .set('Content-Type', 'application/json')
      .send(webhookPayload);
    expect(whRes.status).toBe(200);

    // Cart MUST be cleared after webhook capture!
    const cartAfterWh = await CartModel.findOne({ userId: customerId, status: 'ACTIVE' }).lean();
    expect(cartAfterWh?.items.length || 0).toBe(0);

    // Production gateway failure MUST throw (never return order_fallback_*)
    const origIsProd = env.isProduction;
    const origNodeEnv = env.NODE_ENV;
    const origKeyId = env.RAZORPAY_KEY_ID;
    (env as any).isProduction = true;
    (env as any).NODE_ENV = 'production';
    (env as any).RAZORPAY_KEY_ID = 'rzp_live_mockkey1234';
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockRejectedValueOnce(new Error('Gateway network timeout'));
    try {
      await expect(
        PaymentService.createGatewayOrder({ amountPaise: 5000, orderNumber: 'CP-FAILCLOSED' })
      ).rejects.toThrow();
    } finally {
      fetchSpy.mockRestore();
      (env as any).isProduction = origIsProd;
      (env as any).NODE_ENV = origNodeEnv;
      (env as any).RAZORPAY_KEY_ID = origKeyId;
    }
  });

  // ── WAL-P1-01: Atomic wallet debits, idempotent refunds/topups & webhook HMAC ──
  it('WAL-P1-01: enforces atomic wallet debit/refund/topup concurrency and processes raw-body wallet webhook HMAC', async () => {
    const wUser = await UserModel.create({
      name: 'Wallet Concurrency Tester',
      email: 'wallet.conc@cartpilot.in',
      passwordHash: 'hash',
      role: 'CUSTOMER',
      isActive: true,
      isEmailVerified: true,
      isPhoneVerified: true,
    });
    const wUserId = wUser._id.toString();
    const wToken = AuthService.generateTokens(wUser).accessToken;

    await WalletModel.create({
      userId: wUser._id,
      balancePaise: 10000, // strictly ₹100.00
      currency: 'INR',
      status: 'ACTIVE',
      version: 0,
    });

    // 1. Two parallel ₹80 debits against ₹100 -> strictly 1 succeeds, balance never goes negative!
    const [d1, d2] = await Promise.allSettled([
      WalletService.debitForOrder(wUserId, 8000, '65a000000000000000000001', `deb_1_${Date.now()}`),
      WalletService.debitForOrder(wUserId, 8000, '65a000000000000000000002', `deb_2_${Date.now()}`),
    ]);
    const succeededDebits = [d1, d2].filter((r) => r.status === 'fulfilled').length;
    expect(succeededDebits).toBe(1);
    const walletAfterDebit = await WalletModel.findOne({ userId: wUser._id }).lean();
    expect(walletAfterDebit?.balancePaise).toBe(2000);

    // 2. Parallel refundToWallet calls for same orderId -> credits STRICTLY once!
    const fakeOrderId = '65a000000000000000000099';
    await Promise.all([
      WalletService.refundToWallet(wUserId, 3000, fakeOrderId, 'Duplicate cancel race'),
      WalletService.refundToWallet(wUserId, 3000, fakeOrderId, 'Duplicate cancel race'),
    ]);
    const walletAfterRefund = await WalletModel.findOne({ userId: wUser._id }).lean();
    expect(walletAfterRefund?.balancePaise).toBe(5000);

    // 3. Top-up intent + raw-body /wallet/webhook/razorpay (without verify signature mismatch!)
    const intentRes = await request(app)
      .post('/api/v1/wallet/topup/intent')
      .set('Authorization', `Bearer ${wToken}`)
      .send({ amountPaise: 15000, idempotencyKey: `wh_topup_${Date.now()}` });
    expect(intentRes.status).toBe(200);
    const topupOrderId = intentRes.body.data.orderId;

    const whBody = JSON.stringify({
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: `pay_topup_wh_${Date.now()}`,
            order_id: topupOrderId,
            notes: { userId: wUserId },
          },
        },
      },
    });
    const prevWebhookSecret = env.RAZORPAY_WEBHOOK_SECRET;
    if (!env.RAZORPAY_WEBHOOK_SECRET || env.RAZORPAY_WEBHOOK_SECRET.includes('placeholder')) {
      env.RAZORPAY_WEBHOOK_SECRET = 'ci_test_wallet_webhook_secret_32chars';
    }
    try {
      const whSig = crypto
        .createHmac('sha256', env.RAZORPAY_WEBHOOK_SECRET)
        .update(whBody)
        .digest('hex');

      const whTopupRes = await request(app)
        .post('/api/v1/wallet/webhook/razorpay')
        .set('x-razorpay-signature', whSig)
        .set('Content-Type', 'application/json')
        .send(whBody);
      expect(whTopupRes.status).toBe(200);

      const walletAfterWhTopup = await WalletModel.findOne({ userId: wUser._id }).lean();
      expect(walletAfterWhTopup?.balancePaise).toBe(20000);
    } finally {
      env.RAZORPAY_WEBHOOK_SECRET = prevWebhookSecret;
    }
  });
});
