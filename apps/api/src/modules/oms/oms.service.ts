import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { OrderModel, OrderStatus } from '../orders/order.model.js';
import {
  OrderService,
  getIstDayBounds,
  maskPhoneNumber,
  sanitizeOrderForRole,
} from '../orders/order.service.js';
import { ApprovalModel } from '../approvals/approval.model.js';
import { ProductModel } from '../catalog/product.model.js';
import { UserModel } from '../users/user.model.js';
import { AddressModel } from '../users/address.model.js';
import { MerchantModel } from '../merchants/merchant.model.js';
import { StoreModel, ServiceAreaModel } from '../location/models.js';
import { PaymentModel } from '../payments/payment.model.js';
import { PaymentService } from '../payments/payment.service.js';
import { PricingService } from '../pricing/pricing.service.js';
import { InventoryService } from '../inventory/inventory.service.js';
import { InventoryItemModel } from '../inventory/inventory-item.model.js';
import { InventoryBatchModel } from '../inventory/inventory-batch.model.js';
import { SubstitutionRequestModel, ISubstitutionRequest } from './substitution-request.model.js';
import { auditService } from '../audit/audit.service.js';
import { AuditEventModel } from '../audit/audit-event.model.js';
import { realtimeService } from '../realtime/websocket.service.js';
import { notificationService } from '../notifications/notification.service.js';
import {
  AppError,
  BadRequestError,
  ForbiddenError,
  NotFoundError,
} from '../../common/errors/app-error.js';

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const OMS_ALLOWED_TRANSITIONS: Record<string, OrderStatus[]> = {
  PENDING_PAYMENT: ['CONFIRMED', 'ON_HOLD', 'CANCELLED'],
  PAID: ['CONFIRMED', 'ACCEPTED', 'ON_HOLD', 'CANCELLED'],
  CONFIRMED: ['ACCEPTED', 'ON_HOLD', 'CANCELLED'],
  ACCEPTED: ['PREPARING', 'PACKING', 'ON_HOLD', 'CANCELLED'],
  PREPARING: ['PACKING', 'ON_HOLD', 'CANCELLED'],
  PACKING: ['PACKED', 'ON_HOLD', 'CANCELLED'],
  PACKED: ['READY_FOR_HANDOVER', 'DISPATCHED', 'OUT_FOR_DELIVERY', 'ON_HOLD', 'CANCELLED'],
  READY_FOR_HANDOVER: ['DISPATCHED', 'OUT_FOR_DELIVERY', 'ON_HOLD', 'CANCELLED'],
  DISPATCHED: ['OUT_FOR_DELIVERY', 'DELIVERED', 'DELIVERY_FAILED'],
  OUT_FOR_DELIVERY: ['DELIVERED', 'DELIVERY_FAILED'],
  DELIVERY_FAILED: ['OUT_FOR_DELIVERY', 'RETURNED', 'CANCELLED'],
  ON_HOLD: ['CONFIRMED', 'ACCEPTED', 'PACKING', 'CANCELLED'],
  DELIVERED: ['RETURNED'],
};

const NEXT_STAGE_STEP: Record<string, { label: string; targetStatus: OrderStatus } | null> = {
  PENDING_PAYMENT: { label: 'Confirm order', targetStatus: 'CONFIRMED' },
  PAID: { label: 'Accept order', targetStatus: 'ACCEPTED' },
  CONFIRMED: { label: 'Accept order', targetStatus: 'ACCEPTED' },
  ACCEPTED: { label: 'Start picking', targetStatus: 'PREPARING' },
  PREPARING: { label: 'Move to packing', targetStatus: 'PACKING' },
  PACKING: { label: 'Mark packed', targetStatus: 'PACKED' },
  PACKED: { label: 'Assign & dispatch', targetStatus: 'OUT_FOR_DELIVERY' },
  READY_FOR_HANDOVER: { label: 'Assign & dispatch', targetStatus: 'OUT_FOR_DELIVERY' },
  DISPATCHED: { label: 'Verify OTP & deliver', targetStatus: 'DELIVERED' },
  OUT_FOR_DELIVERY: { label: 'Verify OTP & deliver', targetStatus: 'DELIVERED' },
  DELIVERY_FAILED: { label: 'Retry delivery', targetStatus: 'OUT_FOR_DELIVERY' },
};

const STATUS_LABELS: Record<string, string> = {
  PENDING_PAYMENT: 'Pending payment',
  PAID: 'Paid',
  CONFIRMED: 'New',
  ACCEPTED: 'Accepted',
  PREPARING: 'Picking',
  PACKING: 'Packing',
  PACKED: 'Ready',
  READY_FOR_HANDOVER: 'Ready',
  DISPATCHED: 'Out for delivery',
  OUT_FOR_DELIVERY: 'Out for delivery',
  DELIVERED: 'Delivered',
  ON_HOLD: 'On hold',
  DELIVERY_FAILED: 'Delivery failed',
  RETURNED: 'Returned',
  CANCELLED: 'Cancelled',
  REJECTED: 'Rejected',
  FAILED: 'Failed',
  REFUNDED: 'Refunded',
};

const ACTIVE_STATUS_SET = new Set([
  'PENDING_PAYMENT',
  'PAID',
  'CONFIRMED',
  'ACCEPTED',
  'PREPARING',
  'PACKING',
  'PACKED',
  'READY_FOR_HANDOVER',
  'DISPATCHED',
  'OUT_FOR_DELIVERY',
]);

const HISTORY_STATUS_SET = new Set([
  'DELIVERED',
  'CANCELLED',
  'REJECTED',
  'FAILED',
  'REFUNDED',
  'RETURNED',
]);

const SLA_TARGET_MINUTES = 45;

function cleanCustomerNote(raw?: string): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed || /^Paid via /i.test(trimmed)) return undefined;
  return trimmed;
}

export class OmsService {
  private static async hydrateOrdersForOps(orders: any[]): Promise<Array<Record<string, any>>> {
    if (!orders.length) return [];

    const orderIds = orders.map((o: any) => o._id);
    const userIds = Array.from(
      new Set(orders.map((o: any) => o.userId?.toString()).filter(Boolean))
    );
    const pincodes = Array.from(
      new Set(orders.map((o: any) => o.shippingAddressSnapshot?.postalCode).filter(Boolean))
    );

    const [payments, users, stores, serviceAreas] = await Promise.all([
      PaymentModel.find({ orderId: { $in: orderIds } }).lean(),
      userIds.length
        ? UserModel.find({ _id: { $in: userIds } })
            .select('name phone email')
            .lean()
        : Promise.resolve([]),
      StoreModel.find({}).select('storeId code name').lean(),
      pincodes.length
        ? ServiceAreaModel.find({ pincode: { $in: pincodes }, status: 'active' }).lean()
        : Promise.resolve([]),
    ]);

    const paymentByOrderId = new Map(payments.map((p: any) => [p.orderId.toString(), p]));
    const userById = new Map(users.map((u: any) => [u._id.toString(), u]));
    const storeById = new Map(stores.map((s: any) => [s.storeId, s]));
    const areaByPin = new Map(serviceAreas.map((a: any) => [a.pincode, a]));

    const nowMs = Date.now();
    return orders.map((rawOrder: any) => {
      const safeOrder = sanitizeOrderForRole(rawOrder, 'OMS_OPERATOR');
      const pay: any = paymentByOrderId.get(safeOrder._id.toString());
      const user: any = userById.get(safeOrder.userId?.toString());
      const pin = safeOrder.shippingAddressSnapshot?.postalCode;
      const area: any = pin ? areaByPin.get(pin) : undefined;
      const storeInfo: any = safeOrder.storeId ? storeById.get(safeOrder.storeId) : undefined;

      const resolvedName =
        safeOrder.shippingAddressSnapshot?.name?.trim() ||
        user?.name?.trim() ||
        `Guest #${safeOrder._id.toString().slice(-4)}`;
      const resolvedPhone =
        safeOrder.shippingAddressSnapshot?.phone?.trim() || user?.phone?.trim() || '';

      const placedMs = new Date(safeOrder.placedAt || safeOrder.createdAt).getTime();
      const ageMinutes = Math.max(0, Math.floor((nowMs - placedMs) / 60000));
      const isTerminal = HISTORY_STATUS_SET.has(safeOrder.status);
      const isLate = !isTerminal && ageMinutes > SLA_TARGET_MINUTES;
      const slaSeverity = isTerminal
        ? 'DONE'
        : ageMinutes > SLA_TARGET_MINUTES
          ? 'LATE'
          : ageMinutes >= 30
            ? 'WARN'
            : 'OK';

      const pickedCount = (safeOrder.items || []).filter(
        (it: any) =>
          it.isPicked ||
          it.itemStatus === 'PACKED' ||
          it.itemStatus === 'SHORTAGE' ||
          it.itemStatus === 'SUBSTITUTED'
      ).length;
      const totalLines = (safeOrder.items || []).length;

      const unassignedStore = !safeOrder.storeId;
      const expectedStoreId = area?.storeId;
      const storeAssignmentMismatch = Boolean(
        unassignedStore || (expectedStoreId && safeOrder.storeId !== expectedStoreId)
      );

      const resolvedMethod =
        safeOrder.paymentMethod ||
        pay?.method ||
        (safeOrder.walletAmountPaidPaise > 0 ? 'WALLET' : 'RAZORPAY');
      const resolvedPayStatus =
        safeOrder.refundStatus === 'PROCESSED'
          ? 'REFUNDED'
          : resolvedMethod === 'COD' && safeOrder.status !== 'DELIVERED'
            ? 'PAY ON DELIVERY'
            : pay?.status || (safeOrder.status === 'PENDING_PAYMENT' ? 'PENDING' : 'PAID');

      return {
        ...safeOrder,
        tokenNumber:
          safeOrder.tokenNumber || `TKN-${String(safeOrder.orderNumber || '').slice(-3) || '100'}`,
        statusLabel: STATUS_LABELS[safeOrder.status] || safeOrder.status,
        nextStep: NEXT_STAGE_STEP[safeOrder.status] || null,
        customerName: resolvedName,
        customerPhone: resolvedPhone,
        customerPhoneMasked: maskPhoneNumber(resolvedPhone),
        deliveryNote: cleanCustomerNote(safeOrder.deliveryNote),
        rawDeliveryNoteSystemFlag:
          safeOrder.deliveryNote && /^Paid via /i.test(safeOrder.deliveryNote.trim())
            ? true
            : false,
        storeName:
          storeInfo?.name || (unassignedStore ? 'Unassigned Dark Store' : safeOrder.storeId),
        storeCode: storeInfo?.code || safeOrder.storeId || 'UNASSIGNED',
        unassignedStore,
        expectedStoreId,
        storeAssignmentMismatch,
        paymentMethod: resolvedMethod,
        paymentStatus: resolvedPayStatus,
        ageMinutes,
        slaSeverity,
        isLate,
        slaRemainingMinutes: Math.max(0, SLA_TARGET_MINUTES - ageMinutes),
        pickedCount,
        totalLines,
        allItemsPicked: totalLines > 0 && pickedCount >= totalLines,
        shippingAddressSnapshot: {
          ...safeOrder.shippingAddressSnapshot,
          name: resolvedName,
          phone: resolvedPhone,
          phoneMasked: maskPhoneNumber(resolvedPhone),
        },
      };
    });
  }

