import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../database/connection.js';
import { withMongoTransaction } from '../common/db/transaction.js';
import { logger } from '../common/logging/logger.js';
import { env } from '../config/env.config.js';
import { UserModel } from '../modules/users/user.model.js';
import { SessionModel } from '../modules/auth/session.model.js';
import { OtpVerificationModel, OtpLockoutModel } from '../modules/auth/otp.model.js';
import { CartModel } from '../modules/cart/cart.model.js';
import { WalletModel } from '../modules/wallet/wallet.model.js';
import { WalletTransactionModel } from '../modules/wallet/wallet-transaction.model.js';
import { WalletTopupIntentModel } from '../modules/wallet/wallet-topup-intent.model.js';
import { AddressModel } from '../modules/users/address.model.js';
import { MandateModel } from '../modules/mandates/mandate.model.js';
import { ApprovalModel } from '../modules/approvals/approval.model.js';
import { OrderModel } from '../modules/orders/order.model.js';
import { MerchantLotModel } from '../modules/orders/merchant-lot.model.js';
import { SubstitutionRequestModel } from '../modules/oms/substitution-request.model.js';
import { PaymentModel } from '../modules/payments/payment.model.js';
import { ProcessedWebhookEventModel } from '../modules/payments/webhook-event.model.js';
import { StockReservationModel } from '../modules/inventory/stock-reservation.model.js';
import { InventoryItemModel } from '../modules/inventory/inventory-item.model.js';
import { NotificationModel } from '../modules/notifications/notification.model.js';
import { ChatSessionModel } from '../modules/chat/chat-session.model.js';
import { ChatMessageModel } from '../modules/chat/chat-message.model.js';
import {
  AreaWaitlistModel,
  LocationEventModel,
  LocationDemandDailyModel,
} from '../modules/location/models.js';
import { SupportTicketModel } from '../modules/support/support-ticket.model.js';
import { OutboxEventModel } from '../modules/realtime/outbox.model.js';
import { AuditEventModel } from '../modules/audit/audit-event.model.js';
import { CouponModel } from '../modules/coupons/coupon.model.js';

/**
 * ONE-OFF CUSTOMER DATA RESET SCRIPT (`reset:customers`)
 *
 * Prepared for Phase 5 fresh phone-OTP go-live. Delete this script once run on Atlas.
 *
 * ── EXPLICIT COLLECTION CLASSIFICATION AUDIT ───────────────────────────────────
 * 1. WIPE (Customer-owned & order-scoped operational data):
 *    - users (ONLY role === 'CUSTOMER')
 *    - sessions (for customer userIds + expired/orphaned customer tokens)
 *    - otpverifications, otplockouts (clear pre-launch OTP challenges & lockouts)
 *    - carts, addresses, mandates, approvals (customer userIds)
 *    - wallets, wallettransactions, wallettopupintents (customer userIds)
 *    - orders, merchantlots (derived pickup lots from customer orders),
 *      substitutionrequests, dailytokencounters (order token sequence counters)
 *    - payments, processedwebhookevents (payments & webhook replay cache for wiped orders)
 *    - stockreservations (customer carts/orders)
 *    - notifications, chatsessions, chatmessages, supporttickets (customer userIds)
 *    - areawaitlists, location_events, location_demand_daily (pre-launch waitlist & demand)
 *    - outboxevents (customer/order realtime outbox events), auditevents (customer/order events)
 *
 * 2. RECOMPUTE (Shared operational tables referencing wiped orders/reservations):
 *    - inventory_items: reset `reserved` to sum of remaining ACTIVE stock reservations (`0` if none)
 *    - coupons: reset `usageCount`, `totalDiscountGivenPaise`, `totalAttributedSalesPaise` to `0`
 *               while preserving every coupon code/rule definition
 *
 * 3. KEEP UNTOUCHED (Staff, merchant, catalog, hub & configuration data):
 *    - users (ADMIN, OMS_OPERATOR, MERCHANT), merchants, merchantusers, staffinvitations
 *    - products, stores, serviceareas, serviceabilitysettings, geocodecaches
 *    - inventory_batches, inventory_ledgers, goods_receipt_notes, supply_shipments, supplier_payouts
 *    - recipeplans, walletsettings, systemsettings
 */

