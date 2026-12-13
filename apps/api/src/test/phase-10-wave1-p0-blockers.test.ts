import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { createApp } from '../app.js';
import { validateEnvConfig } from '../config/env.config.js';
import { setupTestDatabase, teardownTestDatabase } from './setup.js';
import { UserModel } from '../modules/users/user.model.js';
import { MerchantUserModel } from '../modules/merchants/merchant-user.model.js';
import { AuthService } from '../modules/auth/auth.service.js';
import { ProductModel } from '../modules/catalog/product.model.js';
import { OrderModel } from '../modules/orders/order.model.js';
import { PaymentModel } from '../modules/payments/payment.model.js';
import { SupplyShipmentModel } from '../modules/supply/supply-shipment.model.js';
import { InventoryService } from '../modules/inventory/inventory.service.js';
import { InventoryItemModel } from '../modules/inventory/inventory-item.model.js';
import { WalletService } from '../modules/wallet/wallet.service.js';
import { PaymentService } from '../modules/payments/payment.service.js';
import { OrderService } from '../modules/orders/order.service.js';
import { OmsService } from '../modules/oms/oms.service.js';
import { CheckoutService } from '../modules/checkout/checkout.service.js';
import { MandateModel } from '../modules/mandates/mandate.model.js';
import { mandateService } from '../modules/mandates/mandate.service.js';
import { paymentGateway } from '../modules/payments/razorpay.gateway.js';
import { AddressModel } from '../modules/users/address.model.js';
import { CartService } from '../modules/cart/cart.service.js';
import { ServiceAreaModel } from '../modules/location/models.js';
import { resetRateLimits } from '../common/middleware/rate-limiter.js';