  public static async getSummary(storeId?: string): Promise<Record<string, any>> {
    const { startUtc, endUtc } = getIstDayBounds();
    const filter: Record<string, any> = {};
    if (storeId === 'UNASSIGNED') {
      filter.$or = [{ storeId: { $exists: false } }, { storeId: null }, { storeId: '' }];
    } else if (storeId && storeId !== 'ALL') {
      filter.storeId = storeId;
    }

    const [orders, deliveredToday, pendingApprovals, pendingSubstitutions] = await Promise.all([
      OrderModel.find(filter)
        .select(
          'status storeId pricingSnapshot refundedAmountPaise createdAt placedAt deliveredAt items shippingAddressSnapshot.postalCode'
        )
        .lean(),
      OrderModel.find({
        ...filter,
        status: 'DELIVERED',
        deliveredAt: { $gte: startUtc, $lt: endUtc },
      })
        .select('pricingSnapshot refundedAmountPaise')
        .lean(),
      ApprovalModel.countDocuments({ status: 'PENDING', expiresAt: { $gt: new Date() } }),
      SubstitutionRequestModel.countDocuments({ status: 'PENDING' }),
    ]);

    const areas = await ServiceAreaModel.find({ status: 'active' })
      .select('pincode storeId')
      .lean();
    const areaByPin = new Map(areas.map((a: any) => [a.pincode, a.storeId]));

    const summary = {
      totalOrders: orders.length,
      activeOrders: 0,
      newOrders: 0,
      accepted: 0,
      picking: 0,
      packing: 0,
      ready: 0,
      packed: 0,
      outForDelivery: 0,
      delivered: 0,
      cancelled: 0,
      onHold: 0,
      deliveryFailed: 0,
      lateCount: 0,
      exceptionsCount: 0,
      todayOrders: 0,
      todayDelivered: deliveredToday.length,
      todayRevenuePaise: 0,
      pendingApprovals,
      pendingSubstitutions,
    };

    const nowMs = Date.now();
    for (const o of orders) {
      if (['PENDING_PAYMENT', 'PAID', 'CONFIRMED'].includes(o.status)) summary.newOrders++;
      else if (o.status === 'ACCEPTED') summary.accepted++;
      else if (o.status === 'PREPARING') summary.picking++;
      else if (o.status === 'PACKING') summary.packing++;
      else if (['PACKED', 'READY_FOR_HANDOVER'].includes(o.status)) {
        summary.ready++;
        summary.packed++;
      } else if (['DISPATCHED', 'OUT_FOR_DELIVERY'].includes(o.status)) summary.outForDelivery++;
      else if (o.status === 'DELIVERED') summary.delivered++;
      else if (o.status === 'ON_HOLD') summary.onHold++;
      else if (o.status === 'DELIVERY_FAILED') summary.deliveryFailed++;
      else if (['CANCELLED', 'REJECTED', 'FAILED', 'REFUNDED', 'RETURNED'].includes(o.status))
        summary.cancelled++;

      const placed = new Date(o.placedAt || o.createdAt);
      if (placed >= startUtc && placed < endUtc) {
        summary.todayOrders++;
      }

      const ageMins = (nowMs - placed.getTime()) / 60000;
      const isLate = ACTIVE_STATUS_SET.has(o.status) && ageMins > SLA_TARGET_MINUTES;
      if (isLate) summary.lateCount++;

      const pin = (o as any).shippingAddressSnapshot?.postalCode;
      const expectedStore = pin ? areaByPin.get(pin) : undefined;
      const storeMismatch = !o.storeId || (expectedStore && o.storeId !== expectedStore);
      const hasShortPick = (o.items || []).some((it: any) => it.itemStatus === 'SHORTAGE');
      const missingPickOnDispatched =
        ['OUT_FOR_DELIVERY', 'DISPATCHED'].includes(o.status) &&
        (o.items || []).some((it: any) => !it.isPicked && it.itemStatus !== 'PACKED');

      if (
        isLate ||
        storeMismatch ||
        o.status === 'DELIVERY_FAILED' ||
        o.status === 'ON_HOLD' ||
        hasShortPick ||
        missingPickOnDispatched
      ) {
        summary.exceptionsCount++;
      }
    }

    summary.activeOrders =
      summary.newOrders +
      summary.accepted +
      summary.picking +
      summary.packing +
      summary.ready +
      summary.outForDelivery;

    summary.todayRevenuePaise = deliveredToday.reduce(
      (acc, o) =>
        acc + Math.max(0, (o.pricingSnapshot?.totalPaise || 0) - (o.refundedAmountPaise || 0)),
      0
    );

    return summary;
  }

