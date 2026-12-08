import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { setupTestDatabase, teardownTestDatabase } from './setup.js';
import { UserModel } from '../modules/users/user.model.js';
import { ProductModel } from '../modules/catalog/product.model.js';
import { AuthService } from '../modules/auth/auth.service.js';
import { resetRateLimits } from '../common/middleware/rate-limiter.js';

describe('Phase 05 — Company OMS: Queue, Optimistic Locking, Picking List, Handover OTP, Manual Phone Orders & Substitutions', () => {
  const app = createApp();

  let adminToken: string;
  let supplierToken: string;
  let customerToken: string;
  let productAId: string;
  let productBId: string;
  let manualOrderId: string;

  beforeAll(async () => {
    await setupTestDatabase();
    resetRateLimits();

    const loginAdm = await AuthService.loginUser({
      email: 'admin@example.com',
      password: 'Admin1234!',
    });
    adminToken = loginAdm.accessToken;

    const loginSup = await AuthService.loginUser({
      email: 'merchant@freshgrocers.com',
      password: 'Merchant1234!',
    });
    supplierToken = loginSup.accessToken;

    const cust = await UserModel.findOne({ email: 'customer@example.com' });
    expect(cust).not.toBeNull();
    customerToken = AuthService.generateTokens(cust!).accessToken;

    const prods = await ProductModel.find({ isActive: true, availableStock: { $gte: 15 } }).limit(2).lean();
    expect(prods.length).toBe(2);
    productAId = prods[0]!._id.toString();
    productBId = prods[1]!._id.toString();
  }, 60000);

  afterAll(async () => {
    await teardownTestDatabase();
  });

  it('1. Strictly blocks Suppliers (403) from Company OMS routes', async () => {
    const res = await request(app)
      .get('/api/v1/oms/orders')
      .set('Authorization', `Bearer ${supplierToken}`);
    expect(res.status).toBe(403);
  });

  it('2. Creates Manual Phone Order (COD) & resolves Dark Store stock + Picking List with bins & FEFO batches', async () => {
    const prodBefore = await ProductModel.findById(productAId).lean();
    const res = await request(app)
      .post('/api/v1/oms/orders/manual')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        storeId: 'store_blr_01',
        customerName: 'Ramesh Rao',
        customerPhone: '+919988776655',
        customerEmail: 'customer@example.com',
        street: '14 Indiranagar',
        city: 'Bengaluru',
        state: 'Karnataka',
        postalCode: '560038',
        paymentMethod: 'COD',
        items: [{ productId: productAId, quantity: 2 }],
      });

    expect(res.status).toBe(201);
    expect(res.body.data.order.orderSource).toBe('PHONE_MANUAL');
    expect(res.body.data.order.status).toBe('CONFIRMED');
    expect(res.body.data.order.version).toBe(1);
    manualOrderId = res.body.data.order._id;

    const prodAfter = await ProductModel.findById(productAId).lean();
    expect(prodAfter?.availableStock).toBe(prodBefore!.availableStock - 2);

    // Verify Picking List with Bin Locations & FEFO batches
    const pickRes = await request(app)
      .get(`/api/v1/oms/orders/${manualOrderId}/picking-list`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(pickRes.status).toBe(200);
    expect(pickRes.body.data.darkStore.storeId).toBe('store_blr_01');
    expect(pickRes.body.data.lines[0].binLocation).toBeDefined();
    expect(pickRes.body.data.lines[0].fefoBatches.length).toBeGreaterThanOrEqual(1);
  });

  it('3. Rejects concurrent stale-version updates (409 Optimistic Lock) & validates Substitution approval + Handover OTP flow', async () => {
    // Operator 1 moves CONFIRMED (v1) -> ACCEPTED (v2)
    const op1 = await request(app)
      .post(`/api/v1/oms/orders/${manualOrderId}/transition`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ targetStatus: 'ACCEPTED', expectedVersion: 1, pickerName: 'Kiran' });
    expect(op1.status).toBe(200);
    expect(op1.body.data.version).toBe(2);

    // Operator 2 tries stale expectedVersion: 1 -> MUST fail with 409 Conflict
    const stale = await request(app)
      .post(`/api/v1/oms/orders/${manualOrderId}/transition`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ targetStatus: 'PACKING', expectedVersion: 1 });
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe('OPTIMISTIC_LOCK_CONFLICT');

    // Propose pre-pack Substitution: Product A -> Product B
    const stockABeforeSub = (await ProductModel.findById(productAId).lean())!.availableStock;
    const stockBBeforeSub = (await ProductModel.findById(productBId).lean())!.availableStock;

    const subProp = await request(app)
      .post(`/api/v1/oms/orders/${manualOrderId}/substitute`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        originalProductId: productAId,
        substituteProductId: productBId,
        reason: 'Damaged crate in cold room',
      });
    expect(subProp.status).toBe(201);
    const subReqId = subProp.body.data._id;

    // Shopper sees pending substitution & approves it
    const pendRes = await request(app)
      .get('/api/v1/oms/substitutions/pending')
      .set('Authorization', `Bearer ${customerToken}`);
    expect(pendRes.status).toBe(200);
    expect(pendRes.body.data.some((s: any) => s._id === subReqId)).toBe(true);

    const decideRes = await request(app)
      .post(`/api/v1/oms/substitutions/${subReqId}/respond`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ decision: 'APPROVE' });
    expect(decideRes.status).toBe(200);
    expect(decideRes.body.data.substitution.status).toBe('APPROVED');
    expect(decideRes.body.data.order.version).toBe(3);

    const stockAAfterSub = (await ProductModel.findById(productAId).lean())!.availableStock;
    const stockBAfterSub = (await ProductModel.findById(productBId).lean())!.availableStock;
    expect(stockAAfterSub).toBe(stockABeforeSub + 2);
    expect(stockBAfterSub).toBe(stockBBeforeSub - 2);

    // Reject illegal skip ACCEPTED -> DELIVERED
    const illegalSkip = await request(app)
      .post(`/api/v1/oms/orders/${manualOrderId}/transition`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ targetStatus: 'DELIVERED', expectedVersion: 3 });
    expect(illegalSkip.status).toBe(400);

    // Advance ACCEPTED (v3) -> PACKING (v4) -> PACKED (v5, generates OTP) -> OUT_FOR_DELIVERY (v6)
    await request(app)
      .post(`/api/v1/oms/orders/${manualOrderId}/transition`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ targetStatus: 'PACKING', expectedVersion: 3 });

    const packedRes = await request(app)
      .post(`/api/v1/oms/orders/${manualOrderId}/transition`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ targetStatus: 'PACKED', expectedVersion: 4 });
    expect(packedRes.status).toBe(200);
    const otp = packedRes.body.data.handoverOtp;
    expect(otp).toMatch(/^\d{4}$/);

    await request(app)
      .post(`/api/v1/oms/orders/${manualOrderId}/transition`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        targetStatus: 'OUT_FOR_DELIVERY',
        expectedVersion: 5,
        riderName: 'Vikram Singh',
        riderPhone: '+919000011111',
      });

    // Wrong OTP -> 400
    const badOtp = await request(app)
      .post(`/api/v1/oms/orders/${manualOrderId}/transition`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ targetStatus: 'DELIVERED', expectedVersion: 6, handoverOtp: '0000', verifyOtp: true });
    expect(badOtp.status).toBe(400);

    // Correct OTP -> 200 DELIVERED (v7)
    const okOtp = await request(app)
      .post(`/api/v1/oms/orders/${manualOrderId}/transition`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ targetStatus: 'DELIVERED', expectedVersion: 6, handoverOtp: otp, verifyOtp: true });
    expect(okOtp.status).toBe(200);
    expect(okOtp.body.data.status).toBe('DELIVERED');
    expect(okOtp.body.data.version).toBe(7);
  });
});
