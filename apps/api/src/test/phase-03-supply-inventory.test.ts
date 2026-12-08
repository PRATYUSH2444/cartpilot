import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { setupTestDatabase, teardownTestDatabase } from './setup.js';
import { UserModel } from '../modules/users/user.model.js';
import { AuthService } from '../modules/auth/auth.service.js';
import { resetRateLimits } from '../common/middleware/rate-limiter.js';
import { InventoryItemModel } from '../modules/inventory/inventory-item.model.js';
import { InventoryBatchModel } from '../modules/inventory/inventory-batch.model.js';
import { InventoryLedgerModel } from '../modules/inventory/inventory-ledger.model.js';

describe('Phase 03 — Dark Store Supply Chain, Catalog Approvals, GRN & Immutable Inventory Ledger', () => {
  const app = createApp();

  let customerToken: string;
  let supplierToken: string;
  let supplierId: string;
  let adminToken: string;

  let proposedProductId: string;
  let shipmentId: string;
  let expiredShipmentId: string;
  const targetStoreId = 'store_blr_01';

  beforeAll(async () => {
    await setupTestDatabase();
    resetRateLimits();

    const cust = await UserModel.findOne({ email: 'customer@example.com' });
    expect(cust).not.toBeNull();
    customerToken = AuthService.generateTokens(cust!).accessToken;

    const loginSupp = await AuthService.loginUser({
      email: 'merchant@freshgrocers.com',
      password: 'Merchant1234!',
    });
    supplierToken = loginSupp.accessToken;
    supplierId = loginSupp.user.merchantId!;
    expect(supplierId).toBeDefined();

    const loginAdm = await AuthService.loginUser({
      email: 'admin@example.com',
      password: 'Admin1234!',
    });
    adminToken = loginAdm.accessToken;
  }, 60000);

  afterAll(async () => {
    await teardownTestDatabase();
  });

  it('1. Supplier proposes SKU -> starts PENDING with 0 stock and hidden from Shopper catalog', async () => {
    const res = await request(app)
      .post('/api/v1/supply/products')
      .set('Authorization', `Bearer ${supplierToken}`)
      .send({
        name: 'A2 Gir Cow Paneer',
        brand: 'Fresh Greens Farms',
        description: 'Pure farm-fresh A2 paneer',
        category: 'DAIRY_BREAKFAST',
        supplyPricePaise: 7000,
        packageSize: 200,
        packageUnit: 'G',
        shelfLifeDays: 5,
        aliases: ['paneer', 'a2 paneer'],
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.approvalStatus).toBe('PENDING');
    expect(res.body.data.isActive).toBe(false);
    expect(res.body.data.availableStock).toBe(0);
    expect(res.body.data.supplyPricePaise).toBe(7000);
    proposedProductId = res.body.data._id;

    // Must NOT appear in public shopper catalog while PENDING
    const catRes = await request(app).get('/api/v1/catalog?q=Gir%20Cow%20Paneer');
    expect(catRes.status).toBe(200);
    expect(catRes.body.data.some((p: any) => p._id === proposedProductId)).toBe(false);
  });

  it('2. Strictly enforces RBAC: Supplier & Customer cannot access Admin Supply/Inventory APIs', async () => {
    const r1 = await request(app)
      .post(`/api/v1/supply/admin/catalog/${proposedProductId}/review`)
      .set('Authorization', `Bearer ${supplierToken}`)
      .send({ action: 'APPROVE', pricePaise: 9500 });
    expect(r1.status).toBe(403);

    const r2 = await request(app)
      .get('/api/v1/inventory/stock')
      .set('Authorization', `Bearer ${customerToken}`);
    expect(r2.status).toBe(403);

    // Supplier cannot mutate stock directly anymore
    const r3 = await request(app)
      .patch(`/api/v1/merchants/my-store/products/${proposedProductId}/stock`)
      .set('Authorization', `Bearer ${supplierToken}`)
      .send({ adjustment: 50 });
    expect(r3.status).toBe(403);
  });

  it('3. Admin approves SKU & sets live selling price -> appears in Shopper catalog with 0 stock', async () => {
    const res = await request(app)
      .post(`/api/v1/supply/admin/catalog/${proposedProductId}/review`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        action: 'APPROVE',
        pricePaise: 9500,
        mrpPaise: 11000,
        lowStockThreshold: 10,
      });

    expect(res.status).toBe(200);
    expect(res.body.data.approvalStatus).toBe('APPROVED');
    expect(res.body.data.isActive).toBe(true);
    expect(res.body.data.pricePaise).toBe(9500);
    expect(res.body.data.mrpPaise).toBe(11000);

    const catRes = await request(app).get('/api/v1/catalog?q=Gir%20Cow%20Paneer');
    expect(catRes.status).toBe(200);
    const found = catRes.body.data.find((p: any) => p._id === proposedProductId);
    expect(found).toBeDefined();
    expect(found.pricePaise).toBe(9500);
    expect(found.availableStock).toBe(0);
  });

  it('4. Supplier dispatches 50 units -> Dark Store receives 48 accepted + 2 rejected via GRN -> Shopper sees 48', async () => {
    const shipRes = await request(app)
      .post('/api/v1/supply/shipments')
      .set('Authorization', `Bearer ${supplierToken}`)
      .send({
        storeId: targetStoreId,
        submitImmediately: true,
        notes: 'Morning chilled delivery batch',
        items: [
          {
            productId: proposedProductId,
            submittedQty: 50,
            batchNumber: 'BATCH-PAN-001',
            expiryDate: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString(),
          },
        ],
      });

    expect(shipRes.status).toBe(201);
    expect(shipRes.body.data.status).toBe('SENT');
    expect(shipRes.body.data.totalSubmittedUnits).toBe(50);
    shipmentId = shipRes.body.data._id;

    // Verify inTransit updated while SENT
    const invDuringTransit = await InventoryItemModel.findOne({
      storeId: targetStoreId,
      productId: proposedProductId,
    }).lean();
    expect(invDuringTransit?.inTransit).toBe(50);
    expect(invDuringTransit?.onHand).toBe(0);

    // Start receiving
    const startRes = await request(app)
      .post(`/api/v1/supply/admin/shipments/${shipmentId}/start-receiving`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(startRes.status).toBe(200);
    expect(startRes.body.data.status).toBe('RECEIVING');

    // Receive GRN: 48 accepted, 2 rejected
    const grnRes = await request(app)
      .post(`/api/v1/supply/admin/shipments/${shipmentId}/receive`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        notes: '2 packs had torn vacuum seals',
        lines: [
          {
            productId: proposedProductId,
            receivedQty: 50,
            acceptedQty: 48,
            rejectedQty: 2,
            rejectionReason: 'Torn vacuum seal on 2 packs',
            binLocation: 'CHILL-B2',
            batchNumber: 'BATCH-PAN-001',
          },
        ],
      });

    expect(grnRes.status).toBe(200);
    expect(grnRes.body.data.shipment.status).toBe('PARTIALLY_ACCEPTED');
    expect(grnRes.body.data.grn.totalAccepted).toBe(48);
    expect(grnRes.body.data.grn.totalRejected).toBe(2);

    // Verify Shopper Catalog sees 48 units live
    const catRes = await request(app).get('/api/v1/catalog?q=Gir%20Cow%20Paneer');
    const liveProd = catRes.body.data.find((p: any) => p._id === proposedProductId);
    expect(liveProd.availableStock).toBe(48);

    // Verify Supplier Stock Summary shows sent/accepted/rejected/onHand & ZERO order PII
    const supStockRes = await request(app)
      .get('/api/v1/supply/stock')
      .set('Authorization', `Bearer ${supplierToken}`);
    expect(supStockRes.status).toBe(200);
    const row = supStockRes.body.data.find((r: any) => r.productId === proposedProductId);
    expect(row).toBeDefined();
    expect(row.sentQty).toBe(50);
    expect(row.acceptedQty).toBe(48);
    expect(row.rejectedQty).toBe(2);
    expect(row.onHandQty).toBe(48);
    expect(JSON.stringify(row)).not.toContain('customer');
  });

  it('5. Enforces Expiry Sweep & Manual Adjustment validations + Immutable Ledger consistency', async () => {
    // Dispatch an already-expired batch of 10 units and accept it via GRN, then sweep expired
    const expShip = await request(app)
      .post('/api/v1/supply/shipments')
      .set('Authorization', `Bearer ${supplierToken}`)
      .send({
        storeId: targetStoreId,
        submitImmediately: true,
        items: [
          {
            productId: proposedProductId,
            submittedQty: 10,
            batchNumber: 'BATCH-EXPIRED-002',
            expiryDate: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
          },
        ],
      });
    expiredShipmentId = expShip.body.data._id;

    await request(app)
      .post(`/api/v1/supply/admin/shipments/${expiredShipmentId}/receive`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        lines: [
          {
            productId: proposedProductId,
            receivedQty: 10,
            acceptedQty: 10,
            rejectedQty: 0,
            binLocation: 'CHILL-B2',
            batchNumber: 'BATCH-EXPIRED-002',
          },
        ],
      });

    // Sweep expired batches
    const sweepRes = await request(app)
      .post('/api/v1/inventory/batches/sweep-expired')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ storeId: targetStoreId });
    expect(sweepRes.status).toBe(200);
    expect(sweepRes.body.data.expiredBatchCount).toBeGreaterThanOrEqual(1);

    const expBatch = await InventoryBatchModel.findOne({
      batchNumber: 'BATCH-EXPIRED-002',
    }).lean();
    expect(expBatch?.status).toBe('EXPIRED');

    // Manual adjustment without reason -> 400
    const badReason = await request(app)
      .post('/api/v1/inventory/adjust')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        storeId: targetStoreId,
        productId: proposedProductId,
        type: 'ADJUSTED',
        quantityDelta: -3,
        reason: '',
      });
    expect(badReason.status).toBe(400);

    // Manual adjustment making stock negative -> 400
    const negStock = await request(app)
      .post('/api/v1/inventory/adjust')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        storeId: targetStoreId,
        productId: proposedProductId,
        type: 'ADJUSTED',
        quantityDelta: -999,
        reason: 'Invalid negative adjustment test',
      });
    expect(negStock.status).toBe(400);

    // Valid manual adjustment -3
    const validAdj = await request(app)
      .post('/api/v1/inventory/adjust')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        storeId: targetStoreId,
        productId: proposedProductId,
        type: 'DAMAGED',
        quantityDelta: -3,
        reason: 'Cold chain door left ajar damaged 3 packs',
      });
    expect(validAdj.status).toBe(200);
    expect(validAdj.body.data.availableStock).toBe(45);

    // Immutable ledger sum(quantityDelta) MUST equal current onHand (45)
    const ledgerEntries = await InventoryLedgerModel.find({
      storeId: targetStoreId,
      productId: proposedProductId,
    }).lean();
    const ledgerSum = ledgerEntries.reduce((sum, e) => sum + (e.quantityDelta || 0), 0);
    const invItem = await InventoryItemModel.findOne({
      storeId: targetStoreId,
      productId: proposedProductId,
    }).lean();
    expect(ledgerSum).toBe(invItem?.onHand);
    expect(invItem?.onHand).toBe(45);
  });

  it('6. Computes Supplier Consignment Statement from sold movements & Admin Payouts', async () => {
    // Record a SOLD ledger movement of 5 units (supply rate = 7000 paise -> 35000 earned)
    await InventoryLedgerModel.create({
      storeId: targetStoreId,
      productId: proposedProductId,
      supplierId,
      batchNumber: 'BATCH-PAN-001',
      type: 'SOLD',
      quantityDelta: -5,
      reservedDelta: -5,
      onHandBefore: 45,
      onHandAfter: 40,
      reservedBefore: 5,
      reservedAfter: 0,
      unitSupplyPricePaise: 7000,
      actorId: 'system_order_test',
      actorRole: 'SYSTEM',
      reason: 'Order fulfillment consumption',
      referenceType: 'ORDER',
      referenceId: 'test-order-1',
    });

    const stmtRes = await request(app)
      .get('/api/v1/supply/statement')
      .set('Authorization', `Bearer ${supplierToken}`);
    expect(stmtRes.status).toBe(200);
    expect(stmtRes.body.data.commercialModel).toBe('CONSIGNMENT');
    expect(stmtRes.body.data.summary.earnedSoldPaise).toBeGreaterThanOrEqual(35000);
    expect(stmtRes.body.data.summary.amountOwedPaise).toBeGreaterThanOrEqual(35000);

    // Admin records a ₹200 payout (20000 paise)
    const payRes = await request(app)
      .post('/api/v1/supply/admin/payouts')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        supplierId,
        amountPaise: 20000,
        referenceNumber: 'UTR-CONS-001',
        periodLabel: 'Phase 3 Settlement Cycle',
      });
    expect(payRes.status).toBe(201);

    const stmtAfterRes = await request(app)
      .get('/api/v1/supply/statement')
      .set('Authorization', `Bearer ${supplierToken}`);
    expect(stmtAfterRes.body.data.summary.totalPaidPaise).toBeGreaterThanOrEqual(20000);
  });
});
