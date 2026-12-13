import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { setupTestDatabase, teardownTestDatabase } from './setup.js';
import { UserModel } from '../modules/users/user.model.js';
import { OrderModel } from '../modules/orders/order.model.js';
import { ProductModel } from '../modules/catalog/product.model.js';
import { InventoryItemModel } from '../modules/inventory/inventory-item.model.js';
import { InventoryBatchModel } from '../modules/inventory/inventory-batch.model.js';
import { InventoryLedgerModel } from '../modules/inventory/inventory-ledger.model.js';
import { AuthService } from '../modules/auth/auth.service.js';
import { ToolSandbox } from '../modules/agent/tools/tool-sandbox.js';

describe('Phase 07 — AI Sandbox Extensions: Substitutes, 1-Tap Reorder & Deterministic Ops Intelligence', () => {
  const app = createApp();
  let customerId: string;
  let customerToken: string;
  let adminToken: string;
  let supplierToken: string;
  let sampleProduct: any;

  beforeAll(async () => {
    await setupTestDatabase();

    const cust = await UserModel.findOne({ email: 'customer@example.com' });
    expect(cust).not.toBeNull();
    customerId = cust!._id.toString();
    customerToken = AuthService.generateTokens(cust!).accessToken;

    const adm = await UserModel.findOne({ email: 'admin@example.com' });
    adminToken = AuthService.generateTokens(adm!).accessToken;

    const sup = await UserModel.findOne({ email: 'merchant@freshgrocers.com' });
    supplierToken = AuthService.generateTokens(sup!).accessToken;

    sampleProduct = await ProductModel.findOne({
      isActive: true,
      availableStock: { $gte: 5 },
    }).lean();
    expect(sampleProduct).not.toBeNull();
  }, 60000);

  afterAll(async () => {
    await teardownTestDatabase();
  });

  it('1. AI suggestSubstitutes returns same-category active candidates with requiresConfirmation=true', async () => {
    const { result, error } = await ToolSandbox.executeTool(
      'suggestSubstitutes',
      { productId: sampleProduct._id.toString(), limit: 3 },
      { userId: customerId, currentStepCount: 0 }
    );

    expect(error).toBeUndefined();
    expect(result.requiresConfirmation).toBe(true);
    expect(Array.isArray(result.substitutes)).toBe(true);
    expect(result.substitutes.length).toBeGreaterThanOrEqual(1);
    for (const candidate of result.substitutes) {
      expect(candidate.category).toBe(sampleProduct.category);
      expect(candidate.productId).not.toBe(sampleProduct._id.toString());
      expect(candidate.availableStock).toBeGreaterThan(0);
    }
  });

  it('2. ChatRouterService 0-token 1-tap Reorder returns live stock & prices from customer order history', async () => {
    // Ensure customer has a delivered/confirmed order
    await OrderModel.create({
      orderNumber: `CP-REORD-${Date.now().toString().slice(-4)}`,
      userId: customerId,
      merchantId: sampleProduct.merchantId,
      storeId: 'store_blr_01',
      version: 1,
      status: 'DELIVERED',
      placedAt: new Date(),
      items: [
        {
          productId: sampleProduct._id,
          name: sampleProduct.name,
          category: sampleProduct.category,
          unitPricePaise: sampleProduct.pricePaise,
          quantity: 1,
          subtotalPaise: sampleProduct.pricePaise,
          packageSize: sampleProduct.packageSize,
          packageUnit: sampleProduct.packageUnit,
        },
      ],
      pricingSnapshot: {
        subtotalPaise: sampleProduct.pricePaise,
        deliveryFeePaise: 0,
        taxPaise: 0,
        discountPaise: 0,
        totalPaise: sampleProduct.pricePaise,
      },
      shippingAddressSnapshot: {
        street: 'Test',
        city: 'Bengaluru',
        state: 'KA',
        postalCode: '560103',
      },
    });

    const sessRes = await request(app)
      .post('/api/v1/chat/sessions')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ title: 'Reorder Test' });
    expect(sessRes.status).toBe(201);
    const sessionId = sessRes.body.data._id;

    const msgRes = await request(app)
      .post(`/api/v1/chat/sessions/${sessionId}/messages`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ content: 'Reorder my last order please' });

    expect(msgRes.status).toBe(200);
    expect(msgRes.body.data.agentMessage.cardType).toBe('items');
    expect(msgRes.body.data.agentMessage.cardData.status).toBe('REORDER_SUGGESTION');
    expect(msgRes.body.data.agentMessage.cardData.items.length).toBeGreaterThanOrEqual(1);
  });

  it('3. Admin Ops Intelligence computes deterministic restock velocity & expiry risks (blocked for suppliers)', async () => {
    // Force low stock + near expiry batch + recent SOLD movement cleanly in DB
    await InventoryItemModel.updateOne(
      { storeId: 'store_blr_01', productId: sampleProduct._id },
      { $set: { onHand: 3 } }
    );
    await InventoryBatchModel.create({
      storeId: 'store_blr_01',
      productId: sampleProduct._id,
      supplierId: sampleProduct.merchantId,
      batchNumber: 'INTEL-EXP-01',
      binLocation: 'C1-01',
      expiryDate: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000),
      unitSupplyPricePaise: 4000,
      initialQty: 3,
      qtyRemaining: 3,
      status: 'ACTIVE',
    });
    await InventoryLedgerModel.create({
      storeId: 'store_blr_01',
      productId: sampleProduct._id,
      supplierId: sampleProduct.merchantId,
      type: 'SOLD',
      quantityDelta: -14,
      reservedDelta: 0,
      onHandBefore: 17,
      onHandAfter: 3,
      reservedBefore: 0,
      reservedAfter: 0,
      actorId: 'system',
      actorRole: 'SYSTEM',
      reason: 'Seed velocity for ops intel test',
    });

    const supBlock = await request(app)
      .get('/api/v1/inventory/intelligence')
      .set('Authorization', `Bearer ${supplierToken}`);
    expect(supBlock.status).toBe(403);

    const res = await request(app)
      .get('/api/v1/inventory/intelligence?storeId=store_blr_01')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(200);
    expect(res.body.data.storeId).toBe('store_blr_01');
    expect(res.body.data.summary.totalUnitsSold7d).toBeGreaterThanOrEqual(14);
    expect(res.body.data.summary.batchesExpiringSoonCount).toBeGreaterThanOrEqual(1);
    const rec = res.body.data.restockRecommendations.find(
      (r: any) => r.productId === sampleProduct._id.toString()
    );
    expect(rec).toBeDefined();
    expect(rec.dailyVelocity).toBeGreaterThanOrEqual(2);
    expect(rec.recommendedReorderQty).toBeGreaterThan(0);
  });
});