export const REQUIRED_CONFIRM_TOKEN = 'WIPE_CUSTOMERS';

export interface ResetCliOptions {
  apply: boolean;
  expectDb?: string;
  confirm?: string;
  allowTestPayments?: boolean;
}

export interface ResetCustomerSummary {
  mode: 'DRY_RUN' | 'APPLY';
  connectedDb: string;
  preservedRoleCounts: Record<string, number>;
  counts: {
    customers: number;
    sessions: number;
    otpVerifications: number;
    otpLockouts: number;
    carts: number;
    wallets: number;
    walletTransactions: number;
    walletTopupIntents: number;
    addresses: number;
    mandates: number;
    approvals: number;
    orders: number;
    merchantLots: number;
    substitutionRequests: number;
    dailyTokenCounters: number;
    payments: number;
    processedWebhookEvents: number;
    stockReservations: number;
    notifications: number;
    chatSessions: number;
    chatMessages: number;
    waitlistEntries: number;
    locationEvents: number;
    locationDemandDaily: number;
    supportTickets: number;
    outboxEvents: number;
    auditEvents: number;
    couponsToReset: number;
    inventoryItemsWithReservedToRecompute: number;
  };
  deleted: Record<string, number>;
  recomputed: {
    couponsReset: number;
    inventoryItemsRecomputed: number;
  };
}

export function parseResetCliArgs(argv: string[]): ResetCliOptions {
  let apply = false;
  let expectDb: string | undefined;
  let confirm: string | undefined;
  let allowTestPayments = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg) continue;
    if (arg === '--apply') {
      apply = true;
    } else if (arg === '--allow-test-payments') {
      allowTestPayments = true;
    } else if (arg.startsWith('--expect-db=')) {
      expectDb = arg.slice('--expect-db='.length).trim();
    } else if (arg === '--expect-db') {
      expectDb = argv[i + 1]?.trim();
      i += 1;
    } else if (arg.startsWith('--confirm=')) {
      confirm = arg.slice('--confirm='.length).trim();
    } else if (arg === '--confirm') {
      confirm = argv[i + 1]?.trim();
      i += 1;
    }
  }

  return {
    apply,
    expectDb,
    confirm,
    ...(allowTestPayments ? { allowTestPayments: true } : {}),
  };
}