  public static async listOmsOrdersPaginated(filters?: {
    tab?: string;
    status?: string;
    storeId?: string;
    slot?: string;
    paymentMethod?: string;
    paymentStatus?: string;
    pincode?: string;
    rider?: string;
    lateOnly?: boolean;
    dateFrom?: string;
    dateTo?: string;
    q?: string;
    sort?: 'sla' | 'newest';
    page?: number;
    limit?: number;
  }): Promise<{
    orders: Array<Record<string, any>>;
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  }> {
    const query: Record<string, any> = {};
    const tab = filters?.tab || 'all';

    if (tab === 'active') {
      query.status = { $in: Array.from(ACTIVE_STATUS_SET) };
    } else if (tab === 'history') {
      query.status = { $in: Array.from(HISTORY_STATUS_SET) };
    } else if (tab === 'exceptions') {
      query.status = { $nin: ['DELIVERED', 'CANCELLED', 'REJECTED', 'REFUNDED'] };
    }

    if (filters?.status && filters.status !== 'ALL') {
      if (filters.status === 'NEW')
        query.status = { $in: ['PENDING_PAYMENT', 'PAID', 'CONFIRMED'] };
      else if (filters.status === 'PICKING') query.status = { $in: ['PREPARING'] };
      else if (filters.status === 'PACKED')
        query.status = { $in: ['PACKED', 'READY_FOR_HANDOVER'] };
      else if (filters.status === 'OUT_FOR_DELIVERY')
        query.status = { $in: ['OUT_FOR_DELIVERY', 'DISPATCHED'] };
      else query.status = filters.status;
    }

    if (filters?.storeId === 'UNASSIGNED') {
      query.$or = [{ storeId: { $exists: false } }, { storeId: null }, { storeId: '' }];
    } else if (filters?.storeId && filters.storeId !== 'ALL') {
      query.storeId = filters.storeId;
    }

    if (filters?.slot && filters.slot !== 'ALL') {
      query.deliverySlot = filters.slot;
    }
    if (filters?.paymentMethod && filters.paymentMethod !== 'ALL') {
      query.paymentMethod = filters.paymentMethod;
    }
    if (filters?.pincode?.trim()) {
      query['shippingAddressSnapshot.postalCode'] = new RegExp(
        escapeRegex(filters.pincode.trim()),
        'i'
      );
    }
    if (filters?.rider?.trim()) {
      query.riderName = new RegExp(escapeRegex(filters.rider.trim()), 'i');
    }
    if (filters?.dateFrom || filters?.dateTo) {
      query.placedAt = {};
      if (filters.dateFrom) query.placedAt.$gte = new Date(filters.dateFrom);
      if (filters.dateTo) query.placedAt.$lte = new Date(filters.dateTo);
    }

    if (filters?.q?.trim()) {
      const needle = filters.q.trim();
      const rx = new RegExp(needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      const matchedUsers = await UserModel.find({
        $or: [{ name: rx }, { phone: rx }, { email: rx }],
      })
        .select('_id')
        .limit(50)
        .lean();
      const matchedUserIds = matchedUsers.map((u) => u._id);
      query.$and = [
        ...(query.$and || []),
        {
          $or: [
            { orderNumber: rx },
            { tokenNumber: rx },
            { 'shippingAddressSnapshot.name': rx },
            { 'shippingAddressSnapshot.phone': rx },
            { 'shippingAddressSnapshot.postalCode': rx },
            { 'shippingAddressSnapshot.street': rx },
            ...(matchedUserIds.length ? [{ userId: { $in: matchedUserIds } }] : []),
          ],
        },
      ];
    }

    const page = Math.max(1, Number(filters?.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(filters?.limit) || 50));
    const canPaginateInDb =
      filters?.sort === 'newest' &&
      !filters?.lateOnly &&
      (!filters?.paymentStatus || filters.paymentStatus === 'ALL');

    if (canPaginateInDb) {
      const [total, rawPage] = await Promise.all([
        OrderModel.countDocuments(query),
        OrderModel.find(query)
          .sort({ placedAt: -1, createdAt: -1 })
          .skip((page - 1) * limit)
          .limit(limit)
          .lean(),
      ]);
      const orders = await this.hydrateOrdersForOps(rawPage);
      const totalPages = Math.max(1, Math.ceil(total / limit));
      return { orders, total, page, limit, totalPages };
    }

    const raw = await OrderModel.find(query)
      .sort({ placedAt: filters?.sort === 'newest' ? -1 : 1, createdAt: -1 })
      .lean();

    let hydrated = await this.hydrateOrdersForOps(raw);

    if (filters?.lateOnly) {
      hydrated = hydrated.filter((o) => o.isLate);
    }
    if (filters?.paymentStatus && filters.paymentStatus !== 'ALL') {
      hydrated = hydrated.filter((o) => o.paymentStatus === filters.paymentStatus);
    }

    if (filters?.sort !== 'newest') {
      hydrated.sort((a, b) => {
        if (a.isLate !== b.isLate) return a.isLate ? -1 : 1;
        return b.ageMinutes - a.ageMinutes;
      });
    }

    const total = hydrated.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const sliced = hydrated.slice((page - 1) * limit, page * limit);

    return { orders: sliced, total, page, limit, totalPages };
  }

  public static async listOmsOrders(filters?: {
    status?: string;
    storeId?: string;
    slot?: string;
  }): Promise<Array<Record<string, any>>> {
    const res = await this.listOmsOrdersPaginated({ ...filters, limit: 100 });
    return res.orders;
  }

  public static async getOmsOrderById(orderId: string): Promise<Record<string, any>> {
    if (!mongoose.Types.ObjectId.isValid(orderId)) {
      throw new BadRequestError('Invalid order ID');
    }
    const order = await OrderModel.findById(orderId).lean();
    if (!order) {
      throw new NotFoundError('Order not found');
    }
    const [hydrated] = await this.hydrateOrdersForOps([order]);
    if (!hydrated) {
      throw new NotFoundError('Order not found');
    }
    return hydrated;
  }

  public static async getPickingList(orderId: string) {
    if (!mongoose.Types.ObjectId.isValid(orderId)) {
      throw new BadRequestError('Invalid order ID');
    }
    const order = await OrderModel.findById(orderId).lean();
    if (!order) {
      throw new NotFoundError('Order not found');
    }

    const storeId = order.storeId || (await InventoryService.getOrResolveDefaultStoreId());
    const darkStore = await StoreModel.findOne({ storeId }).lean();
    const productIds = order.items.map((it) => it.productId);

    const [invItems, batches, products] = await Promise.all([
      InventoryItemModel.find({ storeId, productId: { $in: productIds } }).lean(),
      InventoryBatchModel.find({
        storeId,
        productId: { $in: productIds },
        status: 'ACTIVE',
        qtyRemaining: { $gt: 0 },
      })
        .sort({ expiryDate: 1, createdAt: 1 })
        .lean(),
      ProductModel.find({ _id: { $in: productIds } })
        .select('name sku imageUrl')
        .lean(),
    ]);

    const invMap = new Map(invItems.map((i) => [i.productId.toString(), i]));
    const prodMap = new Map(products.map((p: any) => [p._id.toString(), p]));
    const batchMap = new Map<string, any[]>();
    for (const b of batches) {
      const k = b.productId.toString();
      if (!batchMap.has(k)) batchMap.set(k, []);
      batchMap.get(k)!.push(b);
    }

    const lines = order.items
      .map((it) => {
        const pid = it.productId.toString();
        const inv = invMap.get(pid);
        const prod = prodMap.get(pid);
        const itemBatches = batchMap.get(pid) || [];
        const resolvedBin =
          it.binLocation || itemBatches[0]?.binLocation || inv?.defaultBinLocation || 'A1-01';
        return {
          productId: pid,
          sku: prod?.sku || pid.slice(-6).toUpperCase(),
          imageUrl: it.imageUrl || prod?.imageUrl,
          name: it.name,
          quantity: it.quantity,
          packageSize: it.packageSize,
          packageUnit: it.packageUnit,
          unitPricePaise: it.unitPricePaise,
          subtotalPaise: it.subtotalPaise,
          binLocation: resolvedBin,
          isPicked: Boolean(it.isPicked || it.itemStatus === 'PACKED'),
          pickedQuantity: it.pickedQuantity ?? (it.isPicked ? it.quantity : 0),
          pickedBy: it.pickedBy,
          pickedAt: it.pickedAt,
          itemStatus: it.itemStatus || 'PENDING_PROCUREMENT',
          shortageReason: it.shortageReason,
          availableUnits: inv ? Math.max(0, inv.onHand - inv.reserved) : 0,
          fefoBatches: itemBatches.slice(0, 3).map((b) => ({
            batchNumber: b.batchNumber,
            binLocation: b.binLocation,
            qtyRemaining: b.qtyRemaining,
            expiryDate: b.expiryDate,
          })),
        };
      })
      .sort((a, b) => a.binLocation.localeCompare(b.binLocation));

    return {
      order: sanitizeOrderForRole(order as any, 'OMS_OPERATOR'),
      darkStore: darkStore || {
        storeId,
        code: 'DARK-HUB',
        name: 'CartPilot Dark Store Hub',
        address: 'CartPilot Central Warehouse',
      },
      lines,
    };
  }

  /**
   * Optimistic-locked OMS state transition + picker/rider assignment + strict hashed OTP handover.
   */
  public static async transitionOrder(
    orderId: string,
    actorUserId: string,
    input: {
      targetStatus: OrderStatus;
      expectedVersion: number;
      pickerName?: string;
      riderName?: string;
      riderPhone?: string;
      deliverySlot?: 'MORNING' | 'EVENING';
      handoverOtp?: string;
      verifyOtp?: boolean;
      bagCount?: number;
      codCollectedPaise?: number;
      idempotencyKey?: string;
      notes?: string;
      reason?: string;
    },
    actorRole: 'ADMIN' | 'OMS_OPERATOR' = 'ADMIN',
    actorName?: string
  ): Promise<Record<string, any>> {
    if (!mongoose.Types.ObjectId.isValid(orderId)) {
      throw new BadRequestError('Invalid order ID');
    }
    if (!Number.isInteger(input.expectedVersion) || input.expectedVersion < 1) {
      throw new BadRequestError(
        'expectedVersion integer is required for optimistic concurrency control'
      );
    }

    const existing = await OrderModel.findById(orderId).select('+handoverOtpHash');
    if (!existing) {
      throw new NotFoundError('Order not found');
    }

    // Idempotent retry check
    if (
      input.idempotencyKey &&
      Array.isArray(existing.idempotencyKeys) &&
      existing.idempotencyKeys.includes(input.idempotencyKey)
    ) {
      return this.getOmsOrderById(existing._id.toString());
    }

    if ((existing.version || 1) !== input.expectedVersion) {
      const who = existing.modifiedByName ? ` by ${existing.modifiedByName}` : '';
      throw new AppError(
        'OPTIMISTIC_LOCK_CONFLICT',
        `Concurrency conflict: Order ${existing.orderNumber} was modified${who} (expected v${input.expectedVersion}, found v${existing.version || 1}). Queue refreshed.`,
        409
      );
    }

    const allowed = OMS_ALLOWED_TRANSITIONS[existing.status] || [];
    if (!allowed.includes(input.targetStatus)) {
      throw new AppError(
        'ILLEGAL_STATE_TRANSITION',
        `Invalid OMS transition from "${existing.status}" to "${input.targetStatus}". Allowed: ${allowed.join(', ') || 'None (terminal state)'}`,
        400
      );
    }

    if (input.targetStatus === 'PACKED') {
      const hasUnpicked = existing.items.some(
        (it) => !it.isPicked && it.itemStatus !== 'PACKED' && it.itemStatus !== 'SHORTAGE'
      );
      if (hasUnpicked) {
        throw new AppError(
          'PICKING_INCOMPLETE',
          'All order lines must be picked and checked before marking PACKED',
          400
        );
      }
    }

    if (['OUT_FOR_DELIVERY', 'DISPATCHED'].includes(input.targetStatus)) {
      const hasUnpicked = existing.items.some(
        (it) => !it.isPicked && it.itemStatus !== 'PACKED' && it.itemStatus !== 'SHORTAGE'
      );
      if (hasUnpicked) {
        throw new AppError(
          'PICKING_INCOMPLETE',
          'Complete all picking checks before dispatching order',
          400
        );
      }
      const nextRiderName = (input.riderName ?? existing.riderName ?? '').trim();
      const nextRiderPhone = (input.riderPhone ?? existing.riderPhone ?? '').trim();
      if (!nextRiderName || !nextRiderPhone) {
        throw new AppError(
          'RIDER_REQUIRED',
          'Delivery rider name and phone number are required before dispatching',
          400
        );
      }
    }

    if (input.targetStatus === 'DELIVERED') {
      await OrderService.verifyHandoverOtpStrict(existing._id.toString(), input.handoverOtp);
      if (existing.paymentMethod === 'COD') {
        const collected = Number(input.codCollectedPaise);
        if (!Number.isFinite(collected) || collected < existing.pricingSnapshot.totalPaise) {
          throw new AppError(
            'COD_AMOUNT_REQUIRED',
            `COD order requires entering collected amount (₹${(existing.pricingSnapshot.totalPaise / 100).toFixed(2)})`,
            400
          );
        }
      }
    }

    if (input.targetStatus === 'DELIVERY_FAILED' && !(input.reason || input.notes || '').trim()) {
      throw new BadRequestError('A delivery failure reason is required');
    }

    if (input.targetStatus === 'CANCELLED') {
      const cancelled = await OrderService.cancelOrder(
        orderId,
        actorUserId,
        actorRole,
        input.reason || input.notes || 'Cancelled by Company OMS'
      );
      return sanitizeOrderForRole(cancelled as any, 'OMS_OPERATOR');
    }

    const updates: Record<string, any> = {
      status: input.targetStatus,
      modifiedByName: actorName || actorRole,
    };

    if (input.pickerName !== undefined) updates.pickerName = input.pickerName.trim();
    if (input.riderName !== undefined) updates.riderName = input.riderName.trim();
    if (input.riderPhone !== undefined) updates.riderPhone = input.riderPhone.trim();
    if (input.deliverySlot !== undefined) updates.deliverySlot = input.deliverySlot;
    if (input.bagCount !== undefined && input.bagCount >= 1)
      updates.bagCount = Math.floor(input.bagCount);
    if (input.notes !== undefined) updates.internalNotes = input.notes.trim().slice(0, 1000);

    if (['PACKED', 'READY_FOR_HANDOVER'].includes(input.targetStatus)) {
      updates.packedAt = existing.packedAt || new Date();
      updates.fulfilmentStatus = 'PACKED';
      const otpCarrier: any = { _id: existing._id };
      if (!existing.handoverOtpHash || !existing.handoverOtp) {
        OrderService.assignHandoverOtp(otpCarrier);
        updates.handoverOtp = otpCarrier.handoverOtp;
        updates.handoverOtpHash = otpCarrier.handoverOtpHash;
        updates.handoverOtpExpiresAt = otpCarrier.handoverOtpExpiresAt;
        updates.handoverOtpAttempts = 0;
        updates.handoverOtpLastSentAt = otpCarrier.handoverOtpLastSentAt;
      }
    } else if (['DISPATCHED', 'OUT_FOR_DELIVERY'].includes(input.targetStatus)) {
      updates.dispatchedAt = existing.dispatchedAt || new Date();
      updates.fulfilmentStatus = 'OUT_FOR_DELIVERY';
      if (!existing.handoverOtpHash || !existing.handoverOtp) {
        const otpCarrier: any = { _id: existing._id };
        OrderService.assignHandoverOtp(otpCarrier);
        updates.handoverOtp = otpCarrier.handoverOtp;
        updates.handoverOtpHash = otpCarrier.handoverOtpHash;
        updates.handoverOtpExpiresAt = otpCarrier.handoverOtpExpiresAt;
        updates.handoverOtpAttempts = 0;
        updates.handoverOtpLastSentAt = otpCarrier.handoverOtpLastSentAt;
      }
    } else if (input.targetStatus === 'DELIVERED') {
      updates.fulfilmentStatus = 'DELIVERED';
      updates.deliveredAt = new Date();
      if (input.codCollectedPaise !== undefined) {
        updates.codCollectedPaise = Math.floor(input.codCollectedPaise);
      }
    } else if (input.targetStatus === 'DELIVERY_FAILED') {
      updates.deliveryFailedReason = (input.reason || input.notes || '').trim().slice(0, 500);
      updates.deliveryFailedAt = new Date();
    } else if (input.targetStatus === 'ON_HOLD') {
      updates.onHoldReason = (input.reason || input.notes || 'Placed on hold by Order Hub')
        .trim()
        .slice(0, 500);
    }

    // Ensure stock reservation is permanently consumed once accepted/packing starts
    if (
      existing.reservationId &&
      ['ACCEPTED', 'PREPARING', 'PACKING', 'PACKED'].includes(input.targetStatus)
    ) {
      await InventoryService.consumeReservation(existing.reservationId).catch(() => null);
    }

    const updateCmd: Record<string, any> = { $set: updates, $inc: { version: 1 } };
    if (input.idempotencyKey) {
      updateCmd.$addToSet = { idempotencyKeys: input.idempotencyKey };
    }

    const updated = await OrderModel.findOneAndUpdate(
      { _id: existing._id, version: input.expectedVersion },
      updateCmd,
      { returnDocument: 'after' }
    );

    if (!updated) {
      throw new AppError(
        'OPTIMISTIC_LOCK_CONFLICT',
        `Concurrent update detected on ${existing.orderNumber}. Please refresh queue.`,
        409
      );
    }

    if (input.targetStatus === 'DELIVERED') {
      if (updated.paymentMethod === 'COD') {
        await PaymentModel.updateOne(
          { orderId: updated._id, status: { $ne: 'PAID' } },
          { $set: { status: 'PAID' } }
        ).catch(() => null);
      }
      try {
        const { WalletService } = await import('../wallet/wallet.service.js');
        await WalletService.evaluateAndCreditCashback(
          updated.userId.toString(),
          updated.pricingSnapshot.totalPaise,
          updated._id.toString()
        );
      } catch {
        // non-fatal
      }
      void (async () => {
        try {
          const user = await UserModel.findById(updated.userId);
          const cleanEmail =
            user?.email &&
            !user.email.endsWith('.local') &&
            !user.email.endsWith('@cartpilot.local')
              ? user.email
              : undefined;
          await notificationService.dispatchOrderDelivered({
            orderNumber: updated.orderNumber,
            userId: updated.userId.toString(),
            email: cleanEmail,
            itemsCount: updated.items.reduce((acc, i) => acc + i.quantity, 0),
            formattedTotal: `₹${(updated.pricingSnapshot.totalPaise / 100).toFixed(2)}`,
            deliveryStreet: updated.shippingAddressSnapshot.street,
            deliveryCity: updated.shippingAddressSnapshot.city,
            deliveryPincode: updated.shippingAddressSnapshot.postalCode,
          });
        } catch {
          // non-fatal
        }
      })();
    }

    const evtType =
      input.targetStatus === 'DELIVERY_FAILED'
        ? 'ORDER_DELIVERY_FAILED'
        : input.targetStatus === 'ON_HOLD'
          ? 'ORDER_HELD'
          : 'DELIVERY_STATUS_UPDATED';

    await auditService.recordEvent({
      eventType: evtType,
      actorId: actorUserId,
      actorRole,
      resourceId: updated._id.toString(),
      resourceType: 'ORDER',
      payload: {
        orderNumber: updated.orderNumber,
        tokenNumber: updated.tokenNumber,
        from: existing.status,
        to: input.targetStatus,
        version: updated.version,
        riderName: updated.riderName,
        pickerName: updated.pickerName,
        reason: input.reason || input.notes,
      },
    });

    realtimeService.emitOrderUpdated(updated.userId.toString(), updated);
    return sanitizeOrderForRole(updated as any, 'OMS_OPERATOR');
  }

  /**
   * Full Order CRUD Update in Dark Store Order Hub:
   * - Pre-dispatch address/slot/notes/picker/rider updates
   * - Pre-pack line-item add/remove/quantity adjustments synced atomically with Dark Store Inventory & Merchant stock
   */
  public static async updateOrderDetails(
    orderId: string,
    actorUserId: string,
    actorRole: 'ADMIN' | 'OMS_OPERATOR',
    input: {
      expectedVersion?: number;
      deliverySlot?: 'MORNING' | 'EVENING';
      deliveryNote?: string;
      internalNotes?: string;
      pickerName?: string;
      riderName?: string;
      riderPhone?: string;
      shippingAddress?: {
        name?: string;
        phone?: string;
        street?: string;
        city?: string;
        state?: string;
        postalCode?: string;
      };
      items?: Array<{ productId: string; quantity: number }>;
    }
  ): Promise<Record<string, any>> {
    if (!mongoose.Types.ObjectId.isValid(orderId)) {
      throw new BadRequestError('Invalid order ID');
    }
    const order = await OrderModel.findById(orderId);
    if (!order) {
      throw new NotFoundError('Order not found');
    }

    if (input.expectedVersion !== undefined && (order.version || 1) !== input.expectedVersion) {
      throw new AppError(
        'OPTIMISTIC_LOCK_CONFLICT',
        `Order ${order.orderNumber} was updated elsewhere (expected v${input.expectedVersion}, found v${order.version || 1}). Please refresh.`,
        409
      );
    }

    if (['DELIVERED', 'CANCELLED', 'REJECTED', 'FAILED', 'REFUNDED'].includes(order.status)) {
      throw new BadRequestError(`Cannot edit order in terminal status "${order.status}"`);
    }

    const storeId = order.storeId || (await InventoryService.getOrResolveDefaultStoreId());

    if (input.shippingAddress && ['DISPATCHED', 'OUT_FOR_DELIVERY'].includes(order.status)) {
      throw new BadRequestError('Shipping address cannot be edited after dispatch');
    }

    if (input.shippingAddress) {
      order.shippingAddressSnapshot = {
        ...order.shippingAddressSnapshot,
        ...(input.shippingAddress.name !== undefined
          ? { name: input.shippingAddress.name.trim() }
          : {}),
        ...(input.shippingAddress.phone !== undefined
          ? { phone: input.shippingAddress.phone.trim() }
          : {}),
        ...(input.shippingAddress.street !== undefined
          ? { street: input.shippingAddress.street.trim() }
          : {}),
        ...(input.shippingAddress.city !== undefined
          ? { city: input.shippingAddress.city.trim() }
          : {}),
        ...(input.shippingAddress.state !== undefined
          ? { state: input.shippingAddress.state.trim() }
          : {}),
        ...(input.shippingAddress.postalCode !== undefined
          ? { postalCode: input.shippingAddress.postalCode.trim() }
          : {}),
      };
    }

    if (input.deliverySlot !== undefined) {
      if (input.deliverySlot !== 'MORNING' && input.deliverySlot !== 'EVENING') {
        throw new BadRequestError('deliverySlot must be MORNING or EVENING');
      }
      order.deliverySlot = input.deliverySlot;
    }
    if (input.deliveryNote !== undefined)
      order.deliveryNote = input.deliveryNote.trim().slice(0, 500);
    if (input.internalNotes !== undefined)
      order.internalNotes = input.internalNotes.trim().slice(0, 1000);
    if (input.pickerName !== undefined) order.pickerName = input.pickerName.trim();
    if (input.riderName !== undefined) order.riderName = input.riderName.trim();
    if (input.riderPhone !== undefined) order.riderPhone = input.riderPhone.trim();

    if (input.items !== undefined) {
      const editableItemStatuses = new Set([
        'PAID',
        'CONFIRMED',
        'ACCEPTED',
        'PREPARING',
        'PACKING',
      ]);
      if (!editableItemStatuses.has(order.status)) {
        throw new BadRequestError(
          `Order line items can only be edited while pre-pack (${Array.from(editableItemStatuses).join(', ')})`
        );
      }
      if (!Array.isArray(input.items) || input.items.length === 0) {
        throw new BadRequestError(
          'Order must contain at least one item (use Cancel Order instead)'
        );
      }

      // Ensure reservation is consumed into onHand ledger before applying delta adjustments
      if (order.reservationId) {
        await InventoryService.consumeReservation(order.reservationId).catch(() => null);
      }

      const oldQtyByPid = new Map<string, number>();
      for (const oldLine of order.items) {
        const pid = oldLine.productId.toString();
        oldQtyByPid.set(pid, (oldQtyByPid.get(pid) || 0) + oldLine.quantity);
      }

      const mergedNewQtyByPid = new Map<string, number>();
      for (const rawLine of input.items) {
        if (!mongoose.Types.ObjectId.isValid(rawLine.productId)) {
          throw new BadRequestError(`Invalid productId: ${rawLine.productId}`);
        }
        const qty = Math.floor(Number(rawLine.quantity));
        if (qty <= 0) continue;
        mergedNewQtyByPid.set(
          rawLine.productId,
          (mergedNewQtyByPid.get(rawLine.productId) || 0) + qty
        );
      }

      if (mergedNewQtyByPid.size === 0) {
        throw new BadRequestError('Order must contain at least one item with quantity >= 1');
      }

      const allPids = Array.from(new Set([...oldQtyByPid.keys(), ...mergedNewQtyByPid.keys()]));
      const products = await ProductModel.find({
        _id: { $in: allPids.map((id) => new mongoose.Types.ObjectId(id)) },
      }).lean();
      const prodMap = new Map(products.map((p) => [p._id.toString(), p]));

      // Validate upward stock increases before mutating
      for (const pid of allPids) {
        const oldQ = oldQtyByPid.get(pid) || 0;
        const newQ = mergedNewQtyByPid.get(pid) || 0;
        const prod = prodMap.get(pid);
        if (newQ > 0 && !prod) {
          throw new NotFoundError(`Product ${pid} not found`);
        }
        if (newQ > oldQ && prod) {
          const addNeeded = newQ - oldQ;
          if (prod.availableStock < addNeeded) {
            throw new BadRequestError(
              `Insufficient Dark Store stock for "${prod.name}" (need +${addNeeded}, available ${prod.availableStock})`
            );
          }
        }
      }

      // Apply atomic inventory deltas (synced automatically to ProductModel & Merchant/Shopper sockets)
      for (const pid of allPids) {
        const oldQ = oldQtyByPid.get(pid) || 0;
        const newQ = mergedNewQtyByPid.get(pid) || 0;
        if (newQ === oldQ) continue;
        if (newQ < oldQ) {
          await InventoryService.adjustStock({
            storeId,
            productId: pid,
            type: 'RETURNED',
            quantityDelta: oldQ - newQ,
            reason: `OMS Order Edit removed/reduced qty (${order.orderNumber})`,
            actorId: actorUserId,
          });
        } else {
          await InventoryService.adjustStock({
            storeId,
            productId: pid,
            type: 'ADJUSTED',
            quantityDelta: -(newQ - oldQ),
            reason: `OMS Order Edit added/increased qty (${order.orderNumber})`,
            actorId: actorUserId,
          });
        }
      }

      const nextSnapshots = [];
      const pricingItems = [];
      const existingByPid = new Map(order.items.map((i) => [i.productId.toString(), i]));

      for (const [pid, qty] of mergedNewQtyByPid.entries()) {
        const prod = prodMap.get(pid)!;
        const prev = existingByPid.get(pid);
        const unitPricePaise = prev?.unitPricePaise ?? prod.pricePaise;
        nextSnapshots.push({
          productId: prod._id,
          merchantId: prod.merchantId,
          name: prod.name,
          category: prod.category,
          unitPricePaise,
          quantity: qty,
          subtotalPaise: unitPricePaise * qty,
          packageSize: prod.packageSize,
          packageUnit: prod.packageUnit,
          commissionPaise: Math.round(unitPricePaise * 0.1),
          itemStatus: prev?.itemStatus || ('PENDING_PROCUREMENT' as const),
        });
        pricingItems.push({ productId: pid, pricePaise: unitPricePaise, quantity: qty });
      }

      const darkStore = await StoreModel.findOne({ storeId }).lean();
      const pricing = PricingService.calculate(
        pricingItems,
        order.pricingSnapshot?.discountPaise || 0,
        0,
        darkStore
          ? {
              deliveryFeePaise: darkStore.deliveryFeePaise,
              freeDeliveryThresholdPaise: darkStore.freeDeliveryThresholdPaise,
            }
          : undefined
      );

      order.items = nextSnapshots;
      order.pricingSnapshot = {
        subtotalPaise: pricing.subtotalPaise,
        deliveryFeePaise: pricing.deliveryFeePaise,
        platformFeePaise: pricing.platformFeePaise,
        taxPaise: pricing.taxPaise,
        discountPaise: pricing.discountPaise,
        totalPaise: pricing.totalPaise,
      };
    }

    order.version = (order.version || 1) + 1;
    await order.save();

    await auditService.recordEvent({
      eventType: 'OMS_ORDER_UPDATED',
      actorId: actorUserId,
      actorRole,
      resourceId: order._id.toString(),
      resourceType: 'ORDER',
      payload: {
        orderNumber: order.orderNumber,
        version: order.version,
        deliverySlot: order.deliverySlot,
        itemsCount: order.items.length,
        totalPaise: order.pricingSnapshot.totalPaise,
      },
    });

    realtimeService.emitOrderUpdated(order.userId.toString(), order);
    return this.getOmsOrderById(order._id.toString());
  }

  public static async cancelOrDeleteOrder(
    orderId: string,
    actorUserId: string,
    actorRole: 'ADMIN' | 'OMS_OPERATOR',
    reason?: string
  ) {
    return OrderService.cancelOrder(
      orderId,
      actorUserId,
      actorRole,
      reason || 'Cancelled & restocked from Dark Store Order Hub'
    );
  }

  /**
   * Manual / Phone Order Creation by OMS Staff (supports COD or Razorpay Payment Link).
   */
  public static async createManualOrder(
    actorUserId: string,
    input: {
      storeId?: string;
      customerName: string;
      customerPhone: string;
      customerEmail?: string;
      street: string;
      city: string;
      state: string;
      postalCode: string;
      paymentMethod: 'COD' | 'PAYMENT_LINK';
      deliveryNote?: string;
      deliverySlot?: 'MORNING' | 'EVENING';
      items: Array<{ productId: string; quantity: number }>;
    },
    actorRole: 'ADMIN' | 'OMS_OPERATOR' = 'ADMIN'
  ) {
    if (!input.items || input.items.length === 0) {
      throw new BadRequestError('Manual order must include at least one item');
    }

    const storeId = input.storeId || (await InventoryService.getOrResolveDefaultStoreId());
    const darkStore = await StoreModel.findOne({ storeId }).lean();

    // Find or provision shopper user cleanly by email or phone
    const cleanEmail =
      input.customerEmail?.trim().toLowerCase() ||
      `phone_${input.customerPhone.replace(/\D/g, '') || Date.now()}@phone.cartpilot.com`;

    let customer = await UserModel.findOne({
      $or: [
        { email: cleanEmail },
        ...(input.customerPhone ? [{ phone: input.customerPhone.trim() }] : []),
      ],
    });

    if (!customer) {
      const randomPassHash = await bcrypt.hash(`Manual#${Date.now()}`, 10);
      customer = await UserModel.create({
        name: input.customerName.trim(),
        email: cleanEmail,
        phone: input.customerPhone.trim(),
        passwordHash: randomPassHash,
        role: 'CUSTOMER',
        isActive: true,
        isEmailVerified: true,
        isPhoneVerified: true,
      });
    }

    const productIds = input.items.map((i) => new mongoose.Types.ObjectId(i.productId));
    const products = await ProductModel.find({ _id: { $in: productIds }, isActive: true });
    const prodMap = new Map(products.map((p) => [p._id.toString(), p]));

    const itemSnapshots = [];
    const pricingItems = [];
    const reserveItems = [];
    let primaryMerchantId: mongoose.Types.ObjectId | null = null;

    for (const line of input.items) {
      const prod = prodMap.get(line.productId.toString());
      if (!prod) {
        throw new NotFoundError(`Product ${line.productId} not found or inactive`);
      }
      if (!primaryMerchantId) primaryMerchantId = prod.merchantId;
      const parsedQty = Number(line.quantity);
      if (!Number.isFinite(parsedQty) || parsedQty < 1) {
        throw new BadRequestError(`Invalid quantity for product ${line.productId}`);
      }
      const qty = Math.floor(parsedQty);
      const sub = prod.pricePaise * qty;

      itemSnapshots.push({
        productId: prod._id,
        merchantId: prod.merchantId,
        name: prod.name,
        category: prod.category,
        unitPricePaise: prod.pricePaise,
        quantity: qty,
        subtotalPaise: sub,
        packageSize: prod.packageSize,
        packageUnit: prod.packageUnit,
        commissionPaise: Math.round(prod.pricePaise * 0.1),
        itemStatus: 'PENDING_PROCUREMENT' as const,
      });

      pricingItems.push({
        productId: prod._id.toString(),
        pricePaise: prod.pricePaise,
        quantity: qty,
      });
      reserveItems.push({ productId: prod._id, quantity: qty });
    }

    if (!primaryMerchantId) {
      const fallbackMerch = await MerchantModel.findOne({ status: 'APPROVED' }).lean();
      primaryMerchantId = fallbackMerch?._id || new mongoose.Types.ObjectId();
    }

    const pricing = PricingService.calculate(
      pricingItems,
      0,
      0,
      darkStore
        ? {
            deliveryFeePaise: darkStore.deliveryFeePaise,
            freeDeliveryThresholdPaise: darkStore.freeDeliveryThresholdPaise,
          }
        : undefined
    );

    const syntheticCartId = new mongoose.Types.ObjectId();
    const reservation = await InventoryService.reserveStock(
      customer._id,
      syntheticCartId,
      reserveItems,
      storeId
    );

    try {
      const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
      const orderNumber = `CP-PH-${dateStr.slice(2)}-${Math.floor(1000 + Math.random() * 9000)}`;
      const tokenNumber = await OrderService.generateDailyTokenNumber(storeId);
      const isCod = input.paymentMethod === 'COD';

      const order = await OrderModel.create({
        orderNumber,
        tokenNumber,
        invoiceNumber: `INV-${orderNumber.replace(/^CP-/, '')}`,
        userId: customer._id,
        merchantId: primaryMerchantId,
        storeId,
        version: 1,
        orderSource: 'PHONE_MANUAL',
        status: isCod ? 'CONFIRMED' : 'PENDING_PAYMENT',
        items: itemSnapshots,
        pricingSnapshot: {
          subtotalPaise: pricing.subtotalPaise,
          deliveryFeePaise: pricing.deliveryFeePaise,
          platformFeePaise: pricing.platformFeePaise,
          taxPaise: pricing.taxPaise,
          discountPaise: 0,
          totalPaise: pricing.totalPaise,
        },
        shippingAddressSnapshot: {
          name: input.customerName.trim(),
          phone: input.customerPhone.trim(),
          email:
            cleanEmail.endsWith('.com') && !cleanEmail.includes('@phone.cartpilot.com')
              ? cleanEmail
              : undefined,
          street: input.street.trim(),
          city: input.city.trim(),
          state: input.state.trim(),
          postalCode: input.postalCode.trim(),
        },
        deliveryNote: input.deliveryNote?.trim() || 'Created by OMS Phone Desk',
        deliverySlot: input.deliverySlot || 'EVENING',
        reservationId: reservation._id,
        paymentMethod: isCod ? 'COD' : 'PAYMENT_LINK',
        fulfilmentStatus: 'ROUTED',
        placedAt: new Date(),
      });

      const gw = await PaymentService.createGatewayOrder({
        amountPaise: pricing.totalPaise,
        orderNumber,
      });

      const payment = await PaymentModel.create({
        orderId: order._id,
        userId: customer._id,
        amountPaise: pricing.totalPaise,
        currency: 'INR',
        gateway: 'RAZORPAY',
        method: isCod ? 'COD' : 'PAYMENT_LINK',
        gatewayOrderId: gw.id,
        status: isCod ? 'PAID' : 'CREATED',
        gatewayPaymentId: isCod ? `cod_manual_${orderNumber}` : undefined,
      });

      order.paymentId = payment._id;
      await order.save();

      if (isCod) {
        await InventoryService.consumeReservation(reservation._id);
      }

      await auditService.recordEvent({
        eventType: 'OMS_MANUAL_ORDER_CREATED',
        actorId: actorUserId,
        actorRole,
        resourceId: order._id.toString(),
        resourceType: 'ORDER',
        payload: {
          orderNumber,
          tokenNumber,
          storeId,
          paymentMethod: input.paymentMethod,
          totalPaise: pricing.totalPaise,
        },
      });

      realtimeService.emitOrderCreated(customer._id.toString(), order);

      return {
        order: sanitizeOrderForRole(order as any, 'OMS_OPERATOR'),
        paymentLinkUrl: !isCod ? `/shopper?payOrder=${order._id.toString()}` : undefined,
        gatewayOrderId: gw.id,
      };
    } catch (err) {
      await InventoryService.releaseReservation(reservation._id).catch(() => {});
      throw err;
    }
  }

  /**
   * Pre-pack substitution workflow: OMS proposes substitute -> Shopper approves or rejects.
   */
  public static async proposeSubstitution(
    orderId: string,
    adminUserId: string,
    input: {
      originalProductId: string;
      substituteProductId: string;
      substituteQty?: number;
      reason?: string;
    }
  ): Promise<ISubstitutionRequest> {
    const order = await OrderModel.findById(orderId);
    if (!order) {
      throw new NotFoundError('Order not found');
    }

    const prePackStatuses = new Set(['CONFIRMED', 'PAID', 'ACCEPTED', 'PREPARING', 'PACKING']);
    if (!prePackStatuses.has(order.status)) {
      throw new BadRequestError(
        `Substitutions only allowed before PACKED (current: ${order.status})`
      );
    }

    const origLine = order.items.find((i) => i.productId.toString() === input.originalProductId);
    if (!origLine) {
      throw new NotFoundError('Original item not found in this order');
    }

    const subProduct = await ProductModel.findOne({
      _id: new mongoose.Types.ObjectId(input.substituteProductId),
      isActive: true,
      approvalStatus: { $nin: ['PENDING', 'REJECTED'] },
    }).lean();

    if (!subProduct) {
      throw new NotFoundError('Substitute product not found or not active in Dark Store catalog');
    }

    const rawSubQty =
      input.substituteQty !== undefined ? Number(input.substituteQty) : origLine.quantity;
    if (!Number.isFinite(rawSubQty) || rawSubQty < 1) {
      throw new BadRequestError('substituteQty must be a positive integer');
    }
    const subQty = Math.floor(rawSubQty);
    if (subProduct.availableStock < subQty) {
      throw new BadRequestError(
        `Insufficient substitute stock (${subProduct.availableStock} left)`
      );
    }

    const priceDeltaPaise = subProduct.pricePaise * subQty - origLine.subtotalPaise;

    const reqDoc = await SubstitutionRequestModel.create({
      orderId: order._id,
      orderNumber: order.orderNumber,
      userId: order.userId,
      originalProductId: origLine.productId,
      originalName: origLine.name,
      substituteProductId: subProduct._id,
      substituteName: subProduct.name,
      originalQty: origLine.quantity,
      substituteQty: subQty,
      originalUnitPricePaise: origLine.unitPricePaise,
      substituteUnitPricePaise: subProduct.pricePaise,
      priceDeltaPaise,
      reason: input.reason?.trim() || 'Shortage in bin; fresh equivalent proposed',
      status: 'PENDING',
      requestedBy: adminUserId,
    });

    await auditService.recordEvent({
      eventType: 'ORDER_SUBSTITUTION_REQUESTED',
      actorId: adminUserId,
      actorRole: 'ADMIN',
      resourceId: order._id.toString(),
      resourceType: 'ORDER',
      payload: {
        substitutionRequestId: reqDoc._id.toString(),
        originalName: origLine.name,
        substituteName: subProduct.name,
        priceDeltaPaise,
      },
    });

    realtimeService.emitToUser(
      order.userId.toString(),
      'substitution:requested',
      reqDoc.toObject()
    );
    realtimeService.emitToAdmins('substitution:requested', reqDoc.toObject());

    return reqDoc;
  }

  public static async listPendingSubstitutions(userId: string) {
    return SubstitutionRequestModel.find({
      userId: new mongoose.Types.ObjectId(userId),
      status: 'PENDING',
    })
      .sort({ createdAt: -1 })
      .lean();
  }

  public static async respondToSubstitution(
    reqId: string,
    actorUserId: string,
    decision: 'APPROVE' | 'REJECT',
    actorRole: string = 'CUSTOMER'
  ) {
    if (!['APPROVE', 'REJECT'].includes(decision)) {
      throw new BadRequestError('decision must be APPROVE or REJECT');
    }
    const subReq = await SubstitutionRequestModel.findById(reqId);
    if (!subReq) {
      throw new NotFoundError('Substitution request not found');
    }
    if (actorRole !== 'ADMIN' && subReq.userId.toString() !== actorUserId) {
      throw new ForbiddenError('You can only respond to substitutions on your own orders');
    }
    if (subReq.status !== 'PENDING') {
      throw new BadRequestError(`Substitution request already resolved (${subReq.status})`);
    }

    const order = await OrderModel.findById(subReq.orderId);
    if (!order) {
      throw new NotFoundError('Parent order not found');
    }

    const claimedSub = await SubstitutionRequestModel.findOneAndUpdate(
      { _id: subReq._id, status: 'PENDING' },
      {
        $set: { status: decision === 'APPROVE' ? 'APPROVED' : 'REJECTED', respondedAt: new Date() },
      },
      { returnDocument: 'after' }
    );
    if (!claimedSub) {
      throw new BadRequestError('Substitution request already resolved or in progress');
    }

    let refundedDifferencePaise = 0;

    try {
      if (decision === 'APPROVE') {
        const storeId = order.storeId || (await InventoryService.getOrResolveDefaultStoreId());
        const subProd = await ProductModel.findById(subReq.substituteProductId);
        if (!subProd || subProd.availableStock < subReq.substituteQty) {
          throw new BadRequestError('Substitute item is no longer available in stock');
        }

        const prevTotalPaise = order.pricingSnapshot.totalPaise;
        const lineIndex = order.items.findIndex(
          (i) => i.productId.toString() === subReq.originalProductId.toString()
        );
        if (lineIndex >= 0) {
          order.items[lineIndex] = {
            productId: subProd._id,
            merchantId: subProd.merchantId,
            name: subProd.name,
            category: subProd.category,
            unitPricePaise: subProd.pricePaise,
            quantity: subReq.substituteQty,
            subtotalPaise: subProd.pricePaise * subReq.substituteQty,
            packageSize: subProd.packageSize,
            packageUnit: subProd.packageUnit,
            commissionPaise: Math.round(subProd.pricePaise * 0.1),
            itemStatus: 'SUBSTITUTED',
          };
        }

        const darkStore = await StoreModel.findOne({ storeId }).lean();
        const pricingItems = order.items.map((it) => ({
          productId: it.productId.toString(),
          pricePaise: it.unitPricePaise,
          quantity: it.quantity,
        }));
        const pricing = PricingService.calculate(
          pricingItems,
          order.pricingSnapshot?.discountPaise || 0,
          0,
          darkStore
            ? {
                deliveryFeePaise: darkStore.deliveryFeePaise,
                freeDeliveryThresholdPaise: darkStore.freeDeliveryThresholdPaise,
              }
            : undefined
        );

        const priceDiffPaise = prevTotalPaise - pricing.totalPaise;
        if (priceDiffPaise < 0 && order.paymentMethod !== 'COD') {
          const { WalletService } = await import('../wallet/wallet.service.js');
          await WalletService.debitForOrder(
            order.userId.toString(),
            Math.abs(priceDiffPaise),
            order._id.toString(),
            `sub_charge_${subReq._id.toString()}`
          );
        }

        // Restore original item back to Dark Store shelf + deduct substitute item cleanly
        await InventoryService.adjustStock({
          storeId,
          productId: subReq.originalProductId.toString(),
          type: 'RETURNED',
          quantityDelta: subReq.originalQty,
          reason: `Pre-pack substitution swap out (${order.orderNumber})`,
          actorId: actorUserId,
        });

        await InventoryService.adjustStock({
          storeId,
          productId: subReq.substituteProductId.toString(),
          type: 'ADJUSTED',
          quantityDelta: -subReq.substituteQty,
          reason: `Pre-pack substitution swap in (${order.orderNumber})`,
          actorId: actorUserId,
        });

        order.pricingSnapshot = {
          subtotalPaise: pricing.subtotalPaise,
          deliveryFeePaise: pricing.deliveryFeePaise,
          platformFeePaise: pricing.platformFeePaise,
          taxPaise: pricing.taxPaise,
          discountPaise: pricing.discountPaise,
          totalPaise: pricing.totalPaise,
        };
        order.version = (order.version || 1) + 1;
        await order.save();

        if (priceDiffPaise > 0 && order.paymentMethod !== 'COD') {
          const { WalletService } = await import('../wallet/wallet.service.js');
          await WalletService.refundToWallet(
            order.userId.toString(),
            priceDiffPaise,
            order._id.toString(),
            `Substitution savings refund (${subReq.originalName} -> ${subProd.name})`,
            `sub_refund_${subReq._id.toString()}`
          );
          refundedDifferencePaise = priceDiffPaise;
          await OrderModel.updateOne(
            { _id: order._id },
            {
              $inc: { refundedAmountPaise: priceDiffPaise },
              $set: { refundStatus: 'PROCESSED' },
            }
          );
        }
      }
    } catch (err) {
      await SubstitutionRequestModel.updateOne(
        { _id: subReq._id, status: claimedSub.status },
        { $set: { status: 'PENDING' }, $unset: { respondedAt: 1 } }
      ).catch(() => {});
      throw err;
    }

    await auditService.recordEvent({
      eventType: 'ORDER_SUBSTITUTION_DECIDED',
      actorId: actorUserId,
      actorRole: actorRole === 'ADMIN' ? 'ADMIN' : 'CUSTOMER',
      resourceId: order._id.toString(),
      resourceType: 'ORDER',
      payload: {
        substitutionRequestId: claimedSub._id.toString(),
        decision,
        refundedDifferencePaise,
        newTotalPaise: order.pricingSnapshot.totalPaise,
      },
    });

    realtimeService.emitToUser(
      order.userId.toString(),
      'substitution:decided',
      claimedSub.toObject()
    );
    realtimeService.emitToAdmins('substitution:decided', claimedSub.toObject());
    realtimeService.emitOrderUpdated(order.userId.toString(), order);
    return {
      substitution: claimedSub,
      order: sanitizeOrderForRole(order as any, actorRole),
      refundedDifferencePaise,
    };
  }

  /**
   * Persist item-level picking verification into MongoDB with picker identity & timestamp.
   */
  public static async pickOrderItems(
    orderId: string,
    actorUserId: string,
    actorRole: 'ADMIN' | 'OMS_OPERATOR',
    actorName: string,
    picks: Array<{
      productId: string;
      isPicked: boolean;
      pickedQuantity?: number;
      batchNumber?: string;
      binLocation?: string;
    }>
  ): Promise<Record<string, any>> {
    if (!mongoose.Types.ObjectId.isValid(orderId)) {
      throw new BadRequestError('Invalid order ID');
    }
    const order = await OrderModel.findById(orderId);
    if (!order) {
      throw new NotFoundError('Order not found');
    }
    if (['DELIVERED', 'CANCELLED', 'REJECTED', 'FAILED', 'REFUNDED'].includes(order.status)) {
      throw new BadRequestError(`Cannot modify picking checks in status "${order.status}"`);
    }

    const pickMap = new Map(picks.map((p) => [String(p.productId), p]));
    const now = new Date();
    for (const item of order.items) {
      const pid = item.productId.toString();
      const entry = pickMap.get(pid);
      if (!entry) continue;
      item.isPicked = Boolean(entry.isPicked);
      item.pickedQuantity = entry.isPicked
        ? Math.min(item.quantity, Math.max(0, Number(entry.pickedQuantity ?? item.quantity)))
        : 0;
      item.pickedBy = entry.isPicked ? actorName : undefined;
      item.pickedAt = entry.isPicked ? now : undefined;
      if (entry.batchNumber) item.batchNumber = entry.batchNumber;
      if (entry.binLocation) item.binLocation = entry.binLocation;
      if (entry.isPicked && item.itemStatus !== 'SUBSTITUTED') {
        item.itemStatus = 'PROCURED';
      }
    }

    if (!order.pickerName) {
      order.pickerName = actorName;
    }
    order.modifiedByName = actorName;
    order.version = (order.version || 1) + 1;
    await order.save();

    await auditService.recordEvent({
      eventType: 'ORDER_PICK_VERIFIED',
      actorId: actorUserId,
      actorRole,
      resourceId: order._id.toString(),
      resourceType: 'ORDER',
      payload: {
        orderNumber: order.orderNumber,
        pickedLines: order.items.filter((i) => i.isPicked).length,
        totalLines: order.items.length,
        pickerName: actorName,
      },
    });

    realtimeService.emitOrderUpdated(order.userId.toString(), order);
    return this.getOmsOrderById(order._id.toString());
  }

  /**
   * Short-pick handling: SUBSTITUTE, PARTIAL_REFUND (reduce qty & refund difference), or CANCEL.
   */
  public static async handleShortPick(
    orderId: string,
    actorUserId: string,
    actorRole: 'ADMIN' | 'OMS_OPERATOR',
    input: {
      productId: string;
      action: 'SUBSTITUTE' | 'PARTIAL_REFUND' | 'CANCEL';
      substituteProductId?: string;
      availableQuantity?: number;
      reason: string;
    }
  ): Promise<Record<string, any>> {
    const order = await OrderModel.findById(orderId);
    if (!order) {
      throw new NotFoundError('Order not found');
    }
    const line = order.items.find((i) => i.productId.toString() === input.productId);
    if (!line) {
      throw new NotFoundError('Order line not found');
    }

    if (input.action === 'CANCEL') {
      const cancelled = await OrderService.cancelOrder(
        orderId,
        actorUserId,
        actorRole,
        `Short-pick cancellation: ${input.reason}`
      );
      return sanitizeOrderForRole(cancelled as any, 'OMS_OPERATOR');
    }

    if (input.action === 'SUBSTITUTE') {
      if (!input.substituteProductId) {
        throw new BadRequestError('substituteProductId is required for substitution');
      }
      const subReq = await this.proposeSubstitution(orderId, actorUserId, {
        originalProductId: input.productId,
        substituteProductId: input.substituteProductId,
        reason: input.reason,
      });
      line.itemStatus = 'SHORTAGE';
      line.shortageReason = input.reason.trim();
      await order.save();
      return { substitution: subReq.toObject(), order: await this.getOmsOrderById(orderId) };
    }

    // PARTIAL_REFUND
    const prevTotalPaise = order.pricingSnapshot.totalPaise;
    const rawAvail = Number(input.availableQuantity ?? 0);
    if (!Number.isFinite(rawAvail) || rawAvail < 0) {
      throw new BadRequestError('availableQuantity must be a non-negative integer');
    }
    const availQty = Math.floor(rawAvail);
    const nextItems = order.items
      .map((it) => ({
        productId: it.productId.toString(),
        quantity: it.productId.toString() === input.productId ? availQty : it.quantity,
      }))
      .filter((it) => it.quantity > 0);

    if (nextItems.length === 0) {
      const cancelled = await OrderService.cancelOrder(
        orderId,
        actorUserId,
        actorRole,
        `Zero units remaining after short pick: ${input.reason}`
      );
      return sanitizeOrderForRole(cancelled as any, 'OMS_OPERATOR');
    }

    const updatedOrder = await this.updateOrderDetails(orderId, actorUserId, actorRole, {
      expectedVersion: order.version || 1,
      items: nextItems,
      internalNotes: `${order.internalNotes ? order.internalNotes + ' | ' : ''}Short-pick partial refund: ${input.reason}`,
    });

    const nextTotalPaise = updatedOrder.pricingSnapshot?.totalPaise ?? prevTotalPaise;
    const diffPaise = Math.max(0, prevTotalPaise - nextTotalPaise);

    if (diffPaise > 0 && order.paymentMethod !== 'COD') {
      const { WalletService } = await import('../wallet/wallet.service.js');
      const shortQty = Math.max(1, (line.quantity || 1) - availQty);
      await WalletService.refundToWallet(
        order.userId.toString(),
        diffPaise,
        order._id.toString(),
        `Short-pick refund: ${line.name} (${input.reason})`,
        `short_pick_${order._id.toString()}_${input.productId}_${shortQty}_${updatedOrder.version || 1}`
      );
      await OrderModel.updateOne(
        { _id: order._id },
        {
          $inc: { refundedAmountPaise: diffPaise },
          $set: { refundStatus: 'PROCESSED' },
        }
      );
    }

    await auditService.recordEvent({
      eventType: 'ORDER_PARTIAL_REFUND',
      actorId: actorUserId,
      actorRole,
      resourceId: order._id.toString(),
      resourceType: 'ORDER',
      payload: {
        orderNumber: order.orderNumber,
        productId: input.productId,
        refundedPaise: diffPaise,
        reason: input.reason,
      },
    });

    return this.getOmsOrderById(orderId);
  }

  /**
   * Regenerates hashed customer handover OTP with 30-second cooldown; NEVER returns plaintext OTP to OMS.
   */
  public static async resendOtp(
    orderId: string,
    actorUserId: string,
    actorRole: 'ADMIN' | 'OMS_OPERATOR'
  ): Promise<Record<string, any>> {
    const order = await OrderModel.findById(orderId);
    if (!order) {
      throw new NotFoundError('Order not found');
    }
    if (
      !['PACKED', 'READY_FOR_HANDOVER', 'OUT_FOR_DELIVERY', 'DISPATCHED'].includes(order.status)
    ) {
      throw new BadRequestError(
        `OTP can only be sent once order is Packed or Dispatched (current: ${order.status})`
      );
    }
    if (order.handoverOtpLastSentAt && Date.now() - order.handoverOtpLastSentAt.getTime() < 30000) {
      const waitSec = Math.ceil(
        (30000 - (Date.now() - order.handoverOtpLastSentAt.getTime())) / 1000
      );
      throw new AppError('OTP_COOLDOWN', `Please wait ${waitSec}s before resending OTP.`, 429);
    }

    OrderService.assignHandoverOtp(order);
    await order.save();

    await auditService.recordEvent({
      eventType: 'ORDER_OTP_SENT',
      actorId: actorUserId,
      actorRole,
      resourceId: order._id.toString(),
      resourceType: 'ORDER',
      payload: { orderNumber: order.orderNumber },
    });

    realtimeService.emitOrderUpdated(order.userId.toString(), order);
    return {
      orderId: order._id.toString(),
      expiresAt: order.handoverOtpExpiresAt,
      attemptsRemaining: 5,
    };
  }

  /**
   * Bulk Accept / Assign Picker with per-order partial failure reporting & idempotency.
   */
  public static async bulkAction(
    actorUserId: string,
    actorRole: 'ADMIN' | 'OMS_OPERATOR',
    actorName: string,
    input: {
      action: 'ACCEPT' | 'ASSIGN_PICKER';
      orderIds: string[];
      pickerName?: string;
      idempotencyKey?: string;
    }
  ): Promise<Record<string, any>> {
    if (!Array.isArray(input.orderIds) || input.orderIds.length === 0) {
      throw new BadRequestError('Select at least one order for bulk action');
    }

    const results: Array<{
      orderId: string;
      orderNumber?: string;
      success: boolean;
      error?: string;
    }> = [];
    for (const id of input.orderIds) {
      try {
        const ord = await OrderModel.findById(id).select('orderNumber version status').lean();
        if (!ord) {
          results.push({ orderId: id, success: false, error: 'Order not found' });
          continue;
        }
        if (input.action === 'ACCEPT') {
          await this.transitionOrder(
            id,
            actorUserId,
            {
              targetStatus: 'ACCEPTED',
              expectedVersion: ord.version || 1,
              pickerName: input.pickerName,
              idempotencyKey: input.idempotencyKey ? `${input.idempotencyKey}:${id}` : undefined,
            },
            actorRole,
            actorName
          );
          results.push({ orderId: id, orderNumber: ord.orderNumber, success: true });
        } else {
          if (!input.pickerName?.trim()) {
            throw new BadRequestError('Picker name is required');
          }
          await this.updateOrderDetails(id, actorUserId, actorRole, {
            expectedVersion: ord.version || 1,
            pickerName: input.pickerName.trim(),
          });
          results.push({ orderId: id, orderNumber: ord.orderNumber, success: true });
        }
      } catch (err: any) {
        results.push({
          orderId: id,
          success: false,
          error: err?.message || 'Action failed',
        });
      }
    }

    return {
      total: input.orderIds.length,
      succeeded: results.filter((r) => r.success).length,
      failed: results.filter((r) => !r.success).length,
      results,
    };
  }

  /**
   * Reassigns an order's Dark Store hub cleanly (used from Exceptions when unassigned or pincode-mismatched).
   */
  public static async reassignStore(
    orderId: string,
    storeId: string,
    actorUserId: string,
    actorRole: 'ADMIN' | 'OMS_OPERATOR',
    actorName: string
  ): Promise<Record<string, any>> {
    const store = await StoreModel.findOne({ storeId }).lean();
    if (!store) {
      throw new NotFoundError(`Dark Store "${storeId}" not found`);
    }
    const order = await OrderModel.findById(orderId);
    if (!order) {
      throw new NotFoundError('Order not found');
    }
    const prevStoreId = order.storeId;
    order.storeId = store.storeId;
    order.modifiedByName = actorName;
    order.version = (order.version || 1) + 1;
    await order.save();

    await auditService.recordEvent({
      eventType: 'OMS_ORDER_UPDATED',
      actorId: actorUserId,
      actorRole,
      resourceId: order._id.toString(),
      resourceType: 'ORDER',
      payload: {
        action: 'REASSIGN_STORE',
        fromStoreId: prevStoreId,
        toStoreId: store.storeId,
      },
    });

    realtimeService.emitOrderUpdated(order.userId.toString(), order);
    return this.getOmsOrderById(order._id.toString());
  }

  /**
   * Actionable Operational Exceptions feed (never auto-cancels or auto-refunds without operator approval).
   */
  public static async listExceptions(storeId?: string): Promise<Array<Record<string, any>>> {
    const filter: Record<string, any> = {
      status: { $nin: ['CANCELLED', 'REJECTED', 'REFUNDED', 'RETURNED'] },
    };
    if (storeId && storeId !== 'ALL' && storeId !== 'UNASSIGNED') {
      filter.storeId = storeId;
    }

    const raw = await OrderModel.find(filter).sort({ placedAt: 1 }).limit(300).lean();
    const hydrated = await this.hydrateOrdersForOps(raw);
    const exceptions: Array<Record<string, any>> = [];

    for (const o of hydrated) {
      const reasons: Array<{ type: string; severity: 'HIGH' | 'MEDIUM'; message: string }> = [];

      if (o.status === 'DELIVERY_FAILED') {
        reasons.push({
          type: 'DELIVERY_FAILED',
          severity: 'HIGH',
          message: o.deliveryFailedReason || 'Rider reported failed handover',
        });
      }
      if (o.status === 'ON_HOLD') {
        reasons.push({
          type: 'ON_HOLD',
          severity: 'MEDIUM',
          message: o.onHoldReason || 'Order placed on manual hold',
        });
      }
      if (o.unassignedStore) {
        reasons.push({
          type: 'UNASSIGNED_STORE',
          severity: 'HIGH',
          message: o.expectedStoreId
            ? `No Dark Store assigned (PIN ${o.shippingAddressSnapshot?.postalCode} maps to ${o.expectedStoreId})`
            : `No Dark Store assigned and PIN ${o.shippingAddressSnapshot?.postalCode} unmapped`,
        });
      } else if (o.storeAssignmentMismatch && o.expectedStoreId) {
        reasons.push({
          type: 'STORE_MISMATCH',
          severity: 'MEDIUM',
          message: `Assigned to ${o.storeId}, but PIN ${o.shippingAddressSnapshot?.postalCode} belongs to ${o.expectedStoreId}`,
        });
      }
      if (o.isLate && !HISTORY_STATUS_SET.has(o.status)) {
        const staleDays = Math.floor(o.ageMinutes / 1440);
        reasons.push({
          type: staleDays >= 1 ? 'STALE_ORDER' : 'SLA_BREACH',
          severity: staleDays >= 1 ? 'HIGH' : 'MEDIUM',
          message:
            staleDays >= 1
              ? `Stale order (${staleDays}d old) still in "${o.statusLabel}"`
              : `SLA breached (${o.ageMinutes}m elapsed vs ${SLA_TARGET_MINUTES}m target)`,
        });
      }
      if ((o.items || []).some((it: any) => it.itemStatus === 'SHORTAGE')) {
        reasons.push({
          type: 'SHORT_PICK',
          severity: 'HIGH',
          message: 'One or more items marked short during picking',
        });
      }
      if (['OUT_FOR_DELIVERY', 'DISPATCHED'].includes(o.status) && !o.allItemsPicked) {
        reasons.push({
          type: 'MISSING_PICK_VERIFICATION',
          severity: 'MEDIUM',
          message: `Dispatched with ${o.pickedCount}/${o.totalLines} picking lines verified`,
        });
      }
      if (o.status === 'PENDING_PAYMENT' && o.ageMinutes > 30) {
        reasons.push({
          type: 'PAYMENT_MISMATCH',
          severity: 'MEDIUM',
          message: 'Payment pending beyond 30 minutes',
        });
      }

      if (reasons.length > 0 && (storeId !== 'UNASSIGNED' || o.unassignedStore)) {
        exceptions.push({
          order: o,
          primaryType: reasons[0]!.type,
          severity: reasons.some((r) => r.severity === 'HIGH') ? 'HIGH' : 'MEDIUM',
          reasons,
        });
      }
    }

    return exceptions;
  }

  /**
   * Real DB-aggregated Dark Store Operational Reports (IST buckets, zero synthetic metrics).
   */
  public static async getReports(storeId?: string, days = 7): Promise<Record<string, any>> {
    const windowDays = Math.min(30, Math.max(1, Number(days) || 7));
    const sinceUtc = new Date(Date.now() - windowDays * 24 * 60 * 60 * 1000);
    const { startUtc: todayIstStart, endUtc: todayIstEnd } = getIstDayBounds();

    const filter: Record<string, any> = { placedAt: { $gte: sinceUtc } };
    if (storeId && storeId !== 'ALL') filter.storeId = storeId;

    const orders = await OrderModel.find(filter).lean();
    const hourlyBuckets = Array.from({ length: 24 }, (_, hour) => ({ hour, count: 0 }));

    let deliveredCount = 0;
    let onTimeCount = 0;
    let cancelledCount = 0;
    let deliveredRevenueNetPaise = 0;
    let totalRefundedPaise = 0;
    let todayRevenueNetPaise = 0;
    const pickDurationsMin: number[] = [];
    const dispatchDurationsMin: number[] = [];
    const shortageMap = new Map<string, { name: string; count: number; qty: number }>();

    const IST_OFFSET_MS = 330 * 60 * 1000;

    for (const o of orders) {
      const placed = new Date(o.placedAt || o.createdAt);
      const istHour = new Date(placed.getTime() + IST_OFFSET_MS).getUTCHours();
      const bucket = hourlyBuckets[istHour];
      if (bucket) bucket.count += 1;

      if (o.status === 'DELIVERED') {
        deliveredCount += 1;
        const net = Math.max(
          0,
          (o.pricingSnapshot?.totalPaise || 0) - (o.refundedAmountPaise || 0)
        );
        deliveredRevenueNetPaise += net;
        if (o.deliveredAt) {
          const totalMin = (new Date(o.deliveredAt).getTime() - placed.getTime()) / 60000;
          if (totalMin <= 90) onTimeCount += 1;
          if (o.deliveredAt >= todayIstStart && o.deliveredAt < todayIstEnd) {
            todayRevenueNetPaise += net;
          }
        }
      }
      if (['CANCELLED', 'REJECTED', 'FAILED'].includes(o.status)) {
        cancelledCount += 1;
      }
      totalRefundedPaise += o.refundedAmountPaise || 0;

      if (o.packedAt) {
        pickDurationsMin.push(
          Math.max(0, (new Date(o.packedAt).getTime() - placed.getTime()) / 60000)
        );
      }
      if (o.dispatchedAt && o.packedAt) {
        dispatchDurationsMin.push(
          Math.max(0, (new Date(o.dispatchedAt).getTime() - new Date(o.packedAt).getTime()) / 60000)
        );
      }

      for (const it of o.items || []) {
        if (it.itemStatus === 'SHORTAGE') {
          const k = it.productId.toString();
          const cur = shortageMap.get(k) || { name: it.name, count: 0, qty: 0 };
          cur.count += 1;
          cur.qty += it.quantity;
          shortageMap.set(k, cur);
        }
      }
    }

    const avg = (arr: number[]) =>
      arr.length ? Math.round((arr.reduce((a, b) => a + b, 0) / arr.length) * 10) / 10 : null;

    return {
      windowDays,
      totalOrders: orders.length,
      deliveredCount,
      cancelledCount,
      cancellationRatePercent: orders.length
        ? Math.round((cancelledCount / orders.length) * 1000) / 10
        : 0,
      onTimeRatePercent: deliveredCount
        ? Math.round((onTimeCount / deliveredCount) * 1000) / 10
        : null,
      avgPackMinutes: avg(pickDurationsMin),
      avgDispatchMinutes: avg(dispatchDurationsMin),
      deliveredRevenueNetPaise,
      todayRevenueNetPaise,
      totalRefundedPaise,
      hourlyOrdersIst: hourlyBuckets,
      topShortages: Array.from(shortageMap.values())
        .sort((a, b) => b.count - a.count)
        .slice(0, 8),
    };
  }

  /**
   * Search customers & saved addresses for New Desk Order flow.
   */
  public static async searchCustomers(q?: string): Promise<Array<Record<string, any>>> {
    const query: Record<string, any> = { role: 'CUSTOMER', isActive: true };
    if (q?.trim()) {
      const rx = new RegExp(q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      query.$or = [{ name: rx }, { email: rx }, { phone: rx }];
    }
    const users = await UserModel.find(query).select('name email phone').limit(15).lean();
    const userIds = users.map((u) => u._id);
    const addresses = userIds.length
      ? await AddressModel.find({ userId: { $in: userIds } })
          .sort({ isDefault: -1 })
          .lean()
      : [];
    const addrByUser = new Map<string, any[]>();
    for (const a of addresses) {
      const k = a.userId.toString();
      if (!addrByUser.has(k)) addrByUser.set(k, []);
      addrByUser.get(k)!.push(a);
    }

    return users.map((u: any) => ({
      id: u._id.toString(),
      name: u.name,
      email: u.email,
      phone: u.phone || '',
      addresses: addrByUser.get(u._id.toString()) || [],
    }));
  }

  /**
   * Verifies operator/admin password for Lock Screen unlock.
   */
  public static async verifyOperatorPassword(userId: string, password: string): Promise<boolean> {
    if (!password) {
      throw new BadRequestError('Password is required to unlock the screen');
    }
    const user = await UserModel.findById(userId).select('passwordHash role');
    if (!user || !user.passwordHash) {
      throw new ForbiddenError('Re-authentication unavailable for this account');
    }
    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) {
      throw new AppError('INVALID_CREDENTIALS', 'Incorrect password', 401);
    }
    return true;
  }

  /**
   * Audit trail timeline for a specific order (who, what, when).
   */
  public static async getOrderTimeline(orderId: string): Promise<Array<Record<string, any>>> {
    if (!mongoose.Types.ObjectId.isValid(orderId)) {
      throw new BadRequestError('Invalid order ID');
    }
    const events = await AuditEventModel.find({
      resourceId: orderId,
    })
      .sort({ timestamp: -1 })
      .limit(100)
      .lean();

    const actorIds = Array.from(
      new Set(
        events
          .map((e: any) => e.actorId)
          .filter((id: string) => mongoose.Types.ObjectId.isValid(id))
      )
    );
    const users = actorIds.length
      ? await UserModel.find({ _id: { $in: actorIds } })
          .select('name email role')
          .lean()
      : [];
    const userById = new Map(users.map((u: any) => [u._id.toString(), u]));

    return events.map((e: any) => {
      const actor = userById.get(String(e.actorId));
      return {
        _id: e._id,
        sequenceNumber: e.sequenceNumber,
        timestamp: e.timestamp,
        eventType: e.eventType,
        actorId: e.actorId,
        actorName: actor?.name || e.actorRole || 'System',
        actorRole: e.actorRole,
        payload: e.payload || {},
      };
    });
  }

  /**
   * Live server-calculated price & serviceability quote for Manual Desk Order & Edit Items preview.
   */
  public static async getManualOrderQuote(input: {
    storeId?: string;
    postalCode?: string;
    items: Array<{ productId: string; quantity: number }>;
  }): Promise<Record<string, any>> {
    let targetStoreId = input.storeId;
    let serviceable = true;
    let areaStoreId: string | undefined;

    if (input.postalCode?.trim()) {
      const area = await ServiceAreaModel.findOne({
        pincode: input.postalCode.trim(),
        status: 'active',
      }).lean();
      if (area?.storeId) {
        areaStoreId = area.storeId;
        if (!targetStoreId) targetStoreId = area.storeId;
      } else {
        const directStore = await StoreModel.findOne({
          serviceablePincodes: input.postalCode.trim(),
          status: 'active',
        }).lean();
        if (directStore) {
          areaStoreId = directStore.storeId;
          if (!targetStoreId) targetStoreId = directStore.storeId;
        } else {
          serviceable = false;
        }
      }
    }

    const storeId = targetStoreId || (await InventoryService.getOrResolveDefaultStoreId());
    const darkStore = await StoreModel.findOne({ storeId }).lean();
    const { istNow } = getIstDayBounds();
    const cutoffHour = darkStore?.deliverySlots?.cutoffHour ?? 14;
    const recommendedSlot = istNow.getUTCHours() < cutoffHour ? 'EVENING' : 'MORNING';

    const pIds = (input.items || [])
      .map((i) => i.productId)
      .filter((id) => mongoose.Types.ObjectId.isValid(id));
    const prods = pIds.length ? await ProductModel.find({ _id: { $in: pIds } }).lean() : [];
    const prodMap = new Map(prods.map((p) => [p._id.toString(), p]));

    const pricingItems = (input.items || [])
      .map((it) => {
        const prod = prodMap.get(String(it.productId));
        if (!prod) return null;
        return {
          productId: prod._id.toString(),
          pricePaise: prod.pricePaise,
          quantity: Math.max(1, Math.floor(Number(it.quantity) || 1)),
        };
      })
      .filter((x): x is { productId: string; pricePaise: number; quantity: number } => Boolean(x));

    const pricing = PricingService.calculate(
      pricingItems,
      0,
      0,
      darkStore
        ? {
            deliveryFeePaise: darkStore.deliveryFeePaise,
            freeDeliveryThresholdPaise: darkStore.freeDeliveryThresholdPaise,
          }
        : undefined
    );

    return {
      storeId,
      storeName: darkStore?.name || storeId,
      areaStoreId,
      serviceable,
      recommendedSlot,
      cutoffHour,
      pricing,
    };
  }
}
