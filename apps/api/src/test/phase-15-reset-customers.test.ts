import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import mongoose from 'mongoose';
import { setupTestDatabase, teardownTestDatabase } from './setup.js';
import { runResetCustomerData, parseResetCliArgs } from '../scripts/reset-customer-data.js';
import { env } from '../config/env.config.js';
import { runPhoneIdentityIndexMigration } from '../scripts/migrations/phase-03-phone-identity-indexes.js';
import { UserModel } from '../modules/users/user.model.js';
import { ProductModel } from '../modules/catalog/product.model.js';
import { WalletModel } from '../modules/wallet/wallet.model.js';
import { WalletTransactionModel } from '../modules/wallet/wallet-transaction.model.js';
import { OrderModel } from '../modules/orders/order.model.js';
import { PaymentModel } from '../modules/payments/payment.model.js';
import { CouponModel } from '../modules/coupons/coupon.model.js';
import { InventoryItemModel } from '../modules/inventory/inventory-item.model.js';
import { AreaWaitlistModel } from '../modules/location/models.js';
import { MerchantLotModel } from '../modules/orders/merchant-lot.model.js';
import { StockReservationModel } from '../modules/inventory/stock-reservation.model.js';
import { CartModel } from '../modules/cart/cart.model.js';

describe('Phase 5B — Customer Reset Script & Index Migration Duplicate Guard', () => {
  beforeAll(async () => {
    await setupTestDatabase();
  }, 60000);

  afterAll(async () => {
    await teardownTestDatabase();
  });

  beforeEach(async () => {
    await PaymentModel.deleteMany({});
  });

  it('0. Parses CLI flags safely (default dry-run)', () => {
    expect(parseResetCliArgs([])).toEqual({
      apply: false,
      expectDb: undefined,
      confirm: undefined,
    });
    expect(
      parseResetCliArgs([
        '--apply',
        '--expect-db',
        'cartpilot',
        '--confirm',
        'WIPE_CUSTOMERS',
        '--allow-test-payments',
      ])
    ).toEqual({
      apply: true,
      expectDb: 'cartpilot',
      confirm: 'WIPE_CUSTOMERS',
      allowTestPayments: true,
    });
  });

  it('1. Enforces dry-run, --expect-db, --confirm, and real-money Payment/Refund guards before wiping customer data cleanly', async () => {
    const dbName = mongoose.connection.db!.databaseName;
    const product = await ProductModel.findOne({}).lean();
    const merchant = await UserModel.findOne({ role: 'MERCHANT' }).lean();
    expect(product).not.toBeNull();
    expect(merchant).not.toBeNull();

    // Ensure at least two customer records + coupon usage + inventory reservation + waitlist exist
    const c1 = await UserModel.create({
      name: 'Disposable Shopper 1',
      phone: '+919876540011',
      role: 'CUSTOMER',
      isPhoneVerified: true,
    });
    const cart1 = await CartModel.create({
      userId: c1._id,
      items: [{ productId: product!._id, quantity: 1 }],
      status: 'ACTIVE',
    });
    await StockReservationModel.create({
      storeId: 'store_patna_01',
      userId: c1._id,
      cartId: cart1._id,
      items: [{ productId: product!._id, quantity: 1 }],
      status: 'ACTIVE',
      expiresAt: new Date(Date.now() + 600000),
    });
    await InventoryItemModel.updateMany({}, { $set: { reserved: 2 } });
    await CouponModel.updateMany({}, { $set: { usageCount: 4, totalDiscountGivenPaise: 4000 } });
    await WalletModel.create({
      userId: c1._id,
      balancePaise: 10000,
      currency: 'INR',
      status: 'ACTIVE',
    });
    await AreaWaitlistModel.create({
      phone: '+919876540011',
      pincode: '800099',
      locality: 'Boring Road',
      city: 'Patna',
      state: 'Bihar',
      status: 'waiting',
      consent: { granted: true, grantedAt: new Date(), textVersion: 'v2' },
    });

    const order1 = await OrderModel.create({
      orderNumber: `CP-RST-${Date.now()}`,
      userId: c1._id,
      merchantId: merchant!._id,
      status: 'CONFIRMED',
      items: [
        {
          productId: product!._id,
          name: product!.name,
          category: product!.category,
          unitPricePaise: product!.pricePaise,
          quantity: 1,
          subtotalPaise: product!.pricePaise,
          packageSize: 1,
          packageUnit: 'kg',
        },
      ],
      pricingSnapshot: {
        subtotalPaise: product!.pricePaise,
        deliveryFeePaise: 0,
        taxPaise: 0,
        discountPaise: 0,
        totalPaise: product!.pricePaise,
      },
      shippingAddressSnapshot: {
        name: 'Disposable Shopper 1',
        street: 'Street 1',
        city: 'Patna',
        state: 'Bihar',
        postalCode: '800020',
      },
    });

    // Live-mode / real Razorpay captured payment guard must abort
    const livePay = await PaymentModel.create({
      orderId: order1._id,
      userId: c1._id,
      amountPaise: product!.pricePaise,
      currency: 'INR',
      gateway: 'RAZORPAY',
      gatewayOrderId: `order_LiveGuard_${Date.now()}`,
      gatewayPaymentId: `pay_LiveGuard_${Date.now()}`,
      status: 'PAID',
    });

    await expect(runResetCustomerData({ apply: false })).rejects.toThrow(/Real-money guard/i);

    // Explicit --allow-test-payments works ONLY when RAZORPAY_KEY_ID is non-live
    const origRzpKey = env.RAZORPAY_KEY_ID;
    try {
      (env as { RAZORPAY_KEY_ID: string }).RAZORPAY_KEY_ID = 'rzp_live_blocked123';
      await expect(runResetCustomerData({ apply: false, allowTestPayments: true })).rejects.toThrow(
        /forbidden when RAZORPAY_KEY_ID is a live/i
      );
    } finally {
      (env as { RAZORPAY_KEY_ID: string }).RAZORPAY_KEY_ID = origRzpKey;
    }

    const overrideDrySummary = await runResetCustomerData({
      apply: false,
      allowTestPayments: true,
    });
    expect(overrideDrySummary.mode).toBe('DRY_RUN');

    // Replace with cod_ / pay_test_ sandbox records -> allowed cleanly without override
    await PaymentModel.updateOne(
      { _id: livePay._id },
      { $set: { gatewayPaymentId: `pay_test_${Date.now()}` } }
    );
    const testPayDrySummary = await runResetCustomerData({ apply: false });
    expect(testPayDrySummary.mode).toBe('DRY_RUN');

    // Clear test payment + test open refund guard
    await PaymentModel.deleteOne({ _id: livePay._id });
    await OrderModel.updateOne({ _id: order1._id }, { $set: { refundStatus: 'PENDING' } });
    await expect(runResetCustomerData({ apply: false })).rejects.toThrow(/Open refund on order/i);

    // Clear open refund -> dry run succeeds & deletes NOTHING
    await OrderModel.updateOne({ _id: order1._id }, { $set: { refundStatus: 'NONE' } });
    const drySummary = await runResetCustomerData({ apply: false });
    expect(drySummary.mode).toBe('DRY_RUN');
    expect(drySummary.counts.customers).toBeGreaterThanOrEqual(1);
    expect(drySummary.preservedRoleCounts.ADMIN).toBeGreaterThanOrEqual(1);
    expect(drySummary.preservedRoleCounts.MERCHANT).toBeGreaterThanOrEqual(1);
    expect(await UserModel.countDocuments({ role: 'CUSTOMER' })).toBe(drySummary.counts.customers);

    // Wrong --expect-db aborts without mutations
    await expect(
      runResetCustomerData({
        apply: true,
        expectDb: 'wrong_db_name',
        confirm: 'WIPE_CUSTOMERS',
      })
    ).rejects.toThrow(/does not match connected database/i);

    // Missing/wrong --confirm aborts without mutations
    await expect(
      runResetCustomerData({
        apply: true,
        expectDb: dbName,
        confirm: 'NOPE',
      })
    ).rejects.toThrow(/WIPE_CUSTOMERS is required/i);

    expect(await UserModel.countDocuments({ role: 'CUSTOMER' })).toBeGreaterThanOrEqual(1);

    // Valid apply wipes only customer & derived data, keeps non-customers, catalog & coupons intact
    const adminBefore = await UserModel.countDocuments({ role: 'ADMIN' });
    const omsBefore = await UserModel.countDocuments({ role: 'OMS_OPERATOR' });
    const merchantBefore = await UserModel.countDocuments({ role: 'MERCHANT' });
    const catalogBefore = await ProductModel.countDocuments({});
    const couponsBefore = await CouponModel.countDocuments({});

    const applySummary = await runResetCustomerData({
      apply: true,
      expectDb: dbName,
      confirm: 'WIPE_CUSTOMERS',
    });

    expect(applySummary.mode).toBe('APPLY');
    expect(await UserModel.countDocuments({ role: 'CUSTOMER' })).toBe(0);
    expect(await OrderModel.countDocuments({})).toBe(0);
    expect(await WalletModel.countDocuments({})).toBe(0);
    expect(await WalletTransactionModel.countDocuments({})).toBe(0);
    expect(await CartModel.countDocuments({})).toBe(0);
    expect(await StockReservationModel.countDocuments({})).toBe(0);
    expect(await AreaWaitlistModel.countDocuments({})).toBe(0);
    expect(await MerchantLotModel.countDocuments({})).toBe(0);

    // Preserved operational records
    expect(await UserModel.countDocuments({ role: 'ADMIN' })).toBe(adminBefore);
    expect(await UserModel.countDocuments({ role: 'OMS_OPERATOR' })).toBe(omsBefore);
    expect(await UserModel.countDocuments({ role: 'MERCHANT' })).toBe(merchantBefore);
    expect(await ProductModel.countDocuments({})).toBe(catalogBefore);
    expect(await CouponModel.countDocuments({})).toBe(couponsBefore);

    // Derived counters recomputed cleanly
    const remainingCoupons = await CouponModel.find({}).lean();
    expect(remainingCoupons.every((c) => c.usageCount === 0)).toBe(true);
    const invWithReserved = await InventoryItemModel.countDocuments({ reserved: { $gt: 0 } });
    expect(invWithReserved).toBe(0);
  });

  it('2. Refuses migrate:phone-identity when duplicate customer phones exist and succeeds once wiped', async () => {
    // Drop unique phone index temporarily to simulate pre-migration duplicate legacy records
    const indexes = await UserModel.collection.indexes();
    for (const idx of indexes) {
      if (idx.name && idx.key?.phone === 1) {
        await UserModel.collection.dropIndex(idx.name);
      }
    }

    await UserModel.insertMany([
      {
        name: 'Dup A',
        phone: '+919876599001',
        role: 'CUSTOMER',
        isActive: true,
        tokenVersion: 0,
      },
      {
        name: 'Dup B',
        phone: '9876599001',
        role: 'CUSTOMER',
        isActive: true,
        tokenVersion: 0,
      },
    ]);

    await expect(runPhoneIdentityIndexMigration()).rejects.toThrow(/\+919876599001/);

    // Wipe cleanly -> migrate:phone-identity succeeds & enforces unique partial index
    const dbName = mongoose.connection.db!.databaseName;
    await runResetCustomerData({ apply: true, expectDb: dbName, confirm: 'WIPE_CUSTOMERS' });

    // Also simulate legacy Atlas non-partial unique `email_1` index before migrating
    for (const idx of await UserModel.collection.indexes()) {
      if (idx.name && idx.key?.email === 1) {
        await UserModel.collection.dropIndex(idx.name);
      }
    }
    await UserModel.collection.createIndex(
      { email: 1 },
      { name: 'email_1', unique: true, sparse: false, background: true }
    );

    const migrationResult = await runPhoneIdentityIndexMigration();
    expect(migrationResult.droppedLegacyEmailIndex).toBe(true);
    const syncedEmailIdx = (await UserModel.collection.indexes()).find((i) => i.key?.email === 1);
    expect(syncedEmailIdx?.partialFilterExpression).toEqual({
      email: { $type: 'string', $gt: '' },
    });
  });
});