export async function runResetCustomerData(
  options: ResetCliOptions
): Promise<ResetCustomerSummary> {
  if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) {
    throw new Error('Database connection must be established before running reset:customers');
  }

  const connectedDb = mongoose.connection.db.databaseName;

  if (options.apply) {
    if (!options.expectDb || options.expectDb !== connectedDb) {
      throw new Error(
        `Safety abort: --expect-db "${options.expectDb || ''}" does not match connected database "${connectedDb}".`
      );
    }
    if (options.confirm !== REQUIRED_CONFIRM_TOKEN) {
      throw new Error(
        `Safety abort: --confirm ${REQUIRED_CONFIRM_TOKEN} is required to execute customer data wipe.`
      );
    }
  }

  // Enumerate preserved non-customer role counts & strict CUSTOMER target set
  const [roleStats, customerDocs] = await Promise.all([
    UserModel.aggregate<{ _id: string; count: number }>([
      { $group: { _id: '$role', count: { $sum: 1 } } },
    ]),
    UserModel.find({ role: 'CUSTOMER' }).select('_id role').lean(),
  ]);

  const preservedRoleCounts: Record<string, number> = {};
  for (const row of roleStats) {
    if (row._id !== 'CUSTOMER') {
      preservedRoleCounts[row._id] = row.count;
    }
  }

  // Fail closed if any non-CUSTOMER slipped into selection
  const nonCustomerOverlap = customerDocs.filter((u) => u.role !== 'CUSTOMER');
  if (nonCustomerOverlap.length > 0) {
    throw new Error(
      `Safety abort: non-CUSTOMER users matched target filter (${nonCustomerOverlap.length}).`
    );
  }

  const customerIds = customerDocs.map((u) => u._id);
  const customerIdStrs = customerIds.map((id) => id.toString());

  // Customer-scoped orders, carts & chat sessions
  const [orderDocs, cartDocs, chatSessionDocs] = await Promise.all([
    OrderModel.find({ userId: { $in: customerIds } })
      .select('_id orderNumber refundStatus userId')
      .lean(),
    CartModel.find({ userId: { $in: customerIds } })
      .select('_id')
      .lean(),
    ChatSessionModel.find({ userId: { $in: customerIds } })
      .select('_id')
      .lean(),
  ]);

  const orderIds = orderDocs.map((o) => o._id);
  const orderIdStrs = orderIds.map((id) => id.toString());
  const cartIds = cartDocs.map((c) => c._id);
  const chatSessionIds = chatSessionDocs.map((s) => s._id);

  // Real-money guard: abort if ANY order has open refund or live/captured Razorpay payment
  const openRefundOrders = orderDocs.filter((o) => o.refundStatus === 'PENDING');
  const candidatePayments = await PaymentModel.find({
    $or: [{ orderId: { $in: orderIds } }, { userId: { $in: customerIds } }],
    gateway: 'RAZORPAY',
    status: { $in: ['PAID', 'REFUNDED'] },
  })
    .select('_id orderId gatewayPaymentId gatewayOrderId status amountPaise')
    .lean();

  const liveRazorpayKeyActive = env.RAZORPAY_KEY_ID.startsWith('rzp_live_');
  if (options.allowTestPayments && liveRazorpayKeyActive) {
    throw new Error(
      'Safety abort: --allow-test-payments is forbidden when RAZORPAY_KEY_ID is a live (rzp_live_*) key.'
    );
  }

  const liveCapturedPayments = candidatePayments.filter((p) => {
    if (liveRazorpayKeyActive) return true;
    const payId = p.gatewayPaymentId || '';
    const ordId = p.gatewayOrderId || '';
    const isSimulatedPaymentId =
      !payId || /^(pay_sim_|pay_test_|cod_|sim_|wallet_|mock_)/i.test(payId);
    const isSimulatedOrderId = !ordId || /^(order_sim_|order_test_|sim_|mock_)/i.test(ordId);
    if (isSimulatedPaymentId || (ordId && /^(order_sim_|sim_|mock_)/i.test(ordId))) {
      return false;
    }
    if (options.allowTestPayments) {
      return false;
    }
    return !(isSimulatedPaymentId && isSimulatedOrderId);
  });

  if (openRefundOrders.length > 0 || liveCapturedPayments.length > 0) {
    const reasons = [
      ...openRefundOrders.map((o) => `Open refund on order ${o.orderNumber} (${o._id.toString()})`),
      ...liveCapturedPayments.map(
        (p) =>
          `Captured/unclassified payment ${p.gatewayPaymentId || '(none)'} / gatewayOrder ${p.gatewayOrderId || '(none)'} on order ${p.orderId.toString()} (${p.amountPaise}p, ${p.status})`
      ),
    ];
    const overrideHint =
      openRefundOrders.length === 0 && !liveRazorpayKeyActive
        ? '\nIf you have verified these are test/sandbox orders (not real-money transactions), re-run with --allow-test-payments.'
        : '';
    throw new Error(
      `Real-money guard aborted reset: ${reasons.length} protected order/payment record(s) found:\n - ${reasons.join('\n - ')}${overrideHint}`
    );
  }

  // Filter definitions per collection
  const filters = {
    users: { role: 'CUSTOMER' as const },
    sessions: { userId: { $in: customerIds } },
    otpVerifications: { purpose: { $ne: 'ADMIN_MFA' as const } },
    otpLockouts: {},
    carts: { userId: { $in: customerIds } },
    wallets: { userId: { $in: customerIds } },
    walletTransactions: { userId: { $in: customerIds } },
    walletTopupIntents: { userId: { $in: customerIds } },
    addresses: { userId: { $in: customerIds } },
    mandates: { userId: { $in: customerIds } },
    approvals: { userId: { $in: customerIds } },
    orders: { userId: { $in: customerIds } },
    merchantLots: {},
    substitutionRequests: {
      $or: [{ orderId: { $in: orderIds } }, { userId: { $in: customerIds } }],
    },
    payments: {
      $or: [{ orderId: { $in: orderIds } }, { userId: { $in: customerIds } }],
    },
    processedWebhookEvents: {},
    stockReservations: {
      $or: [{ userId: { $in: customerIds } }, { cartId: { $in: cartIds } }],
    },
    notifications: { userId: { $in: customerIds } },
    chatSessions: { userId: { $in: customerIds } },
    chatMessages: {
      $or: [{ sessionId: { $in: chatSessionIds } }, { userId: { $in: customerIds } }],
    },
    waitlistEntries: {},
    locationEvents: {},
    locationDemandDaily: {},
    supportTickets: { userId: { $in: customerIds } },
    outboxEvents: {
      $or: [
        {
          roomType: { $in: ['USER', 'CUSTOMERS'] as ('USER' | 'CUSTOMERS')[] },
          roomKey: { $in: customerIdStrs },
        },
      ],
    },
    auditEvents: {
      $or: [
        { actorRole: 'CUSTOMER' as const },
        { actorId: { $in: customerIdStrs } },
        {
          resourceType: {
            $in: ['CART', 'MANDATE', 'APPROVAL', 'PAYMENT', 'ORDER', 'SUPPORT_TICKET'] as (
              'CART' | 'MANDATE' | 'APPROVAL' | 'PAYMENT' | 'ORDER' | 'SUPPORT_TICKET'
            )[],
          },
          resourceId: { $in: [...customerIdStrs, ...orderIdStrs] },
        },
      ],
    },
  };

  const dailyCountersCol = mongoose.connection.db.collection('dailytokencounters');

  const [
    sessionsCount,
    otpCount,
    otpLockoutCount,
    cartsCount,
    walletsCount,
    walletTxnsCount,
    walletTopupCount,
    addressesCount,
    mandatesCount,
    approvalsCount,
    merchantLotsCount,
    subsCount,
    dailyCountersCount,
    paymentsCount,
    webhooksCount,
    reservationsCount,
    notificationsCount,
    chatMessagesCount,
    waitlistCount,
    locationEventsCount,
    locationDemandCount,
    supportCount,
    outboxCount,
    auditCount,
    couponsToReset,
    inventoryReservedCount,
  ] = await Promise.all([
    SessionModel.countDocuments(filters.sessions),
    OtpVerificationModel.countDocuments(filters.otpVerifications),
    OtpLockoutModel.countDocuments(filters.otpLockouts),
    CartModel.countDocuments(filters.carts),
    WalletModel.countDocuments(filters.wallets),
    WalletTransactionModel.countDocuments(filters.walletTransactions),
    WalletTopupIntentModel.countDocuments(filters.walletTopupIntents),
    AddressModel.countDocuments(filters.addresses),
    MandateModel.countDocuments(filters.mandates),
    ApprovalModel.countDocuments(filters.approvals),
    MerchantLotModel.countDocuments(filters.merchantLots),
    SubstitutionRequestModel.countDocuments(filters.substitutionRequests),
    dailyCountersCol.countDocuments({}),
    PaymentModel.countDocuments(filters.payments),
    ProcessedWebhookEventModel.countDocuments(filters.processedWebhookEvents),
    StockReservationModel.countDocuments(filters.stockReservations),
    NotificationModel.countDocuments(filters.notifications),
    ChatMessageModel.countDocuments(filters.chatMessages),
    AreaWaitlistModel.countDocuments(filters.waitlistEntries),
    LocationEventModel.countDocuments(filters.locationEvents),
    LocationDemandDailyModel.countDocuments(filters.locationDemandDaily),
    SupportTicketModel.countDocuments(filters.supportTickets),
    OutboxEventModel.countDocuments(filters.outboxEvents),
    AuditEventModel.countDocuments(filters.auditEvents),
    CouponModel.countDocuments({
      $or: [
        { usageCount: { $gt: 0 } },
        { totalDiscountGivenPaise: { $gt: 0 } },
        { totalAttributedSalesPaise: { $gt: 0 } },
      ],
    }),
    InventoryItemModel.countDocuments({ reserved: { $gt: 0 } }),
  ]);

  const counts: ResetCustomerSummary['counts'] = {
    customers: customerIds.length,
    sessions: sessionsCount,
    otpVerifications: otpCount,
    otpLockouts: otpLockoutCount,
    carts: cartsCount,
    wallets: walletsCount,
    walletTransactions: walletTxnsCount,
    walletTopupIntents: walletTopupCount,
    addresses: addressesCount,
    mandates: mandatesCount,
    approvals: approvalsCount,
    orders: orderIds.length,
    merchantLots: merchantLotsCount,
    substitutionRequests: subsCount,
    dailyTokenCounters: dailyCountersCount,
    payments: paymentsCount,
    processedWebhookEvents: webhooksCount,
    stockReservations: reservationsCount,
    notifications: notificationsCount,
    chatSessions: chatSessionIds.length,
    chatMessages: chatMessagesCount,
    waitlistEntries: waitlistCount,
    locationEvents: locationEventsCount,
    locationDemandDaily: locationDemandCount,
    supportTickets: supportCount,
    outboxEvents: outboxCount,
    auditEvents: auditCount,
    couponsToReset,
    inventoryItemsWithReservedToRecompute: inventoryReservedCount,
  };

  if (!options.apply) {
    return {
      mode: 'DRY_RUN',
      connectedDb,
      preservedRoleCounts,
      counts,
      deleted: {},
      recomputed: { couponsReset: 0, inventoryItemsRecomputed: 0 },
    };
  }

  // Apply destructive wipe + recompute atomically inside Mongo transaction where supported
  const deleted: Record<string, number> = {};
  let couponsReset = 0;
  let inventoryItemsRecomputed = 0;

  await withMongoTransaction(async (session) => {
    const sOpts = session ? { session } : {};

    // Re-verify non-customer guard immediately before deletion
    const guardOverlap = await UserModel.countDocuments(
      { role: 'CUSTOMER', _id: { $in: customerIds } },
      sOpts
    );
    if (guardOverlap !== customerIds.length) {
      throw new Error('Safety abort: customer set changed concurrently before wipe.');
    }

    deleted.chatMessages = (
      await ChatMessageModel.deleteMany(filters.chatMessages, sOpts)
    ).deletedCount;
    deleted.chatSessions = (
      await ChatSessionModel.deleteMany(filters.chatSessions, sOpts)
    ).deletedCount;
    deleted.notifications = (
      await NotificationModel.deleteMany(filters.notifications, sOpts)
    ).deletedCount;
    deleted.supportTickets = (
      await SupportTicketModel.deleteMany(filters.supportTickets, sOpts)
    ).deletedCount;
    deleted.substitutionRequests = (
      await SubstitutionRequestModel.deleteMany(filters.substitutionRequests, sOpts)
    ).deletedCount;
    deleted.merchantLots = (
      await MerchantLotModel.deleteMany(filters.merchantLots, sOpts)
    ).deletedCount;
    deleted.stockReservations = (
      await StockReservationModel.deleteMany(filters.stockReservations, sOpts)
    ).deletedCount;
    deleted.approvals = (await ApprovalModel.deleteMany(filters.approvals, sOpts)).deletedCount;
    deleted.mandates = (await MandateModel.deleteMany(filters.mandates, sOpts)).deletedCount;
    deleted.payments = (await PaymentModel.deleteMany(filters.payments, sOpts)).deletedCount;
    deleted.processedWebhookEvents = (
      await ProcessedWebhookEventModel.deleteMany(filters.processedWebhookEvents, sOpts)
    ).deletedCount;
    deleted.orders = (await OrderModel.deleteMany(filters.orders, sOpts)).deletedCount;
    deleted.dailyTokenCounters = (await dailyCountersCol.deleteMany({}, sOpts)).deletedCount;
    deleted.carts = (await CartModel.deleteMany(filters.carts, sOpts)).deletedCount;
    deleted.walletTransactions = (
      await WalletTransactionModel.deleteMany(filters.walletTransactions, sOpts)
    ).deletedCount;
    deleted.walletTopupIntents = (
      await WalletTopupIntentModel.deleteMany(filters.walletTopupIntents, sOpts)
    ).deletedCount;
    deleted.wallets = (await WalletModel.deleteMany(filters.wallets, sOpts)).deletedCount;
    deleted.addresses = (await AddressModel.deleteMany(filters.addresses, sOpts)).deletedCount;
    deleted.waitlistEntries = (
      await AreaWaitlistModel.deleteMany(filters.waitlistEntries, sOpts)
    ).deletedCount;
    deleted.locationEvents = (
      await LocationEventModel.deleteMany(filters.locationEvents, sOpts)
    ).deletedCount;
    deleted.locationDemandDaily = (
      await LocationDemandDailyModel.deleteMany(filters.locationDemandDaily, sOpts)
    ).deletedCount;
    deleted.outboxEvents = (
      await OutboxEventModel.deleteMany(filters.outboxEvents, sOpts)
    ).deletedCount;
    deleted.auditEvents = (
      await AuditEventModel.deleteMany(filters.auditEvents, sOpts)
    ).deletedCount;
    deleted.otpVerifications = (
      await OtpVerificationModel.deleteMany(filters.otpVerifications, sOpts)
    ).deletedCount;
    deleted.otpLockouts = (
      await OtpLockoutModel.deleteMany(filters.otpLockouts, sOpts)
    ).deletedCount;
    deleted.sessions = (await SessionModel.deleteMany(filters.sessions, sOpts)).deletedCount;
    deleted.customers = (await UserModel.deleteMany(filters.users, sOpts)).deletedCount;

    // Recompute Coupon stats from zero customer redemptions (preserve coupon codes)
    const couponRes = await CouponModel.updateMany(
      {},
      { $set: { usageCount: 0, totalDiscountGivenPaise: 0, totalAttributedSalesPaise: 0 } },
      sOpts
    );
    couponsReset = couponRes.modifiedCount || 0;

    // Recompute InventoryItem.reserved from any remaining ACTIVE reservations (0 when clean)
    const invRes = await InventoryItemModel.updateMany(
      { reserved: { $gt: 0 } },
      { $set: { reserved: 0 } },
      sOpts
    );
    inventoryItemsRecomputed = invRes.modifiedCount || 0;
  });

  // Final post-wipe parity verification
  const [remainingCustomers, remainingCustomerOrders] = await Promise.all([
    UserModel.countDocuments({ role: 'CUSTOMER' }),
    OrderModel.countDocuments({ userId: { $in: customerIds } }),
  ]);
  if (remainingCustomers !== 0 || remainingCustomerOrders !== 0) {
    throw new Error(
      `Post-wipe parity check failed: remainingCustomers=${remainingCustomers}, remainingCustomerOrders=${remainingCustomerOrders}`
    );
  }

  return {
    mode: 'APPLY',
    connectedDb,
    preservedRoleCounts,
    counts,
    deleted,
    recomputed: { couponsReset, inventoryItemsRecomputed },
  };
}

const isDirectExecution =
  process.argv[1] &&
  (process.argv[1].endsWith('reset-customer-data.ts') ||
    process.argv[1].endsWith('reset-customer-data.js'));

if (isDirectExecution) {
  const opts = parseResetCliArgs(process.argv.slice(2));
  connectDatabase()
    .then(async () => {
      const summary = await runResetCustomerData(opts);
      logger.info({ summary }, `reset:customers ${summary.mode} completed`);
      // Also print formatted summary to stdout for operator inspection
      console.log(JSON.stringify(summary, null, 2));
      await disconnectDatabase();
      process.exit(0);
    })
    .catch(async (err) => {
      logger.error({ err: err?.message || err }, '❌ reset:customers aborted');
      console.error('❌ reset:customers aborted:', err?.message || err);
      await disconnectDatabase().catch(() => undefined);
      process.exit(1);
    });
}
