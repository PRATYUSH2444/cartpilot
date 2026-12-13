import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { createApp } from '../app.js';
import { setupTestDatabase, teardownTestDatabase } from './setup.js';
import { UserModel } from '../modules/users/user.model.js';
import { ProductModel } from '../modules/catalog/product.model.js';
import { OrderModel } from '../modules/orders/order.model.js';
import { AuthService } from '../modules/auth/auth.service.js';
import { MandateModel } from '../modules/mandates/mandate.model.js';
import { WalletService } from '../modules/wallet/wallet.service.js';
import { MerchantModel } from '../modules/merchants/merchant.model.js';
import { policyService } from '../modules/policy/policy.service.js';

describe('End-to-End Core Functional Upgrades', () => {
  const app = createApp();
  let customerToken: string;
  let customerId: string;
  let merchantToken: string;
  let adminToken: string;
  let merchantStoreId: string;
  let product: any;

  beforeAll(async () => {
    await setupTestDatabase();

    const cust = await UserModel.findOne({ email: 'customer@example.com' });
    expect(cust).not.toBeNull();
    customerId = cust!._id.toString();
    customerToken = AuthService.generateTokens(cust!).accessToken;

    await MandateModel.findOneAndUpdate(
      { userId: cust!._id },
      {
        userId: cust!._id,
        autoApproveUpToPaise: 500000,
        perOrderCapPaise: 500000,
        dailyCapPaise: 1000000,
        requireExplicitApproval: false,
        isActive: true,
        revoked: false,
        paused: false,
      },
      { upsert: true }
    );

    const merchUser = await UserModel.findOne({ email: 'merchant@freshgrocers.com' });
    const merchLogin = await AuthService.loginUser({
      email: 'merchant@freshgrocers.com',
      password: 'Merchant1234!',
    });
    expect(merchUser).not.toBeNull();
    merchantToken = merchLogin.accessToken;
    merchantStoreId = merchLogin.user.merchantId!;

    const adminUser = await UserModel.findOne({ email: 'admin@cartpilot.com' });
    expect(adminUser).not.toBeNull();
    adminToken = AuthService.generateTokens(adminUser!).accessToken;

    product = await ProductModel.findOne({
      merchantId: new mongoose.Types.ObjectId(merchantStoreId),
      isActive: true,
    });
    expect(product).not.toBeNull();

    // Credit ₹2,000 into customer wallet for full wallet checkout + refund verification
    await WalletService.adminAdjust('ADMIN_TEST', customerId, 200000, 'CREDIT', 'Test credit');
  }, 60000);

  afterAll(async () => {
    await teardownTestDatabase();
  });

  it('1. Enforces ACCOUNT_SUSPENDED in Policy Engine and Auth Middleware', async () => {
    await request(app)
      .post('/api/v1/cart/items')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ productId: product._id.toString(), quantity: 1 });

    await UserModel.findByIdAndUpdate(customerId, {
      isSuspended: true,
      suspensionReason: 'Fraud review hold',
    });

    try {
      const directResult = await policyService.evaluateCart(customerId);
      expect(directResult.outcome).toBe('DENY');
      expect(directResult.reasonCode).toBe('ACCOUNT_SUSPENDED');
      expect(directResult.explanation).toContain('Fraud review hold');

      const evalRes = await request(app)
        .get('/api/v1/policy/evaluate')
        .set('Authorization', `Bearer ${customerToken}`);
      expect(evalRes.status).toBe(403);
    } finally {
      await UserModel.findByIdAndUpdate(customerId, {
        isSuspended: false,
        suspensionReason: null,
      });
    }
  });

  it('2. End-to-End Merchant Coupon -> Shopper Checkout -> Tax Invoice -> Cancel & Wallet Refund -> Reversal', async () => {
    // Merchant creates a real 20% coupon in MongoDB
    const createCouponRes = await request(app)
      .post('/api/v1/coupons')
      .set('Authorization', `Bearer ${merchantToken}`)
      .send({
        code: 'HARVEST20',
        title: 'Fresh Harvest 20%',
        discountType: 'PERCENT',
        discountValue: 20,
        minOrderPaise: 5000,
        maxDiscountPaise: 15000,
      });
    expect(createCouponRes.status).toBe(201);
    expect(createCouponRes.body.data.code).toBe('HARVEST20');

    // Shopper lists coupons & sees HARVEST20
    const listCouponsRes = await request(app)
      .get('/api/v1/coupons?itemsTotalPaise=50000')
      .set('Authorization', `Bearer ${customerToken}`);
    expect(listCouponsRes.status).toBe(200);
    const found = listCouponsRes.body.data.coupons.find((c: any) => c.code === 'HARVEST20');
    expect(found).toBeDefined();
    expect(found.isEligible).toBe(true);

    // Ensure enough qty in cart
    await request(app).delete('/api/v1/cart').set('Authorization', `Bearer ${customerToken}`);
    await request(app)
      .post('/api/v1/cart/items')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ productId: product._id.toString(), quantity: 2 });

    const beforeWallet = (await WalletService.getOrCreateWallet(customerId)).wallet.balancePaise;

    // Checkout WITH HARVEST20 via WALLET
    const initRes = await request(app)
      .post('/api/v1/checkout/initiate')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        couponCode: 'HARVEST20',
        paymentMethod: 'WALLET',
        deliverySlot: 'Morning Slot',
      });
    expect(initRes.status).toBe(201);
    const createdOrder = initRes.body.data.order;
    expect(createdOrder.couponCode).toBe('HARVEST20');
    expect(createdOrder.pricingSnapshot.discountPaise).toBeGreaterThan(0);

    // Verify wallet payment
    const verifyRes = await request(app)
      .post('/api/v1/payments/verify')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        orderId: createdOrder._id,
        razorpayOrderId: initRes.body.data.razorpay.orderId,
        razorpayPaymentId: `wallet_${Date.now()}`,
        razorpaySignature: 'test_sig_wallet',
        paymentMethod: 'WALLET',
      });
    expect(verifyRes.status).toBe(200);

    const afterPayWallet = (await WalletService.getOrCreateWallet(customerId)).wallet.balancePaise;
    expect(afterPayWallet).toBe(beforeWallet - createdOrder.pricingSnapshot.totalPaise);

    // Verify Tax Invoice carries couponCode and discount
    const invRes = await request(app)
      .get(`/api/v1/orders/${createdOrder._id}/invoice`)
      .set('Authorization', `Bearer ${customerToken}`);
    expect(invRes.status).toBe(200);
    expect(invRes.body.data.pricing.couponCode).toBe('HARVEST20');
    expect(invRes.body.data.pricing.discount).toBeGreaterThan(0);

    // Merchant Marketing stats show 1 redemption
    const mktRes = await request(app)
      .get('/api/v1/coupons/merchant')
      .set('Authorization', `Bearer ${merchantToken}`);
    expect(mktRes.status).toBe(200);
    const harvestStat = mktRes.body.data.coupons.find((c: any) => c.code === 'HARVEST20');
    expect(harvestStat.usageCount).toBe(1);

    // Shopper cancels order prior to dispatch -> automated refund + coupon reversal
    const cancelRes = await request(app)
      .post(`/api/v1/orders/${createdOrder._id}/cancel`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ reason: 'Testing self-serve cancel & refund' });
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.data.status).toBe('CANCELLED');
    expect(cancelRes.body.data.refundStatus).toBe('PROCESSED');
    expect(cancelRes.body.data.refundedAmountPaise).toBe(createdOrder.pricingSnapshot.totalPaise);

    const afterRefundWallet = (await WalletService.getOrCreateWallet(customerId)).wallet
      .balancePaise;
    expect(afterRefundWallet).toBe(beforeWallet);
  });

  it('3. Persists Wishlist, Merchant Internal Notes, Post-Delivery Review & Finance Ledger', async () => {
    // Wishlist toggle & get
    const wishRes = await request(app)
      .post('/api/v1/users/wishlist/toggle')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ productId: product._id.toString() });
    expect(wishRes.status).toBe(200);
    expect(wishRes.body.data.wishlistProductIds).toContain(product._id.toString());

    const wishGet = await request(app)
      .get('/api/v1/users/wishlist')
      .set('Authorization', `Bearer ${customerToken}`);
    expect(wishGet.status).toBe(200);
    expect(wishGet.body.data.wishlistProductIds).toContain(product._id.toString());

    // Place fresh order -> Save internal notes -> Advance to DELIVERED -> Submit Review
    await request(app).delete('/api/v1/cart').set('Authorization', `Bearer ${customerToken}`);
    await request(app)
      .post('/api/v1/cart/items')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ productId: product._id.toString(), quantity: 1 });

    const initRes = await request(app)
      .post('/api/v1/checkout/initiate')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ paymentMethod: 'COD' });
    expect(initRes.status).toBe(201);
    const ordId = initRes.body.data.order._id;

    // Dark Store / OMS Admin saves internal fulfillment note (Suppliers get 403)
    const supplierNoteAttempt = await request(app)
      .patch(`/api/v1/orders/${ordId}/notes`)
      .set('Authorization', `Bearer ${merchantToken}`)
      .send({ internalNotes: 'Supplier should be blocked' });
    expect(supplierNoteAttempt.status).toBe(403);

    const notesRes = await request(app)
      .patch(`/api/v1/orders/${ordId}/notes`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ internalNotes: 'Pack extra ice gel with fresh greens' });
    expect(notesRes.status).toBe(200);
    const savedOrd = await OrderModel.findById(ordId).lean();
    expect(savedOrd?.internalNotes).toBe('Pack extra ice gel with fresh greens');

    // Verify COD order & walk full legal OMS fulfilment + OTP delivery
    await request(app)
      .post('/api/v1/payments/verify')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        orderId: ordId,
        razorpayOrderId: initRes.body.data.razorpay.orderId,
        razorpayPaymentId: `cod_up_${Date.now()}`,
        razorpaySignature: 'simulated_test_signature',
      });
    await request(app)
      .post(`/api/v1/oms/orders/${ordId}/transition`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ targetStatus: 'ACCEPTED', expectedVersion: 1 });
    await request(app)
      .post(`/api/v1/oms/orders/${ordId}/transition`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ targetStatus: 'PACKING', expectedVersion: 2 });
    await request(app)
      .post(`/api/v1/oms/orders/${ordId}/pick-items`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ items: [{ productId: product._id.toString(), isPicked: true }] });
    await request(app)
      .post(`/api/v1/oms/orders/${ordId}/transition`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ targetStatus: 'PACKED', expectedVersion: 4 });
    await request(app)
      .post(`/api/v1/oms/orders/${ordId}/transition`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        targetStatus: 'OUT_FOR_DELIVERY',
        expectedVersion: 5,
        riderName: 'Kiran',
        riderPhone: '+919900112233',
      });
    const custOrd = await request(app)
      .get(`/api/v1/orders/${ordId}`)
      .set('Authorization', `Bearer ${customerToken}`);
    const otp = custOrd.body.data.handoverOtp;
    await request(app)
      .post(`/api/v1/oms/orders/${ordId}/transition`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        targetStatus: 'DELIVERED',
        expectedVersion: 6,
        handoverOtp: otp,
        codCollectedPaise: custOrd.body.data.pricingSnapshot.totalPaise,
      });

    const reviewRes = await request(app)
      .post(`/api/v1/orders/${ordId}/review`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ rating: 4, comment: 'Crisp organic produce, fast morning drop' });
    expect(reviewRes.status).toBe(200);
    expect(reviewRes.body.data.review.rating).toBe(4);

    const updatedProd = await ProductModel.findById(product._id).lean();
    expect(updatedProd?.reviewCount).toBeGreaterThanOrEqual(1);
    const updatedMerchant = await MerchantModel.findById(merchantStoreId).lean();
    expect(updatedMerchant?.rating).toBeGreaterThan(0);

    // Merchant Finance Ledger returns live DB summary & transactions
    const finRes = await request(app)
      .get('/api/v1/merchants/my-store/finance?range=all_time')
      .set('Authorization', `Bearer ${merchantToken}`);
    expect(finRes.status).toBe(200);
    expect(finRes.body.data.summary.orderCount).toBeGreaterThanOrEqual(1);
    expect(Array.isArray(finRes.body.data.transactions)).toBe(true);
  });
});
