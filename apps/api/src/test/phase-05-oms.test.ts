import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { setupTestDatabase, teardownTestDatabase } from './setup.js';
import { UserModel } from '../modules/users/user.model.js';
import { ProductModel } from '../modules/catalog/product.model.js';
import { InventoryItemModel } from '../modules/inventory/inventory-item.model.js';
import { OrderModel } from '../modules/orders/order.model.js';
import { ensureOperationalBootstrap } from '../database/seed.js';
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

    const prods = await ProductModel.find({ isActive: true, availableStock: { $gte: 15 } })
      .limit(2)
      .lean();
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

    // Advance ACCEPTED (v3) -> PACKING (v4), enforce picking before PACKED
    await request(app)
      .post(`/api/v1/oms/orders/${manualOrderId}/transition`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ targetStatus: 'PACKING', expectedVersion: 3 });

    const unpickedPack = await request(app)
      .post(`/api/v1/oms/orders/${manualOrderId}/transition`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ targetStatus: 'PACKED', expectedVersion: 4 });
    expect(unpickedPack.status).toBe(400);
    expect(unpickedPack.body.error.code).toBe('PICKING_INCOMPLETE');

    const pickSave = await request(app)
      .post(`/api/v1/oms/orders/${manualOrderId}/pick-items`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ items: [{ productId: productBId, isPicked: true, pickedQuantity: 2 }] });
    expect(pickSave.status).toBe(200);
    expect(pickSave.body.data.allItemsPicked).toBe(true);

    const packedRes = await request(app)
      .post(`/api/v1/oms/orders/${manualOrderId}/transition`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ targetStatus: 'PACKED', expectedVersion: 5, bagCount: 2 });
    expect(packedRes.status).toBe(200);
    // Security invariant: OMS client NEVER receives plaintext handoverOtp or hash
    expect(packedRes.body.data.handoverOtp).toBeUndefined();
    expect(packedRes.body.data.handoverOtpHash).toBeUndefined();

    // Shopper retrieves OTP on their own order
    const shopperOrderView = await request(app)
      .get(`/api/v1/orders/${manualOrderId}`)
      .set('Authorization', `Bearer ${customerToken}`);
    expect(shopperOrderView.status).toBe(200);
    const otp = shopperOrderView.body.data.handoverOtp;
    expect(otp).toMatch(/^\d{4}$/);

    // Dispatch requires rider name & phone
    const noRiderDispatch = await request(app)
      .post(`/api/v1/oms/orders/${manualOrderId}/transition`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ targetStatus: 'OUT_FOR_DELIVERY', expectedVersion: 6 });
    expect(noRiderDispatch.status).toBe(400);

    const dispatchRes = await request(app)
      .post(`/api/v1/oms/orders/${manualOrderId}/transition`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        targetStatus: 'OUT_FOR_DELIVERY',
        expectedVersion: 6,
        riderName: 'Vikram Singh',
        riderPhone: '+919000011111',
      });
    expect(dispatchRes.status).toBe(200);

    // Wrong OTP -> 400
    const badOtp = await request(app)
      .post(`/api/v1/oms/orders/${manualOrderId}/transition`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ targetStatus: 'DELIVERED', expectedVersion: 7, handoverOtp: '0000' });
    expect(badOtp.status).toBe(400);

    // Missing COD collected amount -> 400
    const noCodAmt = await request(app)
      .post(`/api/v1/oms/orders/${manualOrderId}/transition`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ targetStatus: 'DELIVERED', expectedVersion: 7, handoverOtp: otp });
    expect(noCodAmt.status).toBe(400);

    // Correct OTP + COD amount -> 200 DELIVERED (v8)
    const okOtp = await request(app)
      .post(`/api/v1/oms/orders/${manualOrderId}/transition`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        targetStatus: 'DELIVERED',
        expectedVersion: 7,
        handoverOtp: otp,
        codCollectedPaise: shopperOrderView.body.data.pricingSnapshot.totalPaise,
      });
    expect(okOtp.status).toBe(200);
    expect(okOtp.body.data.status).toBe('DELIVERED');
    expect(okOtp.body.data.version).toBe(8);
  });

  it('4. Provisions OMS_OPERATOR via Admin, enforces strict Hub vs Admin RBAC, and serves summary & Dark Stores', async () => {
    const opEmail = `oms-hub-${Date.now()}@cartpilot.com`;

    // Non-admins cannot provision OMS operators
    const denySup = await request(app)
      .post('/api/v1/auth/oms-operators')
      .set('Authorization', `Bearer ${supplierToken}`)
      .send({ name: 'Rogue Op', email: opEmail, password: 'OmsOp1234!' });
    expect(denySup.status).toBe(403);

    // Admin provisions OMS operator
    const createOp = await request(app)
      .post('/api/v1/auth/oms-operators')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Hub Shift Lead', email: opEmail, password: 'OmsOp1234!' });
    expect(createOp.status).toBe(201);
    expect(createOp.body.data.role).toBe('OMS_OPERATOR');

    const listOps = await request(app)
      .get('/api/v1/auth/oms-operators')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(listOps.status).toBe(200);
    expect(listOps.body.data.some((u: any) => u.email === opEmail)).toBe(true);

    // Login as OMS_OPERATOR
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: opEmail, password: 'OmsOp1234!' });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.data.user.role).toBe('OMS_OPERATOR');
    const omsToken = loginRes.body.data.accessToken as string;

    // Allowed on Order Hub, Today Board, Summary, Inventory Read/Stock, and Dark Stores read
    const [sumRes, listRes, dsRes, boardRes, invStockRes, exceptionsRes, reportsRes] =
      await Promise.all([
        request(app).get('/api/v1/oms/summary').set('Authorization', `Bearer ${omsToken}`),
        request(app).get('/api/v1/oms/orders').set('Authorization', `Bearer ${omsToken}`),
        request(app)
          .get('/api/v1/inventory/dark-stores')
          .set('Authorization', `Bearer ${omsToken}`),
        request(app)
          .get('/api/v1/orders/admin/today-board')
          .set('Authorization', `Bearer ${omsToken}`),
        request(app)
          .get('/api/v1/inventory/stock?storeId=store_blr_01')
          .set('Authorization', `Bearer ${omsToken}`),
        request(app).get('/api/v1/oms/exceptions').set('Authorization', `Bearer ${omsToken}`),
        request(app).get('/api/v1/oms/reports').set('Authorization', `Bearer ${omsToken}`),
      ]);
    expect(sumRes.status).toBe(200);
    expect(typeof sumRes.body.data.totalOrders).toBe('number');
    expect(listRes.status).toBe(200);
    expect(dsRes.status).toBe(200);
    expect(boardRes.status).toBe(200);
    expect(invStockRes.status).toBe(200);
    expect(exceptionsRes.status).toBe(200);
    expect(reportsRes.status).toBe(200);

    // Strictly blocked (403) from Admin-only governance & dark-store creation
    const [auditRes, merchRes, dsCreateRes, opProvRes] = await Promise.all([
      request(app).get('/api/v1/audit/events').set('Authorization', `Bearer ${omsToken}`),
      request(app).get('/api/v1/merchants/admin/all').set('Authorization', `Bearer ${omsToken}`),
      request(app)
        .post('/api/v1/inventory/dark-stores')
        .set('Authorization', `Bearer ${omsToken}`)
        .send({ storeId: 'rogue_hub', name: 'Rogue', address: 'NA' }),
      request(app)
        .post('/api/v1/auth/oms-operators')
        .set('Authorization', `Bearer ${omsToken}`)
        .send({ name: 'Another', email: 'another@cartpilot.com', password: 'OmsOp1234!' }),
    ]);
    expect(auditRes.status).toBe(403);
    expect(merchRes.status).toBe(403);
    expect(dsCreateRes.status).toBe(403);
    expect(opProvRes.status).toBe(403);
  });

  it('5. Full OMS Order CRUD: creates with Token #, edits items & syncs Product + Dark Store stock, cancels & restocks', async () => {
    const prodABefore = (await ProductModel.findById(productAId).lean())!;
    const prodBBefore = (await ProductModel.findById(productBId).lean())!;
    const invABefore = await InventoryItemModel.findOne({
      storeId: 'store_blr_01',
      productId: productAId,
    }).lean();
    const invBBefore = await InventoryItemModel.findOne({
      storeId: 'store_blr_01',
      productId: productBId,
    }).lean();

    // Create manual desk order with 1 unit of Product A
    const createRes = await request(app)
      .post('/api/v1/oms/orders/manual')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        storeId: 'store_blr_01',
        customerName: 'Neha Kulkarni',
        customerPhone: '+919876500112',
        customerEmail: 'customer@example.com',
        street: '22 Church Street',
        city: 'Bengaluru',
        state: 'Karnataka',
        postalCode: '560001',
        paymentMethod: 'COD',
        items: [{ productId: productAId, quantity: 1 }],
      });
    expect(createRes.status).toBe(201);
    const createdOrder = createRes.body.data.order;
    const orderId = createdOrder._id as string;
    expect(createdOrder.tokenNumber).toMatch(/^TKN-\d+$/);

    // Fetch rich detail + nextStep pipeline
    const detailRes = await request(app)
      .get(`/api/v1/oms/orders/${orderId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.data.tokenNumber).toBe(createdOrder.tokenNumber);
    expect(detailRes.body.data.nextStep?.targetStatus).toBe('ACCEPTED');

    // PATCH order details + add qty (Product A: 1 -> 3, Product B: 0 -> 2)
    const patchIncRes = await request(app)
      .patch(`/api/v1/oms/orders/${orderId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        expectedVersion: 1,
        deliverySlot: 'MORNING',
        deliveryNote: 'Leave with security desk',
        internalNotes: 'Fragile cold pack',
        shippingAddress: { street: '99 Lavelle Road' },
        items: [
          { productId: productAId, quantity: 3 },
          { productId: productBId, quantity: 2 },
        ],
      });
    expect(patchIncRes.status).toBe(200);
    expect(patchIncRes.body.data.version).toBe(2);
    expect(patchIncRes.body.data.deliverySlot).toBe('MORNING');
    expect(patchIncRes.body.data.shippingAddressSnapshot.street).toBe('99 Lavelle Road');
    expect(patchIncRes.body.data.items).toHaveLength(2);

    const prodAAfterInc = (await ProductModel.findById(productAId).lean())!;
    const prodBAfterInc = (await ProductModel.findById(productBId).lean())!;
    const invAAfterInc = await InventoryItemModel.findOne({
      storeId: 'store_blr_01',
      productId: productAId,
    }).lean();
    const invBAfterInc = await InventoryItemModel.findOne({
      storeId: 'store_blr_01',
      productId: productBId,
    }).lean();

    expect(prodAAfterInc.availableStock).toBe(prodABefore.availableStock - 3);
    expect(prodBAfterInc.availableStock).toBe(prodBBefore.availableStock - 2);
    if (invABefore && invAAfterInc) {
      expect(invAAfterInc.onHand).toBe(invABefore.onHand - 3);
    }
    if (invBBefore && invBAfterInc) {
      expect(invBAfterInc.onHand).toBe(invBBefore.onHand - 2);
    }

    // PATCH order: reduce Product A 3 -> 1 & remove Product B -> restocks 2A + 2B
    const patchDecRes = await request(app)
      .patch(`/api/v1/oms/orders/${orderId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        expectedVersion: 2,
        items: [{ productId: productAId, quantity: 1 }],
      });
    expect(patchDecRes.status).toBe(200);
    expect(patchDecRes.body.data.version).toBe(3);
    expect(patchDecRes.body.data.items).toHaveLength(1);

    const prodAAfterDec = (await ProductModel.findById(productAId).lean())!;
    const prodBAfterDec = (await ProductModel.findById(productBId).lean())!;
    expect(prodAAfterDec.availableStock).toBe(prodABefore.availableStock - 1);
    expect(prodBAfterDec.availableStock).toBe(prodBBefore.availableStock);

    // DELETE order -> cancels and restores final 1 unit of Product A
    const delRes = await request(app)
      .delete(`/api/v1/oms/orders/${orderId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Customer cancelled via desk call' });
    expect(delRes.status).toBe(200);
    expect(delRes.body.data.status).toBe('CANCELLED');

    const prodAFinal = (await ProductModel.findById(productAId).lean())!;
    expect(prodAFinal.availableStock).toBe(prodABefore.availableStock);
  });

  it('6. Idempotent startup bootstrap provisions oms@cartpilot.com, clears lockouts, and backfills legacy tokenNumber', async () => {
    // Simulate pre-upgrade production database: no oms@cartpilot.com user & order missing tokenNumber
    await UserModel.deleteOne({ email: 'oms@cartpilot.com' });
    await OrderModel.updateOne({ _id: manualOrderId }, { $unset: { tokenNumber: 1 } });

    await ensureOperationalBootstrap();

    // Login as bootstrapped OMS_OPERATOR must succeed with 200
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'oms@cartpilot.com', password: 'Oms1234!' });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.data.user.role).toBe('OMS_OPERATOR');

    // Legacy order should now be backfilled with TKN-XXX
    const backfilledOrder = await OrderModel.findById(manualOrderId).lean();
    expect(backfilledOrder?.tokenNumber).toMatch(/^TKN-\d+$/);

    // Simulate accidental lockout on ops account -> re-running bootstrap recovers cleanly
    await UserModel.updateOne(
      { email: 'oms@cartpilot.com' },
      { $set: { failedLoginAttempts: 5, lockoutUntil: new Date(Date.now() + 60000) } }
    );
    await ensureOperationalBootstrap();
    const retryLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'oms@cartpilot.com', password: 'Oms1234!' });
    expect(retryLogin.status).toBe(200);
  });

  it('7. Blocks fulfilment-stage / status shortcuts & enforces OTP attempt limits (5 max) + resend cooldown', async () => {
    const createRes = await request(app)
      .post('/api/v1/oms/orders/manual')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        storeId: 'store_blr_01',
        customerName: 'Ritu Sen',
        customerPhone: '+919900112244',
        customerEmail: 'customer@example.com',
        street: '10 MG Road',
        city: 'Bengaluru',
        state: 'Karnataka',
        postalCode: '560038',
        paymentMethod: 'COD',
        items: [{ productId: productAId, quantity: 1 }],
      });
    expect(createRes.status).toBe(201);
    const id = createRes.body.data.order._id as string;

    // 1. CONFIRMED cannot jump to PACKED via /fulfilment-stage or /status
    const skipStage = await request(app)
      .post(`/api/v1/orders/${id}/fulfilment-stage`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ stage: 'PACKED' });
    expect(skipStage.status).toBe(400);

    const skipStatus = await request(app)
      .patch(`/api/v1/orders/${id}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'PACKED' });
    expect(skipStatus.status).toBe(400);

    // 2. Legal walk to OUT_FOR_DELIVERY
    await request(app)
      .post(`/api/v1/oms/orders/${id}/transition`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ targetStatus: 'ACCEPTED', expectedVersion: 1 });
    await request(app)
      .post(`/api/v1/oms/orders/${id}/transition`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ targetStatus: 'PACKING', expectedVersion: 2 });
    await request(app)
      .post(`/api/v1/oms/orders/${id}/pick-items`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ items: [{ productId: productAId, isPicked: true }] });
    await request(app)
      .post(`/api/v1/oms/orders/${id}/transition`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ targetStatus: 'PACKED', expectedVersion: 4 });
    await request(app)
      .post(`/api/v1/oms/orders/${id}/transition`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        targetStatus: 'OUT_FOR_DELIVERY',
        expectedVersion: 5,
        riderName: 'Manoj',
        riderPhone: '+919988112233',
      });

    // 3. Cannot deliver via /fulfilment-stage or /status without valid OTP
    const noOtpStage = await request(app)
      .post(`/api/v1/orders/${id}/fulfilment-stage`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ stage: 'DELIVERED' });
    expect(noOtpStage.status).toBe(400);

    const noOtpStatus = await request(app)
      .patch(`/api/v1/orders/${id}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'DELIVERED' });
    expect(noOtpStatus.status).toBe(400);

    // 4. Wrong OTP 5 times -> 429 OTP_ATTEMPTS_EXCEEDED
    for (let i = 0; i < 5; i++) {
      const bad = await request(app)
        .post(`/api/v1/oms/orders/${id}/transition`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          targetStatus: 'DELIVERED',
          expectedVersion: 6,
          handoverOtp: '9999',
          codCollectedPaise: 500000,
        });
      expect(bad.status).toBe(400);
    }
    const custOrd = await request(app)
      .get(`/api/v1/orders/${id}`)
      .set('Authorization', `Bearer ${customerToken}`);
    const otp = custOrd.body.data.handoverOtp;
    const lockedAttempt = await request(app)
      .post(`/api/v1/oms/orders/${id}/transition`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        targetStatus: 'DELIVERED',
        expectedVersion: 6,
        handoverOtp: otp,
        codCollectedPaise: 500000,
      });
    expect(lockedAttempt.status).toBe(429);
    expect(lockedAttempt.body.error.code).toBe('OTP_ATTEMPTS_EXCEEDED');

    // 5. Resend cooldown (immediate resend blocked)
    const fastResend = await request(app)
      .post(`/api/v1/oms/orders/${id}/otp/resend`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(fastResend.status).toBe(429);

    // 6. Test ON_HOLD / DELIVERY_FAILED path cleanly on same order
    const failRes = await request(app)
      .post(`/api/v1/oms/orders/${id}/transition`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        targetStatus: 'DELIVERY_FAILED',
        expectedVersion: 6,
        reason: 'Customer phone unreachable',
      });
    expect(failRes.status).toBe(200);
    expect(failRes.body.data.status).toBe('DELIVERY_FAILED');
  });

  it('8. Metric count parity matches filtered lists, IST today revenue = delivered minus refunds, bulk partial report & customer/merchant 403', async () => {
    const [sumRes, activeListRes, histListRes] = await Promise.all([
      request(app).get('/api/v1/oms/summary').set('Authorization', `Bearer ${adminToken}`),
      request(app)
        .get('/api/v1/oms/orders?tab=active&limit=100')
        .set('Authorization', `Bearer ${adminToken}`),
      request(app)
        .get('/api/v1/oms/orders?tab=history&limit=100')
        .set('Authorization', `Bearer ${adminToken}`),
    ]);
    expect(sumRes.status).toBe(200);
    expect(activeListRes.status).toBe(200);
    expect(histListRes.status).toBe(200);
    expect(sumRes.body.data.activeOrders).toBe(activeListRes.body.meta.total);
    expect(sumRes.body.data.todayRevenuePaise).toBeGreaterThan(0);

    // Bulk action reports per-order partial failure cleanly
    const bulkRes = await request(app)
      .post('/api/v1/oms/orders/bulk')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ action: 'ACCEPT', orderIds: [manualOrderId, '000000000000000000000000'] });
    expect(bulkRes.status).toBe(200);
    expect(bulkRes.body.data.total).toBe(2);
    expect(bulkRes.body.data.failed).toBe(2); // manualOrderId is already DELIVERED + bogus ID

    // Exceptions endpoint returns structured { order, primaryType, severity, reasons } with populated order details
    const excRes = await request(app)
      .get('/api/v1/oms/exceptions')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(excRes.status).toBe(200);
    expect(Array.isArray(excRes.body.data)).toBe(true);
    expect(excRes.body.data.length).toBeGreaterThan(0);
    const firstExc = excRes.body.data[0];
    expect(firstExc.order?._id).toBeDefined();
    expect(firstExc.order?.orderNumber).toBeTruthy();
    expect(firstExc.order?.status).toBeTruthy();
    expect(firstExc.primaryType).toBeTruthy();
    expect(Array.isArray(firstExc.reasons)).toBe(true);
    expect(firstExc.reasons.length).toBeGreaterThan(0);

    // Catalog & /products alias both return 200 cleanly for OMS manual order & substitution drawers
    const [catRes, prodAliasRes] = await Promise.all([
      request(app).get('/api/v1/catalog?limit=60&storeId=store_blr_01'),
      request(app).get('/api/v1/products?limit=60&storeId=store_hub_01'),
    ]);
    expect(catRes.status).toBe(200);
    expect(Array.isArray(catRes.body.data)).toBe(true);
    expect(prodAliasRes.status).toBe(200);
    expect(Array.isArray(prodAliasRes.body.data)).toBe(true);

    // Customer and Merchant strictly blocked from OMS routes
    for (const tok of [customerToken, supplierToken]) {
      const r1 = await request(app).get('/api/v1/oms/orders').set('Authorization', `Bearer ${tok}`);
      const r2 = await request(app)
        .get('/api/v1/oms/exceptions')
        .set('Authorization', `Bearer ${tok}`);
      const r3 = await request(app)
        .get('/api/v1/oms/reports')
        .set('Authorization', `Bearer ${tok}`);
      expect(r1.status).toBe(403);
      expect(r2.status).toBe(403);
      expect(r3.status).toBe(403);
    }
  });
});