describe('Wave 1 (P0) — Env Coercion, Contracts, Substitutions, Supply Lock & Financial Atomicity', () => {
  const app = createApp();
  let customerId: string;
  let adminId: string;
  let merchantId: string;
  let merchantToken: string;
  let omsToken: string;
  let defaultStoreId: string;
  let defaultPincode: string;

  beforeAll(async () => {
    await setupTestDatabase();
  });

  afterAll(async () => {
    await teardownTestDatabase();
  });

  beforeEach(async () => {
    vi.restoreAllMocks();
    await resetRateLimits();

    const customer = await UserModel.findOne({ email: 'customer@example.com' });
    const admin = await UserModel.findOne({ role: 'ADMIN' });
    const merchant = await UserModel.findOne({ role: 'MERCHANT' });
    const omsOp = await UserModel.findOne({ role: 'OMS_OPERATOR' });
    const mLink = await MerchantUserModel.findOne({ userId: merchant!._id });

    customerId = customer!._id.toString();
    merchantId = mLink!.merchantId.toString();
    adminId = admin!._id.toString();

    merchantToken = AuthService.generateAccessToken(merchant!, merchantId, true);
    omsToken = AuthService.generateAccessToken(omsOp!);

    defaultStoreId = await InventoryService.getOrResolveDefaultStoreId();
    const area = await ServiceAreaModel.findOne({ status: 'active' }).lean();
    defaultPincode = area?.pincode || '560103';
  });

  it('W1-1: parses env booleans strictly ("false" -> false, not true via Boolean("false"))', () => {
    const parsed = validateEnvConfig({
      NODE_ENV: 'production',
      JWT_ACCESS_SECRET: 'a_very_secure_random_access_secret_key_32chars',
      JWT_REFRESH_SECRET: 'a_very_secure_random_refresh_secret_key_32chars',
      MONGODB_URI: 'mongodb+srv://user:pass@cluster.mongodb.net/prod',
      CORS_ORIGIN: 'https://cartpilot.app',
      RAZORPAY_KEY_ID: 'rzp_live_real123456',
      RAZORPAY_KEY_SECRET: 'real_secret_value_123',
      RAZORPAY_WEBHOOK_SECRET: 'real_webhook_secret_123',
      GEMINI_API_KEY: 'AIzaRealKeyValue12345',
      FEATURE_EMAIL_VERIFICATION: 'false',
      ALLOW_DEV_OTP: 'false',
      USE_IN_MEMORY_DB: 'false',
    });

    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.FEATURE_EMAIL_VERIFICATION).toBe(false);
      expect(parsed.data.ALLOW_DEV_OTP).toBe(false);
      expect(parsed.data.USE_IN_MEMORY_DB).toBe(false);
    }

    const bad = validateEnvConfig({ ALLOW_DEV_OTP: 'not_a_boolean' });
    expect(bad.success).toBe(false);
  });

  it('W1-2 & W1-5: rejects malformed inventory/GRN payloads with 400 and prevents merchants from mutating APPROVED SKU price/identity', async () => {
    const sku = await ProductModel.findOne({
      merchantId: new mongoose.Types.ObjectId(merchantId),
      approvalStatus: 'APPROVED',
    });
    expect(sku).toBeTruthy();

    // Missing quantityDelta must 400 (never NaN 500)
    const badAdjust = await request(app)
      .post('/api/v1/inventory/adjust')
      .set('Authorization', `Bearer ${omsToken}`)
      .send({
        storeId: defaultStoreId,
        productId: sku!._id.toString(),
        delta: 5,
        reason: 'legacy broken shape',
      });
    expect(badAdjust.status).toBe(400);

    // Valid adjust succeeds
    const goodAdjust = await request(app)
      .post('/api/v1/inventory/adjust')
      .set('Authorization', `Bearer ${omsToken}`)
      .send({
        storeId: defaultStoreId,
        productId: sku!._id.toString(),
        type: 'ADJUSTED',
        quantityDelta: 2,
        reason: 'Cycle count add',
      });
    expect(goodAdjust.status).toBe(200);

    // Malformed GRN payload returns 400
    const shipment = await SupplyShipmentModel.create({
      shipmentNumber: `SHP-W1-${Date.now()}`,
      supplierId: new mongoose.Types.ObjectId(merchantId),
      storeId: defaultStoreId,
      status: 'SENT',
      totalSubmittedUnits: 5,
      totalSubmittedValuePaise: sku!.pricePaise * 5,
      createdBy: merchantId,
      items: [
        {
          productId: sku!._id,
          productName: sku!.name,
          packLabel: `${sku!.packageSize} ${sku!.packageUnit}`,
          batchNumber: 'BATCH-W1-001',
          submittedQty: 5,
          supplyPricePaise: sku!.pricePaise,
        },
      ],
    });
    const badGrn = await request(app)
      .post(`/api/v1/supply/admin/shipments/${shipment._id}/receive`)
      .set('Authorization', `Bearer ${omsToken}`)
      .send({ receivedItems: [{ productId: sku!._id.toString(), receivedQuantity: 5 }] });
    expect(badGrn.status).toBe(400);

    // Valid GRN succeeds
    const goodGrn = await request(app)
      .post(`/api/v1/supply/admin/shipments/${shipment._id}/receive`)
      .set('Authorization', `Bearer ${omsToken}`)
      .send({ lines: [{ productId: sku!._id.toString(), receivedQty: 5, acceptedQty: 5 }] });
    expect(goodGrn.status).toBe(200);

    // Merchant cannot raise price or rename already APPROVED SKU
    const approvedMutate = await request(app)
      .patch(`/api/v1/supply/products/${sku!._id}`)
      .set('Authorization', `Bearer ${merchantToken}`)
      .send({ supplyPricePaise: 999999, name: 'Tampered Expensive Name' });
    expect(approvedMutate.status).toBe(400);
  });

  it('W1-3: keeps substitution packable, prevents concurrent double-approve refund, charges upward delta, and avoids short-pick refund collision', async () => {
    const prods = await ProductModel.find({ isActive: true, approvalStatus: 'APPROVED' }).limit(3);
    expect(prods.length).toBe(3);
    const [p1, p2, pSub] = prods as [any, any, any];

    // Ensure stock at store
    for (const p of [p1, p2, pSub]) {
      await InventoryItemModel.findOneAndUpdate(
        { storeId: defaultStoreId, productId: p._id },
        { $set: { onHand: 50, reserved: 0, damaged: 0, expired: 0 } },
        { upsert: true }
      );
      await ProductModel.updateOne({ _id: p._id }, { $set: { availableStock: 50 } });
    }

    // Make p1 and p2 equal unit price (>=30000 so 2/3/4 units stay >=₹500 free delivery threshold -> equal diffPaise per unit), and pSub higher price
    const origPrice = 30000;
    const higherPrice = 38000;
    await ProductModel.updateOne({ _id: p1._id }, { $set: { pricePaise: origPrice } });
    await ProductModel.updateOne({ _id: p2._id }, { $set: { pricePaise: origPrice } });
    await ProductModel.updateOne({ _id: pSub._id }, { $set: { pricePaise: higherPrice } });

    await WalletService.adminAdjust(adminId, customerId, 200000, 'CREDIT', 'Wave 1 test topup');
    const walletBefore = (await WalletService.getOrCreateWallet(customerId)).wallet.balancePaise;

    const initTax = Math.round(origPrice * 4 * 0.05);
    const order = await OrderModel.create({
      orderNumber: `CP-W1-SUB-${Date.now()}`,
      userId: new mongoose.Types.ObjectId(customerId),
      merchantId: new mongoose.Types.ObjectId(merchantId),
      storeId: defaultStoreId,
      status: 'PACKING',
      paymentMethod: 'WALLET',
      version: 1,
      items: [
        {
          productId: p1._id,
          merchantId: p1.merchantId,
          name: p1.name,
          category: p1.category,
          unitPricePaise: origPrice,
          quantity: 2,
          subtotalPaise: origPrice * 2,
          packageSize: p1.packageSize || 1,
          packageUnit: p1.packageUnit || 'pcs',
          isPicked: true,
          itemStatus: 'PACKED',
        },
        {
          productId: p2._id,
          merchantId: p2.merchantId,
          name: p2.name,
          category: p2.category,
          unitPricePaise: origPrice,
          quantity: 2,
          subtotalPaise: origPrice * 2,
          packageSize: p2.packageSize || 1,
          packageUnit: p2.packageUnit || 'pcs',
          isPicked: false,
          itemStatus: 'PENDING_PROCUREMENT',
        },
      ],
      pricingSnapshot: {
        subtotalPaise: origPrice * 4,
        deliveryFeePaise: 0,
        platformFeePaise: 0,
        taxPaise: initTax,
        discountPaise: 0,
        totalPaise: origPrice * 4 + initTax,
      },
      deliveryAddress: 'Test Address',
      shippingAddressSnapshot: {
        fullName: 'Test',
        phone: '+919999999999',
        street: '123 St',
        city: 'Bengaluru',
        state: 'KA',
        postalCode: defaultPincode,
      },
    });

    // Two identical-amount short picks (1 unit of p1, then 1 unit of p2 — exact equal diffPaise!) must BOTH refund!
    await OmsService.handleShortPick(order._id.toString(), 'ops1', 'OMS_OPERATOR', {
      productId: p1._id.toString(),
      availableQuantity: 1,
      action: 'PARTIAL_REFUND',
      reason: 'Short p1 by 1',
    });
    const afterOneShort = (await WalletService.getOrCreateWallet(customerId)).wallet.balancePaise;
    const expectedOneUnitRefund = Math.round(origPrice * 1.05);
    expect(afterOneShort).toBe(walletBefore + expectedOneUnitRefund);

    await OmsService.handleShortPick(order._id.toString(), 'ops1', 'OMS_OPERATOR', {
      productId: p2._id.toString(),
      availableQuantity: 1,
      action: 'PARTIAL_REFUND',
      reason: 'Short p2 by 1',
    });
    const afterTwoShorts = (await WalletService.getOrCreateWallet(customerId)).wallet.balancePaise;
    expect(afterTwoShorts).toBe(walletBefore + expectedOneUnitRefund * 2);

    // Propose upward substitution for p2 (orig 5000 -> higher 8000) and fire concurrent approvals
    const subReq = await OmsService.proposeSubstitution(order._id.toString(), 'ops1', {
      originalProductId: p2._id.toString(),
      substituteProductId: pSub._id.toString(),
      substituteQty: 1,
      reason: 'Swap to pSub',
    });
    const reqId = subReq._id.toString();

    const [r1, r2] = await Promise.allSettled([
      OmsService.respondToSubstitution(reqId, customerId, 'APPROVE', 'CUSTOMER'),
      OmsService.respondToSubstitution(reqId, customerId, 'APPROVE', 'CUSTOMER'),
    ]);
    const fulfilled = [r1, r2].filter((r) => r.status === 'fulfilled');
    const rejected = [r1, r2].filter((r) => r.status === 'rejected');
    expect(fulfilled.length).toBe(1);
    expect(rejected.length).toBe(1);

    // Upward delta ((higherPrice - origPrice) * 1.05 incl 5% GST) must be debited once from wallet
    const afterSubWallet = (await WalletService.getOrCreateWallet(customerId)).wallet.balancePaise;
    expect(afterSubWallet).toBe(afterTwoShorts - Math.round((higherPrice - origPrice) * 1.05));

    // Substituted line still enforces picker verification before PACKED; once picked, PACKED succeeds cleanly
    const refreshedOrder = await OrderModel.findById(order._id);
    await OmsService.pickOrderItems(order._id.toString(), 'ops1', 'OMS_OPERATOR', 'Picker 1', [
      { productId: pSub._id.toString(), isPicked: true, pickedQuantity: 1 },
    ]);
    const postPickOrder = await OrderModel.findById(order._id);
    await expect(
      OmsService.transitionOrder(
        order._id.toString(),
        'ops1',
        {
          targetStatus: 'PACKED',
          expectedVersion: postPickOrder!.version || refreshedOrder!.version || 1,
        },
        'OMS_OPERATOR'
      )
    ).resolves.toBeTruthy();
  });

  it('W1-4: enforces atomic cancelOrder, verifyPayment WALLET/COD ordering, and checkout orphan cleanup', async () => {
    const refundSpy = vi.spyOn(paymentGateway, 'initiateRefund').mockResolvedValue({
      id: 'rfnd_test_1',
      paymentId: 'pay_test_1',
      amountPaise: 5000,
      status: 'processed',
    });

    // 1. Concurrent cancelOrder must only initiate ONE refund
    const prod = await ProductModel.findOne({ isActive: true, approvalStatus: 'APPROVED' });
    const sampleItem = {
      productId: prod!._id,
      merchantId: prod!.merchantId,
      name: prod!.name,
      category: prod!.category,
      unitPricePaise: 5000,
      quantity: 1,
      subtotalPaise: 5000,
      packageSize: prod!.packageSize || 1,
      packageUnit: prod!.packageUnit || 'pcs',
    };

    const paidOrder = await OrderModel.create({
      orderNumber: `CP-W1-CAN-${Date.now()}`,
      userId: new mongoose.Types.ObjectId(customerId),
      merchantId: new mongoose.Types.ObjectId(merchantId),
      storeId: defaultStoreId,
      status: 'CONFIRMED',
      paymentMethod: 'RAZORPAY',
      items: [sampleItem],
      pricingSnapshot: {
        subtotalPaise: 5000,
        deliveryFeePaise: 0,
        platformFeePaise: 0,
        taxPaise: 0,
        discountPaise: 0,
        totalPaise: 5000,
      },
      deliveryAddress: 'Addr',
      shippingAddressSnapshot: {
        fullName: 'T',
        phone: '+919999999999',
        street: 'S',
        city: 'C',
        state: 'KA',
        postalCode: defaultPincode,
      },
    });
    await PaymentModel.create({
      orderId: paidOrder._id,
      userId: paidOrder.userId,
      amountPaise: 5000,
      gatewayOrderId: 'order_gw_w1_can',
      gatewayPaymentId: 'pay_gw_w1_can',
      method: 'RAZORPAY',
      status: 'PAID',
    });

    const [c1, c2] = await Promise.allSettled([
      OrderService.cancelOrder(paidOrder._id.toString(), customerId, 'CUSTOMER', 'Cancel 1'),
      OrderService.cancelOrder(paidOrder._id.toString(), customerId, 'CUSTOMER', 'Cancel 2'),
    ]);
    expect([c1, c2].filter((x) => x.status === 'fulfilled').length).toBe(1);
    expect([c1, c2].filter((x) => x.status === 'rejected').length).toBe(1);
    expect(refundSpy).toHaveBeenCalledTimes(1);

    // 2. WALLET verifyPayment must NOT set Payment.status='PAID' if wallet debit fails
    const { wallet } = await WalletService.getOrCreateWallet(customerId);
    const excessive = wallet.balancePaise + 999999;
    const wOrder = await OrderModel.create({
      orderNumber: `CP-W1-WAL-${Date.now()}`,
      userId: new mongoose.Types.ObjectId(customerId),
      merchantId: new mongoose.Types.ObjectId(merchantId),
      storeId: defaultStoreId,
      status: 'PENDING_PAYMENT',
      paymentMethod: 'WALLET',
      items: [{ ...sampleItem, unitPricePaise: excessive, subtotalPaise: excessive }],
      pricingSnapshot: {
        subtotalPaise: excessive,
        deliveryFeePaise: 0,
        platformFeePaise: 0,
        taxPaise: 0,
        discountPaise: 0,
        totalPaise: excessive,
      },
      deliveryAddress: 'Addr',
      shippingAddressSnapshot: {
        fullName: 'T',
        phone: '+919999999999',
        street: 'S',
        city: 'C',
        state: 'KA',
        postalCode: defaultPincode,
      },
    });
    const wPay = await PaymentModel.create({
      orderId: wOrder._id,
      userId: wOrder.userId,
      amountPaise: excessive,
      gatewayOrderId: 'order_gw_w1_wal',
      method: 'WALLET',
      status: 'CREATED',
    });
    await expect(
      PaymentService.verifyPayment({
        orderId: wOrder._id.toString(),
        razorpayOrderId: 'order_gw_w1_wal',
        razorpayPaymentId: 'wallet_pay_1',
        razorpaySignature: 'wallet',
        userId: customerId,
      })
    ).rejects.toThrow();
    const refreshedWPay = await PaymentModel.findById(wPay._id);
    expect(refreshedWPay!.status).not.toBe('PAID');

    // 3. COD verifyPayment keeps Payment.status='PENDING' (not 'PAID') and cancel NEVER refunds gateway
    const codOrder = await OrderModel.create({
      orderNumber: `CP-W1-COD-${Date.now()}`,
      userId: new mongoose.Types.ObjectId(customerId),
      merchantId: new mongoose.Types.ObjectId(merchantId),
      storeId: defaultStoreId,
      status: 'PENDING_PAYMENT',
      paymentMethod: 'COD',
      items: [sampleItem],
      pricingSnapshot: {
        subtotalPaise: 5000,
        deliveryFeePaise: 0,
        platformFeePaise: 0,
        taxPaise: 0,
        discountPaise: 0,
        totalPaise: 5000,
      },
      deliveryAddress: 'Addr',
      shippingAddressSnapshot: {
        fullName: 'T',
        phone: '+919999999999',
        street: 'S',
        city: 'C',
        state: 'KA',
        postalCode: defaultPincode,
      },
    });
    const codPay = await PaymentModel.create({
      orderId: codOrder._id,
      userId: codOrder.userId,
      amountPaise: 5000,
      gatewayOrderId: 'order_gw_w1_cod',
      method: 'COD',
      status: 'CREATED',
    });
    await PaymentService.verifyPayment({
      orderId: codOrder._id.toString(),
      razorpayOrderId: 'order_gw_w1_cod',
      razorpayPaymentId: 'arbitrary_client_id_without_cod_prefix',
      razorpaySignature: 'none',
      userId: customerId,
    });
    const refreshedCodPay = await PaymentModel.findById(codPay._id);
    expect(refreshedCodPay!.status).toBe('PENDING');

    refundSpy.mockClear();
    await OrderService.cancelOrder(codOrder._id.toString(), customerId, 'CUSTOMER', 'Changed mind');
    expect(refundSpy).not.toHaveBeenCalled();

    // 4. Checkout orphan cleanup when PaymentService.createGatewayOrder fails
    await mandateService.updateMandate(customerId, {
      dailyCapPaise: 5000000,
      dailyBudgetPaise: 5000000,
      perOrderCapPaise: 5000000,
      maxOrderAmountPaise: 5000000,
    });
    await ProductModel.updateOne(
      { _id: prod!._id },
      { $set: { pricePaise: 5000, availableStock: 20 } }
    );
    await InventoryItemModel.findOneAndUpdate(
      { storeId: defaultStoreId, productId: prod!._id },
      { $set: { onHand: 20, reserved: 0 } },
      { upsert: true }
    );
    await CartService.clearCart(customerId);
    await CartService.addItem(customerId, prod!._id.toString(), 1);
    const addr = await AddressModel.create({
      userId: new mongoose.Types.ObjectId(customerId),
      fullName: 'Test User',
      phone: '+919999999999',
      houseFlat: '100',
      apartmentStreet: '100 Main Rd',
      areaLocality: 'Bellandur',
      city: 'Bengaluru',
      state: 'Karnataka',
      pincode: defaultPincode,
      addressType: 'HOME',
    });
    vi.spyOn(PaymentService, 'createGatewayOrder').mockRejectedValueOnce(
      new Error('Razorpay gateway timeout')
    );
    const pendingBeforeStep4 = await OrderModel.countDocuments({
      userId: customerId,
      status: 'PENDING_PAYMENT',
    });
    await expect(
      CheckoutService.initiateCheckout(customerId, {
        shippingAddress: {
          name: 'Test User',
          phone: '+919999999999',
          street: '100 Main Rd',
          city: 'Bengaluru',
          state: 'Karnataka',
          postalCode: defaultPincode,
        },
        paymentMethod: 'RAZORPAY',
        idempotencyKey: `orphan_key_${Date.now()}`,
      })
    ).rejects.toThrow(/timeout/i);
    const pendingAfterStep4 = await OrderModel.countDocuments({
      userId: customerId,
      status: 'PENDING_PAYMENT',
    });
    expect(pendingAfterStep4).toBe(pendingBeforeStep4);
  });
});
