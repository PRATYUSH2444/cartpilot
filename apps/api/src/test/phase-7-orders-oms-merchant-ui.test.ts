import crypto from 'crypto';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { setupTestDatabase, teardownTestDatabase } from './setup.js';
import { UserModel } from '../modules/users/user.model.js';
import { ProductModel } from '../modules/catalog/product.model.js';
import { OrderModel } from '../modules/orders/order.model.js';
import { MerchantModel } from '../modules/merchants/merchant.model.js';
import { MerchantLotModel } from '../modules/orders/merchant-lot.model.js';
import { WalletModel } from '../modules/wallet/wallet.model.js';
import { WalletTransactionModel } from '../modules/wallet/wallet-transaction.model.js';
import { InventoryItemModel } from '../modules/inventory/inventory-item.model.js';
import { AuthService } from '../modules/auth/auth.service.js';
import { OrderService } from '../modules/orders/order.service.js';
import { InventoryService } from '../modules/inventory/inventory.service.js';
import { PricingService } from '../modules/pricing/pricing.service.js';
import { resetRateLimits } from '../common/middleware/rate-limiter.js';

describe('Phase 7 — Orders, Field Runner, OMS, Merchant Approval & UI Hardening', () => {
  const app = createApp();
  let customerToken: string;
  let customerId: string;
  let adminToken: string;
  let omsToken: string;
  let merchantToken: string;
  let merchantId: string;
  let storeId: string;
  let expensiveProd: any;
  let cheapProd: any;

  beforeAll(async () => {
    await setupTestDatabase();
    resetRateLimits();

    const cust = await UserModel.findOne({ email: 'customer@example.com' });
    expect(cust).not.toBeNull();
    customerId = cust!._id.toString();
    customerToken = AuthService.generateTokens(cust!).accessToken;

    const adm = await UserModel.findOne({ email: 'admin@cartpilot.com' });
    expect(adm).not.toBeNull();
    adminToken = AuthService.generateTokens({
      ...adm!.toObject(),
      isMfaVerified: true,
    } as any).accessToken;

    const omsUser = await UserModel.findOne({ email: 'oms@cartpilot.com' });
    expect(omsUser).not.toBeNull();
    omsToken = AuthService.generateTokens(omsUser!).accessToken;

    const merchDoc = await MerchantModel.findOne({ status: 'APPROVED' });
    expect(merchDoc).not.toBeNull();
    merchantId = merchDoc!._id.toString();
    const merchRes = await request(app).post('/api/v1/auth/login').send({
      email: 'merchant@freshgrocers.com',
      password: 'Merchant1234!',
    });
    expect(merchRes.status).toBe(200);
    merchantToken = merchRes.body.data.accessToken;
    merchantId = merchRes.body.data.user.merchantId || merchantId;

    storeId = await InventoryService.getOrResolveDefaultStoreId();

    const prods = await ProductModel.find({
      merchantId: merchDoc!._id,
      isActive: true,
      approvalStatus: 'APPROVED',
      availableStock: { $gte: 10 },
    })
      .sort({ pricePaise: -1 })
      .lean();
    expect(prods.length).toBeGreaterThanOrEqual(2);
    expensiveProd = prods[0]!;
    cheapProd = prods[prods.length - 1]!;

    // Ensure high Dark Store stock on both products so substitution adjustStock works reliably
    await InventoryItemModel.updateMany(
      { productId: { $in: [expensiveProd._id, cheapProd._id] } },
      { $set: { onHand: 50, reserved: 0 } }
    );
    await ProductModel.updateMany(
      { _id: { $in: [expensiveProd._id, cheapProd._id] } },
      { $set: { availableStock: 50 } }
    );
  }, 60000);

  afterAll(async () => {
    await teardownTestDatabase();
  });

  // ── ORD-P1-01: Never leak handoverOtp or handoverOtpHash to non-CUSTOMER roles ──
  it('ORD-P1-01: strips handoverOtp and handoverOtpHash across all /orders/* endpoints for ADMIN and OMS_OPERATOR & validates ObjectIds', async () => {
    const pricing = PricingService.calculate([
      {
        productId: expensiveProd._id.toString(),
        pricePaise: expensiveProd.pricePaise,
        quantity: 1,
      },
    ]);
    const ord = await OrderModel.create({
      orderNumber: `CP-P7-OTP-${Date.now()}`,
      tokenNumber: `TKN-701-${Date.now()}`,
      userId: customerId,
      merchantId,
      storeId,
      status: 'PACKED',
      items: [
        {
          productId: expensiveProd._id,
          merchantId: expensiveProd.merchantId,
          name: expensiveProd.name,
          category: expensiveProd.category,
          packageSize: expensiveProd.packageSize,
          packageUnit: expensiveProd.packageUnit,
          unitPricePaise: expensiveProd.pricePaise,
          quantity: 1,
          subtotalPaise: expensiveProd.pricePaise,
          isPicked: true,
          itemStatus: 'PACKED',
        },
      ],
      pricingSnapshot: pricing,
      shippingAddressSnapshot: {
        name: 'OTP Check Shopper',
        phone: '+919900112233',
        street: '100 Feet Road',
        city: 'Bengaluru',
        state: 'Karnataka',
        postalCode: '560103',
      },
      paymentMethod: 'COD',
      placedAt: new Date(),
    });
    OrderService.assignHandoverOtp(ord);
    await ord.save();

    const notesRes = await request(app)
      .patch(`/api/v1/orders/${ord._id}/notes`)
      .set('Authorization', `Bearer ${omsToken}`)
      .send({ internalNotes: 'Handled with care' });
    expect(notesRes.status).toBe(200);
    expect(notesRes.body.data.handoverOtp).toBeUndefined();
    expect(notesRes.body.data.handoverOtpHash).toBeUndefined();

    const statusRes = await request(app)
      .patch(`/api/v1/orders/${ord._id}/status`)
      .set('Authorization', `Bearer ${omsToken}`)
      .send({ status: 'DISPATCHED' });
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.data.handoverOtp).toBeUndefined();
    expect(statusRes.body.data.handoverOtpHash).toBeUndefined();

    const custRes = await request(app)
      .get(`/api/v1/orders/${ord._id}`)
      .set('Authorization', `Bearer ${customerToken}`);
    expect(custRes.status).toBe(200);
    expect(custRes.body.data.handoverOtp).toMatch(/^\d{4}$/);
    expect(custRes.body.data.handoverOtpHash).toBeUndefined();

    const badIdRes = await request(app)
      .post('/api/v1/orders/not-an-objectid/accept')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(badIdRes.status).toBe(400);
  });

  // ── ORD-P1-02: Public field-run expiry, token format validation, single-use collect & state guard ──
  it('ORD-P1-02: rejects malformed or expired field-run tokens, enforces single-use collection, and protects delivered orders', async () => {
    // 1. Short/malformed token rejected
    const badRes = await request(app).get('/api/v1/orders/public/field-run/short');
    expect(badRes.status).toBe(400);

    // 2. Expired token rejected
    const expiredToken = crypto.randomBytes(16).toString('hex');
    await MerchantLotModel.create({
      lotNumber: `LOT-EXP-${Date.now()}`,
      merchantId,
      targetDeliveryDate: new Date(),
      deliverySlot: 'MORNING',
      status: 'NOTIFIED',
      items: [],
      totalUnits: 0,
      totalPayoutPaise: 0,
      token: expiredToken,
      tokenExpiresAt: new Date(Date.now() - 60_000),
    });

    const expGet = await request(app).get(`/api/v1/orders/public/field-run/${expiredToken}`);
    expect(expGet.status).toBe(410);
    const expPost = await request(app).post(
      `/api/v1/orders/public/field-run/${expiredToken}/collect`
    );
    expect(expPost.status).toBe(410);

    // 3. Valid single-use token cannot rollback DELIVERED orders or collect twice
    const validToken = crypto.randomBytes(16).toString('hex');
    const validLot = await MerchantLotModel.create({
      lotNumber: `LOT-OK-${Date.now()}`,
      merchantId,
      targetDeliveryDate: new Date(),
      deliverySlot: 'MORNING',
      status: 'READY_FOR_PICKUP',
      items: [],
      totalUnits: 1,
      totalPayoutPaise: 1000,
      token: validToken,
      tokenExpiresAt: new Date(Date.now() + 3_600_000),
    });

    const deliveredOrder = await OrderModel.create({
      orderNumber: `CP-P7-DEL-${Date.now()}`,
      tokenNumber: `TKN-702-${Date.now()}`,
      userId: customerId,
      merchantId,
      storeId,
      status: 'DELIVERED',
      deliveredAt: new Date(),
      items: [
        {
          productId: expensiveProd._id,
          merchantId: expensiveProd.merchantId,
          lotId: validLot._id,
          name: expensiveProd.name,
          category: expensiveProd.category,
          packageSize: expensiveProd.packageSize,
          packageUnit: expensiveProd.packageUnit,
          unitPricePaise: expensiveProd.pricePaise,
          quantity: 1,
          subtotalPaise: expensiveProd.pricePaise,
          itemStatus: 'PACKED',
        },
      ],
      pricingSnapshot: PricingService.calculate([
        {
          productId: expensiveProd._id.toString(),
          pricePaise: expensiveProd.pricePaise,
          quantity: 1,
        },
      ]),
      shippingAddressSnapshot: {
        name: 'Shopper',
        phone: '+919900112233',
        street: '100 Feet Road',
        city: 'Bengaluru',
        state: 'Karnataka',
        postalCode: '560103',
      },
      paymentMethod: 'COD',
      placedAt: new Date(),
    });

    const okPost = await request(app).post(`/api/v1/orders/public/field-run/${validToken}/collect`);
    expect(okPost.status).toBe(200);

    // Delivered order must NOT regress back to PACKING!
    const afterDelivered = await OrderModel.findById(deliveredOrder._id).lean();
    expect(afterDelivered?.status).toBe('DELIVERED');

    // Replay must fail (409)
    const replayPost = await request(app).post(
      `/api/v1/orders/public/field-run/${validToken}/collect`
    );
    expect(replayPost.status).toBe(409);
  });

  // ── OMS-P2-01: Substitution price recalculation & wallet difference refund + ReDoS + NaN guards ──
  it('OMS-P2-01: recalculates pricingSnapshot and refunds wallet savings when substitution is approved, escapes regex filters, and rejects NaN quantities', async () => {
    // Give customer clean wallet baseline
    const wallet = await WalletModel.findOneAndUpdate(
      { userId: customerId },
      { $set: { balancePaise: 50000, status: 'ACTIVE' } },
      { upsert: true, returnDocument: 'after' }
    );
    const initialBal = wallet!.balancePaise;

    // Force price spread between expensiveProd & cheapProd
    const highPrice = Math.max(expensiveProd.pricePaise, cheapProd.pricePaise + 5000);
    const lowPrice = Math.max(1000, Math.min(cheapProd.pricePaise, highPrice - 4000));
    await ProductModel.updateOne({ _id: expensiveProd._id }, { $set: { pricePaise: highPrice } });
    await ProductModel.updateOne({ _id: cheapProd._id }, { $set: { pricePaise: lowPrice } });

    const origPricing = PricingService.calculate([
      { productId: expensiveProd._id.toString(), pricePaise: highPrice, quantity: 1 },
    ]);
    const subOrder = await OrderModel.create({
      orderNumber: `CP-P7-SUB-${Date.now()}`,
      tokenNumber: `TKN-703-${Date.now()}`,
      userId: customerId,
      merchantId,
      storeId,
      status: 'PREPARING',
      items: [
        {
          productId: expensiveProd._id,
          merchantId: expensiveProd.merchantId,
          name: expensiveProd.name,
          category: expensiveProd.category,
          packageSize: expensiveProd.packageSize,
          packageUnit: expensiveProd.packageUnit,
          unitPricePaise: highPrice,
          quantity: 1,
          subtotalPaise: highPrice,
          itemStatus: 'PENDING_PROCUREMENT',
        },
      ],
      pricingSnapshot: origPricing,
      shippingAddressSnapshot: {
        name: 'Sub Shopper',
        phone: '+919900112233',
        street: '100 Feet Road',
        city: 'Bengaluru',
        state: 'Karnataka',
        postalCode: '560103',
      },
      paymentMethod: 'WALLET',
      walletAmountPaidPaise: origPricing.totalPaise,
      placedAt: new Date(),
    });
    // Put order in PREPARING so proposeSubstitution accepts it
    await OrderModel.updateOne({ _id: subOrder._id }, { $set: { status: 'PREPARING' } });

    // NaN quantity rejection check
    const nanRes = await request(app)
      .post(`/api/v1/oms/orders/${subOrder._id}/substitute`)
      .set('Authorization', `Bearer ${omsToken}`)
      .send({
        originalProductId: expensiveProd._id.toString(),
        substituteProductId: cheapProd._id.toString(),
        substituteQty: 'abc',
      });
    expect(nanRes.status).toBe(400);

    // Regex / ReDoS resilience check
    const rxRes = await request(app)
      .get('/api/v1/oms/orders')
      .query({ pincode: '[unclosed(', rider: '(a+)+$' })
      .set('Authorization', `Bearer ${omsToken}`);
    expect(rxRes.status).toBe(200);

    // Valid substitution proposal
    const propRes = await request(app)
      .post(`/api/v1/oms/orders/${subOrder._id}/substitute`)
      .set('Authorization', `Bearer ${omsToken}`)
      .send({
        originalProductId: expensiveProd._id.toString(),
        substituteProductId: cheapProd._id.toString(),
        substituteQty: 1,
        reason: 'Bin shortage, fresh swap proposed',
      });
    expect(propRes.status).toBe(201);
    const reqId = propRes.body.data._id;

    // Customer approves cheaper substitute -> totalPaise drops & wallet gets difference refund!
    const approveRes = await request(app)
      .post(`/api/v1/oms/substitutions/${reqId}/respond`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ decision: 'APPROVE' });
    expect(approveRes.status).toBe(200);

    const updatedOrder = await OrderModel.findById(subOrder._id).lean();
    expect(updatedOrder!.pricingSnapshot.subtotalPaise).toBe(lowPrice);
    expect(updatedOrder!.pricingSnapshot.totalPaise).toBeLessThan(origPricing.totalPaise);

    const expectedSavings = origPricing.totalPaise - updatedOrder!.pricingSnapshot.totalPaise;
    const afterWallet = await WalletModel.findById(wallet!._id).lean();
    expect(afterWallet!.balancePaise).toBe(initialBal + expectedSavings);

    const refundTxns = await WalletTransactionModel.find({
      referenceId: subOrder._id.toString(),
      type: 'REFUND',
    }).lean();
    expect(refundTxns.length).toBe(1);
    expect(refundTxns[0]!.amountPaise).toBe(expectedSavings);
  });

  // ── MER-P2-01: FSSAI/GSTIN/state store persistence & rejected/approved product lock ──
  it('MER-P2-01: persists state, fssaiNumber, and gstin on PATCH /merchants/my-store and blocks activating rejected SKUs or mutating approved SKUs', async () => {
    const storePatch = await request(app)
      .patch('/api/v1/merchants/my-store')
      .set('Authorization', `Bearer ${merchantToken}`)
      .send({
        fssaiNumber: '11524001000999',
        gstin: '10ABCDE1234F1Z5',
        address: {
          street: 'Boring Road',
          city: 'Patna',
          state: 'Bihar',
          postalCode: '800001',
        },
      });
    expect(storePatch.status).toBe(200);
    expect(storePatch.body.data.address.state).toBe('Bihar');
    expect(storePatch.body.data.fssaiNumber).toBe('11524001000999');
    expect(storePatch.body.data.gstin).toBe('10ABCDE1234F1Z5');

    // Rejected SKU cannot be reactivated by merchant
    const rejectedSku = await ProductModel.create({
      merchantId,
      name: 'Rejected Experimental Herb',
      slug: `rejected-experimental-herb-${Date.now()}`,
      description: 'Rejected test SKU',
      category: 'FRUITS_VEGETABLES',
      pricePaise: 2500,
      supplyPricePaise: 2500,
      packageSize: 100,
      packageUnit: 'G',
      availableStock: 0,
      isVegetarian: true,
      isActive: false,
      approvalStatus: 'REJECTED',
      rejectionReason: 'Incomplete labeling',
    });

    const activateRejected = await request(app)
      .patch(`/api/v1/merchants/my-store/products/${rejectedSku._id}`)
      .set('Authorization', `Bearer ${merchantToken}`)
      .send({ isActive: true });
    expect(activateRejected.status).toBe(403);

    // Approved SKU cannot have price/name/packageSize mutated silently by merchant
    const tamperApproved = await request(app)
      .patch(`/api/v1/merchants/my-store/products/${expensiveProd._id}`)
      .set('Authorization', `Bearer ${merchantToken}`)
      .send({ name: 'Renamed Approved Item', pricePaise: 100 });
    expect(tamperApproved.status).toBe(403);
  });
});
