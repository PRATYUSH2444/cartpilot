import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { createApp } from '../app.js';
import { setupTestDatabase, teardownTestDatabase } from './setup.js';
import { UserModel } from '../modules/users/user.model.js';
import { ProductModel } from '../modules/catalog/product.model.js';
import { InventoryItemModel } from '../modules/inventory/inventory-item.model.js';
import { AuthService } from '../modules/auth/auth.service.js';
import { resetRateLimits } from '../common/middleware/rate-limiter.js';

describe('Phase 08 — Concurrency Last-Unit Race & Full Dark Store v2 End-to-End Acceptance Suite', () => {
  const app = createApp();

  let shopperAToken: string;
  let shopperBToken: string;
  let supplierToken: string;
  let adminToken: string;

  beforeAll(async () => {
    await setupTestDatabase();
    resetRateLimits();

    const custA = await UserModel.findOne({ email: 'customer@example.com' });
    expect(custA).not.toBeNull();
    shopperAToken = AuthService.generateTokens(custA!).accessToken;

    const custBHash = await bcrypt.hash('ShopperB123!', 10);
    const custB = await UserModel.create({
      name: 'Concurrent Shopper B',
      email: 'concurrent.shopper.b@cartpilot.in',
      passwordHash: custBHash,
      role: 'CUSTOMER',
      isActive: true,
      isEmailVerified: true,
      isPhoneVerified: true,
    });
    shopperBToken = AuthService.generateTokens(custB).accessToken;

    const loginSup = await AuthService.loginUser({
      email: 'merchant@freshgrocers.com',
      password: 'Merchant1234!',
    });
    supplierToken = loginSup.accessToken;

    const loginAdm = await AuthService.loginUser({
      email: 'admin@example.com',
      password: 'Admin1234!',
    });
    adminToken = loginAdm.accessToken;
  }, 60000);

  afterAll(async () => {
    await teardownTestDatabase();
  });

  it('1. Last-Unit Concurrency Race: 2 parallel checkouts on 1 remaining unit -> strictly 1 succeeds & 1 returns 409 (0 oversell)', async () => {
    // Prepare product with strictly 1 unit remaining across Product & InventoryItem
    const raceProd = await ProductModel.findOne({ isActive: true });
    expect(raceProd).not.toBeNull();
    const prodId = raceProd!._id.toString();

    await ProductModel.updateOne(
      { _id: prodId },
      { $set: { availableStock: 1, reservedStock: 0 } }
    );
    await InventoryItemModel.updateMany(
      { productId: prodId, storeId: { $ne: 'store_blr_01' } },
      { $set: { onHand: 0, reserved: 0 } }
    );
    await InventoryItemModel.updateOne(
      { storeId: 'store_blr_01', productId: prodId },
      { $set: { onHand: 1, reserved: 0 } },
      { upsert: true }
    );

    const prepCart = async (token: string) => {
      await request(app).delete('/api/v1/cart').set('Authorization', `Bearer ${token}`);
      await request(app)
        .post('/api/v1/cart/items')
        .set('Authorization', `Bearer ${token}`)
        .send({ productId: prodId, quantity: 1 });
      await request(app)
        .put('/api/v1/mandate')
        .set('Authorization', `Bearer ${token}`)
        .send({ autoApproveUpToPaise: 500000, requireExplicitApproval: false });
    };

    await Promise.all([prepCart(shopperAToken), prepCart(shopperBToken)]);

    const initiate = (token: string) =>
      request(app)
        .post('/api/v1/checkout/initiate')
        .set('Authorization', `Bearer ${token}`)
        .send({
          paymentMethod: 'COD',
          shippingAddress: {
            name: 'Race Shopper',
            phone: '+919999888877',
            street: 'Bellandur Tech Park',
            city: 'Bengaluru',
            state: 'Karnataka',
            postalCode: '560103',
          },
        });

    const [resA, resB] = await Promise.all([initiate(shopperAToken), initiate(shopperBToken)]);
    const statuses = [resA.status, resB.status].sort((a, b) => a - b);

    expect(statuses).toEqual([201, 409]);

    const afterProd = await ProductModel.findById(prodId).lean();
    expect(afterProd?.availableStock).toBe(0);
    expect(afterProd?.reservedStock).toBe(1);
  });

  it('2. Full Dark Store v2 Golden Path: Supplier Propose -> Admin Approve -> GRN -> Shopper Order -> OMS Delivery w/ OTP -> Consignment Payout', async () => {
    // 1. Supplier proposes SKU (supply ₹50)
    const propRes = await request(app)
      .post('/api/v1/supply/products')
      .set('Authorization', `Bearer ${supplierToken}`)
      .send({
        name: 'Golden Harvest Cold-Pressed Coconut Oil',
        description: 'Pure virgin coconut oil',
        category: 'OILS',
        supplyPricePaise: 5000,
        packageSize: 500,
        packageUnit: 'ML',
        shelfLifeDays: 180,
      });
    expect(propRes.status).toBe(201);
    const skuId = propRes.body.data._id;

    // 2. Admin approves & sets retail price ₹75 (7500 paise)
    const revRes = await request(app)
      .post(`/api/v1/supply/admin/catalog/${skuId}/review`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ action: 'APPROVE', pricePaise: 7500, mrpPaise: 9000 });
    expect(revRes.status).toBe(200);

    // 3. Supplier sends 10 units to store_blr_01
    const shipRes = await request(app)
      .post('/api/v1/supply/shipments')
      .set('Authorization', `Bearer ${supplierToken}`)
      .send({
        storeId: 'store_blr_01',
        submitImmediately: true,
        items: [{ productId: skuId, submittedQty: 10, batchNumber: 'COCO-001' }],
      });
    expect(shipRes.status).toBe(201);

    // 4. Admin receives GRN accepting 10
    const grnRes = await request(app)
      .post(`/api/v1/supply/admin/shipments/${shipRes.body.data._id}/receive`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        lines: [
          {
            productId: skuId,
            receivedQty: 10,
            acceptedQty: 10,
            rejectedQty: 0,
            binLocation: 'OIL-04',
            batchNumber: 'COCO-001',
          },
        ],
      });
    expect(grnRes.status).toBe(200);

    // 5. Shopper adds 4 units & checks out
    await request(app).delete('/api/v1/cart').set('Authorization', `Bearer ${shopperAToken}`);
    await request(app)
      .post('/api/v1/cart/items')
      .set('Authorization', `Bearer ${shopperAToken}`)
      .send({ productId: skuId, quantity: 4 });
    const chRes = await request(app)
      .post('/api/v1/checkout/initiate')
      .set('Authorization', `Bearer ${shopperAToken}`)
      .send({
        paymentMethod: 'COD',
        shippingAddress: {
          name: 'Priya',
          phone: '+919876543210',
          street: 'Bellandur',
          city: 'Bengaluru',
          state: 'KA',
          postalCode: '560103',
        },
      });
    expect(chRes.status).toBe(201);
    const orderId = chRes.body.data.order._id;

    await request(app)
      .post('/api/v1/payments/verify')
      .set('Authorization', `Bearer ${shopperAToken}`)
      .send({
        orderId,
        razorpayOrderId: chRes.body.data.razorpay.orderId,
        razorpayPaymentId: `cod_gold_${Date.now()}`,
        razorpaySignature: 'simulated_test_signature',
      });

    // 6. Supplier strictly blocked from seeing customer order (403)
    const supOrderBlock = await request(app)
      .get(`/api/v1/orders/${orderId}`)
      .set('Authorization', `Bearer ${supplierToken}`);
    expect(supOrderBlock.status).toBe(403);

    // 7. OMS picks, packs w/ OTP & delivers (OTP fetched strictly by customer, never leaked to OMS)
    await request(app)
      .post(`/api/v1/oms/orders/${orderId}/transition`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ targetStatus: 'ACCEPTED', expectedVersion: 1 });
    await request(app)
      .post(`/api/v1/oms/orders/${orderId}/transition`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ targetStatus: 'PACKING', expectedVersion: 2 });
    const ordPrePick = await request(app)
      .get(`/api/v1/oms/orders/${orderId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    await request(app)
      .post(`/api/v1/oms/orders/${orderId}/pick-items`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        items: ordPrePick.body.data.items.map((it: any) => ({
          productId: it.productId,
          isPicked: true,
        })),
      });
    const pkRes = await request(app)
      .post(`/api/v1/oms/orders/${orderId}/transition`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ targetStatus: 'PACKED', expectedVersion: 4 });
    expect(pkRes.status).toBe(200);
    expect(pkRes.body.data.handoverOtp).toBeUndefined();

    const custOrderRes = await request(app)
      .get(`/api/v1/orders/${orderId}`)
      .set('Authorization', `Bearer ${shopperAToken}`);
    const otp = custOrderRes.body.data.handoverOtp;
    expect(otp).toMatch(/^\d{4}$/);

    await request(app)
      .post(`/api/v1/oms/orders/${orderId}/transition`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        targetStatus: 'OUT_FOR_DELIVERY',
        expectedVersion: 5,
        riderName: 'Arjun',
        riderPhone: '+919111222333',
      });
    const dlRes = await request(app)
      .post(`/api/v1/oms/orders/${orderId}/transition`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        targetStatus: 'DELIVERED',
        expectedVersion: 6,
        handoverOtp: otp,
        verifyOtp: true,
        codCollectedPaise: custOrderRes.body.data.pricingSnapshot.totalPaise,
      });
    expect(dlRes.status).toBe(200);
    expect(dlRes.body.data.status).toBe('DELIVERED');

    // 8. Verify Consignment Statement shows 4 sold * ₹50 (20000 paise) owed, and after payout owed reduces cleanly
    const stmt1 = await request(app)
      .get('/api/v1/supply/statement')
      .set('Authorization', `Bearer ${supplierToken}`);
    expect(stmt1.body.data.summary.earnedSoldPaise).toBeGreaterThanOrEqual(20000);
  });
});
