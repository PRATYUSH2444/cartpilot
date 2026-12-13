import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { setupTestDatabase, teardownTestDatabase } from './setup.js';
import { UserModel } from '../modules/users/user.model.js';
import { ProductModel } from '../modules/catalog/product.model.js';
import { StoreModel } from '../modules/location/models.js';
import { InventoryItemModel } from '../modules/inventory/inventory-item.model.js';
import { InventoryLedgerModel } from '../modules/inventory/inventory-ledger.model.js';
import { PaymentService } from '../modules/payments/payment.service.js';
import { AuthService } from '../modules/auth/auth.service.js';
import { resetRateLimits } from '../common/middleware/rate-limiter.js';

describe('Phase 04 — Checkout Saga, Store Config Pricing, Pre-Dispatch Cancel Restock & Return Inspection', () => {
  const app = createApp();

  let customerToken: string;
  let adminToken: string;
  let testProductId: string;
  let initialStock: number;

  beforeAll(async () => {
    await setupTestDatabase();
    resetRateLimits();

    const cust = await UserModel.findOne({ email: 'customer@example.com' });
    expect(cust).not.toBeNull();
    customerToken = AuthService.generateTokens(cust!).accessToken;

    const loginAdm = await AuthService.loginUser({
      email: 'admin@example.com',
      password: 'Admin1234!',
    });
    adminToken = loginAdm.accessToken;

    const prod = await ProductModel.findOne({ isActive: true, availableStock: { $gte: 20 } });
    expect(prod).not.toBeNull();
    testProductId = prod!._id.toString();
    initialStock = prod!.availableStock;
  }, 60000);

  afterAll(async () => {
    await teardownTestDatabase();
  });

  const addAndCheckout = async (qty: number, postalCode = '560103') => {
    await request(app).delete('/api/v1/cart').set('Authorization', `Bearer ${customerToken}`);
    await request(app)
      .post('/api/v1/cart/items')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ productId: testProductId, quantity: qty });

    const preApprove = await request(app)
      .put('/api/v1/mandate')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ autoApproveUpToPaise: 500000, requireExplicitApproval: false });
    expect([200, 201]).toContain(preApprove.status);

    return request(app)
      .post('/api/v1/checkout/initiate')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        paymentMethod: 'COD',
        shippingAddress: {
          name: 'Priya Sharma',
          phone: '+919876543210',
          street: 'Bellandur Main Road',
          city: 'Bengaluru',
          state: 'Karnataka',
          postalCode,
        },
      });
  };

  it('1. Assigns Dark Store hub by serviceable pincode and computes delivery fee from Dark Store config', async () => {
    await StoreModel.updateOne(
      { storeId: 'store_blr_01' },
      { $set: { deliveryFeePaise: 1500, freeDeliveryThresholdPaise: 200000 } }
    );

    const checkoutRes = await addAndCheckout(1, '560103');
    expect(checkoutRes.status).toBe(201);
    const order = checkoutRes.body.data.order;
    expect(order.storeId).toBe('store_blr_01');
    expect(order.version).toBe(1);
    expect(order.pricingSnapshot.deliveryFeePaise).toBe(1500);

    // Clean up reservation via payment failure webhook simulation
    const gwOrderId = checkoutRes.body.data.razorpay.orderId;
    const webhookBody = JSON.stringify({
      event: 'payment.failed',
      payload: {
        payment: {
          entity: {
            id: `pay_fail_${Date.now()}`,
            order_id: gwOrderId,
            error_description: 'Simulated bank failure',
          },
        },
      },
    });
    const whRes = await request(app)
      .post('/api/v1/webhooks/razorpay')
      .set('x-razorpay-signature', 'test_webhook_signature')
      .set('Content-Type', 'application/json')
      .send(webhookBody);

    expect(whRes.status).toBe(200);

    // Stock MUST be restored to initialStock and order marked FAILED
    const prodAfterFail = await ProductModel.findById(testProductId).lean();
    expect(prodAfterFail?.availableStock).toBe(initialStock);

    const ordRes = await request(app)
      .get(`/api/v1/orders/${order._id}`)
      .set('Authorization', `Bearer ${customerToken}`);
    expect(ordRes.body.data.status).toBe('FAILED');
  });

  it('2. Checkout Saga compensates & immediately releases reservation if gateway fails', async () => {
    const spy = vi
      .spyOn(PaymentService, 'createGatewayOrder')
      .mockRejectedValueOnce(new Error('Razorpay down'));
    const failRes = await addAndCheckout(3, '560103');
    expect(failRes.status).toBe(500);
    spy.mockRestore();

    const prodAfterSagaRollback = await ProductModel.findById(testProductId).lean();
    expect(prodAfterSagaRollback?.availableStock).toBe(initialStock);
    expect(prodAfterSagaRollback?.reservedStock).toBe(0);
  });

  it('3. Pre-dispatch cancellation of CONFIRMED order restores Dark Store inventory & rejects double cancel', async () => {
    const checkoutRes = await addAndCheckout(2, '560103');
    expect(checkoutRes.status).toBe(201);
    const order = checkoutRes.body.data.order;
    const gwOrderId = checkoutRes.body.data.razorpay.orderId;

    // Verify payment -> CONFIRMED & consumes stock (availableStock = initialStock - 2)
    const verifyRes = await request(app)
      .post('/api/v1/payments/verify')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        orderId: order._id,
        razorpayOrderId: gwOrderId,
        razorpayPaymentId: `cod_test_${Date.now()}`,
        razorpaySignature: 'simulated_test_signature',
      });
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.data.order.status).toBe('CONFIRMED');

    const prodMid = await ProductModel.findById(testProductId).lean();
    expect(prodMid?.availableStock).toBe(initialStock - 2);

    // Pre-dispatch cancel -> MUST restore 2 units into Dark Store onHand & catalog availableStock!
    const cancelRes = await request(app)
      .post(`/api/v1/orders/${order._id}/cancel`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ reason: 'Changed my mind before packing' });
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.data.status).toBe('CANCELLED');

    const prodAfterCancel = await ProductModel.findById(testProductId).lean();
    expect(prodAfterCancel?.availableStock).toBe(initialStock);

    // Verify RETURNED ledger audit trail
    const restockEntry = await InventoryLedgerModel.findOne({
      referenceId: order._id,
      type: 'RETURNED',
    }).lean();
    expect(restockEntry).not.toBeNull();
    expect(restockEntry?.quantityDelta).toBe(2);

    // Double cancellation MUST be rejected idempotently (no double restore / refund)
    const secondCancel = await request(app)
      .post(`/api/v1/orders/${order._id}/cancel`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ reason: 'Double click cancel' });
    expect(secondCancel.status).toBe(400);
  });

  it('4. OMS Return Inspection: RESTOCK returns units to sellable shelf; DAMAGED writes off without inflating stock', async () => {
    // Helper to place, confirm, pack, and deliver an order
    const deliverOrder = async (qty: number) => {
      const ch = await addAndCheckout(qty, '560103');
      const ord = ch.body.data.order;
      await request(app)
        .post('/api/v1/payments/verify')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          orderId: ord._id,
          razorpayOrderId: ch.body.data.razorpay.orderId,
          razorpayPaymentId: `cod_ret_${Date.now()}`,
          razorpaySignature: 'simulated_test_signature',
        });

      await request(app)
        .post(`/api/v1/oms/orders/${ord._id}/transition`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ targetStatus: 'ACCEPTED', expectedVersion: 1 });
      await request(app)
        .post(`/api/v1/oms/orders/${ord._id}/transition`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ targetStatus: 'PACKING', expectedVersion: 2 });
      await request(app)
        .post(`/api/v1/oms/orders/${ord._id}/pick-items`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ items: [{ productId: testProductId, isPicked: true }] });
      await request(app)
        .post(`/api/v1/oms/orders/${ord._id}/transition`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ targetStatus: 'PACKED', expectedVersion: 4 });
      await request(app)
        .post(`/api/v1/oms/orders/${ord._id}/transition`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          targetStatus: 'OUT_FOR_DELIVERY',
          expectedVersion: 5,
          riderName: 'Raju',
          riderPhone: '+919911223344',
        });
      const custOrd = await request(app)
        .get(`/api/v1/orders/${ord._id}`)
        .set('Authorization', `Bearer ${customerToken}`);
      await request(app)
        .post(`/api/v1/oms/orders/${ord._id}/transition`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          targetStatus: 'DELIVERED',
          expectedVersion: 6,
          handoverOtp: custOrd.body.data.handoverOtp,
          codCollectedPaise: custOrd.body.data.pricingSnapshot.totalPaise,
        });
      return ord._id as string;
    };

    // Order A: Delivered 2 units -> stock is initialStock - 2
    const orderA = await deliverOrder(2);
    // Order B: Delivered 1 unit -> stock is initialStock - 3
    const orderB = await deliverOrder(1);

    const stockBeforeInspect = (await ProductModel.findById(testProductId).lean())!.availableStock;
    expect(stockBeforeInspect).toBe(initialStock - 3);

    // Inspect Order A as RESTOCK (sealed & fresh -> +2 availableStock)
    const restockRes = await request(app)
      .post(`/api/v1/orders/${orderA}/return-inspect`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ outcome: 'RESTOCK', notes: 'Sealed unopened pack passed QA' });
    expect(restockRes.status).toBe(200);
    expect(restockRes.body.data.returnInspectionStatus).toBe('RESTOCKED');

    const stockAfterRestock = (await ProductModel.findById(testProductId).lean())!.availableStock;
    expect(stockAfterRestock).toBe(stockBeforeInspect + 2);

    // Inspect Order B as DAMAGED (crushed -> availableStock MUST NOT increase, InventoryItem.damaged increments)
    const dmgRes = await request(app)
      .post(`/api/v1/orders/${orderB}/return-inspect`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ outcome: 'DAMAGED', notes: 'Leaking pouch' });
    expect(dmgRes.status).toBe(200);
    expect(dmgRes.body.data.returnInspectionStatus).toBe('DAMAGED');

    const stockAfterDmg = (await ProductModel.findById(testProductId).lean())!.availableStock;
    expect(stockAfterDmg).toBe(stockAfterRestock);

    const invAfterDmg = await InventoryItemModel.findOne({
      storeId: 'store_blr_01',
      productId: testProductId,
    }).lean();
    expect(invAfterDmg?.damaged).toBeGreaterThanOrEqual(1);
  });
});
