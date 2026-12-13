import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { createApp } from '../app.js';
import { setupTestDatabase, teardownTestDatabase } from './setup.js';
import { resetRateLimits } from '../common/middleware/rate-limiter.js';
import { StockReservationModel } from '../modules/inventory/stock-reservation.model.js';
import { InventoryItemModel } from '../modules/inventory/inventory-item.model.js';
import { InventoryService } from '../modules/inventory/inventory.service.js';
import { ProductModel } from '../modules/catalog/product.model.js';
import { StoreModel } from '../modules/location/models.js';
import { UserModel } from '../modules/users/user.model.js';
import { AddressModel } from '../modules/users/address.model.js';
import { PaymentModel } from '../modules/payments/payment.model.js';
import { OutboxEventModel } from '../modules/realtime/outbox.model.js';
import { OrderModel } from '../modules/orders/order.model.js';
import { WalletTopupIntentModel } from '../modules/wallet/wallet-topup-intent.model.js';
import { MerchantModel } from '../modules/merchants/merchant.model.js';
import { OrderService } from '../modules/orders/order.service.js';
import { runPhase2IndexMigration } from '../scripts/migrations/phase-02-indexes-and-ttl.js';

describe('Phase 2 — DB Integrity, Multi-Store Reservations, Supply & Index Hardening', () => {
  const app = createApp();
  let merchantToken: string;
  let merchantId: string;
  let adminToken: string;
  let customerId: string;

  beforeAll(async () => {
    await setupTestDatabase();
    resetRateLimits();

    const merchLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'merchant@freshgrocers.com',
      password: 'Merchant1234!',
    });
    expect(merchLogin.status).toBe(200);
    merchantToken = merchLogin.body.data.accessToken;
    merchantId = merchLogin.body.data.user.merchantId;

    const admLogin = await request(app).post('/api/v1/auth/admin/login').send({
      email: 'admin@cartpilot.com',
      password: 'Admin1234!',
    });
    const mfaRes = await request(app).post('/api/v1/auth/admin/mfa/verify').send({
      mfaToken: admLogin.body.data.mfaToken,
      code: admLogin.body.data.simulatedMfaCode,
    });
    adminToken = mfaRes.body.data.accessToken;

    const cust = await UserModel.findOne({ email: 'customer@example.com' });
    customerId = cust!._id.toString();
  }, 60000);

  afterAll(async () => {
    await teardownTestDatabase();
  });

  // ── DB-P0-01: StockReservationModel TTL must NOT auto-delete ACTIVE / CONSUMED docs ──
  it('DB-P0-01: StockReservationModel avoids unconditional expiresAt TTL and uses partial TTL only for EXPIRED/RELEASED', () => {
    const indexes = StockReservationModel.schema.indexes();
    const rawExpiresTtl = indexes.find(
      ([keys, opts]) =>
        'expiresAt' in keys &&
        typeof (opts as any)?.expireAfterSeconds === 'number' &&
        !(opts as any)?.partialFilterExpression
    );
    expect(rawExpiresTtl).toBeUndefined();

    const safePartialTtl = indexes.find(
      ([keys, opts]) =>
        'updatedAt' in keys &&
        typeof (opts as any)?.expireAfterSeconds === 'number' &&
        (opts as any)?.partialFilterExpression?.status?.$in?.includes('EXPIRED')
    );
    expect(safePartialTtl).toBeDefined();
  });

  // ── INV-P1-01: Per-store reservation isolation ──
  it('INV-P1-01: reserveStock checks per-store onHand - reserved rather than cross-store aggregate stock', async () => {
    const prod = await ProductModel.findOne({ isActive: true, approvalStatus: 'APPROVED' });
    expect(prod).not.toBeNull();
    const prodId = prod!._id;

    // Create two stores: store_alpha has 10 units, store_beta has 0 units
    await StoreModel.findOneAndUpdate(
      { storeId: 'store_p2_alpha' },
      {
        storeId: 'store_p2_alpha',
        code: 'P2-A',
        name: 'Alpha Hub',
        address: 'Sector 1',
        city: 'Bengaluru',
        state: 'Karnataka',
        lat: 12.9,
        lng: 77.6,
        status: 'active',
      },
      { upsert: true }
    );
    await StoreModel.findOneAndUpdate(
      { storeId: 'store_p2_beta' },
      {
        storeId: 'store_p2_beta',
        code: 'P2-B',
        name: 'Beta Hub',
        address: 'Sector 2',
        city: 'Bengaluru',
        state: 'Karnataka',
        lat: 12.95,
        lng: 77.65,
        status: 'active',
      },
      { upsert: true }
    );

    await InventoryItemModel.findOneAndUpdate(
      { storeId: 'store_p2_alpha', productId: prodId },
      {
        storeId: 'store_p2_alpha',
        productId: prodId,
        supplierId: prod!.merchantId,
        onHand: 10,
        reserved: 0,
      },
      { upsert: true }
    );
    await InventoryItemModel.findOneAndUpdate(
      { storeId: 'store_p2_beta', productId: prodId },
      {
        storeId: 'store_p2_beta',
        productId: prodId,
        supplierId: prod!.merchantId,
        onHand: 0,
        reserved: 0,
      },
      { upsert: true }
    );
    await InventoryService.syncProductAggregateStock(prodId);

    // Ordering from store_p2_beta (which has 0 units) MUST fail even though aggregate stock > 0
    await expect(
      InventoryService.reserveStock(
        customerId,
        new mongoose.Types.ObjectId(),
        [{ productId: prodId, quantity: 2 }],
        'store_p2_beta'
      )
    ).rejects.toThrow(/Insufficient stock/i);

    const betaAfterFail = await InventoryItemModel.findOne({
      storeId: 'store_p2_beta',
      productId: prodId,
    }).lean();
    expect(betaAfterFail?.reserved).toBe(0);

    // Ordering from store_p2_alpha (which has 10 units) MUST succeed atomically
    const alphaRes = await InventoryService.reserveStock(
      customerId,
      new mongoose.Types.ObjectId(),
      [{ productId: prodId, quantity: 2 }],
      'store_p2_alpha'
    );
    expect(alphaRes.status).toBe('ACTIVE');
    const alphaAfterOk = await InventoryItemModel.findOne({
      storeId: 'store_p2_alpha',
      productId: prodId,
    }).lean();
    expect(alphaAfterOk?.reserved).toBe(2);

    // Release test reservation cleanly
    await InventoryService.releaseReservation(alphaRes._id);
  });

  // ── SUP-P1-01: Supplier supplyPricePaise tamper, unapproved checks, float GRN rejection ──
  it('SUP-P1-01: derives supplyPricePaise strictly server-side, checks merchant/product approval, and validates integer GRN quantities', async () => {
    const approvedProd = await ProductModel.findOne({
      merchantId: new mongoose.Types.ObjectId(merchantId),
      approvalStatus: 'APPROVED',
      isActive: true,
    }).lean();
    expect(approvedProd).not.toBeNull();

    const expectedSupplyPrice = approvedProd!.supplyPricePaise ?? approvedProd!.pricePaise;

    // 1. Forged supplyPricePaise in POST /supply/shipments must be ignored
    const createRes = await request(app)
      .post('/api/v1/supply/shipments')
      .set('Authorization', `Bearer ${merchantToken}`)
      .send({
        storeId: 'store_p2_alpha',
        submitImmediately: true,
        items: [
          {
            productId: approvedProd!._id.toString(),
            submittedQty: 5,
            batchNumber: 'BATCH-P2-001',
            supplyPricePaise: 9999999,
          },
        ],
      });

    expect(createRes.status).toBe(201);
    expect(createRes.body.data.items[0].supplyPricePaise).toBe(expectedSupplyPrice);
    expect(createRes.body.data.items[0].supplyPricePaise).not.toBe(9999999);
    const shipmentId = createRes.body.data._id;

    // 2. Float GRN acceptedQty (1.5) must be rejected with 400
    const floatGrn = await request(app)
      .post(`/api/v1/supply/admin/shipments/${shipmentId}/receive`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        lines: [
          {
            productId: approvedProd!._id.toString(),
            receivedQty: 5,
            acceptedQty: 1.5,
          },
        ],
      });
    expect(floatGrn.status).toBe(400);

    // 3. Temporarily mark merchant PENDING -> updateOrSendShipment must reject with 403
    await MerchantModel.updateOne({ _id: merchantId }, { status: 'PENDING_APPROVAL' });
    const unapprovedUpdate = await request(app)
      .patch(`/api/v1/supply/shipments/${shipmentId}`)
      .set('Authorization', `Bearer ${merchantToken}`)
      .send({ notes: 'Sneaky edit while unapproved' });
    await MerchantModel.updateOne({ _id: merchantId }, { status: 'APPROVED' });
    expect(unapprovedUpdate.status).toBe(403);
  });

  // ── DB-P2-02: Schema Indexes & Concurrent Daily Token Uniqueness ──
  it('DB-P2-02: enforces required schema indexes and atomic unique daily token generation', async () => {
    const userIndexes = UserModel.schema.indexes();
    expect(userIndexes.some(([k, o]) => 'phone' in k && (o as any)?.unique === true)).toBe(true);

    const addrIndexes = AddressModel.schema.indexes();
    expect(
      addrIndexes.some(
        ([k, o]) =>
          'userId' in k &&
          'isDefault' in k &&
          (o as any)?.unique === true &&
          (o as any)?.partialFilterExpression?.isDefault === true
      )
    ).toBe(true);

    const payIndexes = PaymentModel.schema.indexes();
    expect(
      payIndexes.some(([k, o]) => 'gatewayPaymentId' in k && (o as any)?.unique === true)
    ).toBe(true);

    const outboxIndexes = OutboxEventModel.schema.indexes();
    expect(outboxIndexes.some(([k]) => 'roomType' in k && 'roomKey' in k && 'createdAt' in k)).toBe(
      true
    );

    const orderIndexes = OrderModel.schema.indexes();
    expect(orderIndexes.some(([k]) => 'storeId' in k && 'tokenNumber' in k)).toBe(true);

    const topupIndexes = WalletTopupIntentModel.schema.indexes();
    const rawTopupExpires = topupIndexes.find(
      ([k, o]) =>
        'expiresAt' in k &&
        typeof ((o as any)?.expireAfterSeconds ?? (o as any)?.expires) === 'number' &&
        !(o as any)?.partialFilterExpression
    );
    expect(rawTopupExpires).toBeUndefined();

    // Concurrent generateDailyTokenNumber calls must NEVER produce duplicate tokens
    const tokens = await Promise.all(
      Array.from({ length: 10 }, () => OrderService.generateDailyTokenNumber('store_p2_alpha'))
    );
    expect(new Set(tokens).size).toBe(10);

    // Idempotent Phase 2 index & cleanup migration runs cleanly twice
    const mig1 = await runPhase2IndexMigration();
    const mig2 = await runPhase2IndexMigration();
    expect(mig1).toBeDefined();
    expect(mig2.droppedLegacyReservationTtl).toBe(false);
    expect(mig2.droppedLegacyTopupTtl).toBe(false);
  });
});
