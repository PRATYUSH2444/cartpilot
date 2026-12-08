import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { OrderModel, IOrder, OrderStatus } from '../orders/order.model.js';
import { OrderService } from '../orders/order.service.js';
import { ApprovalModel } from '../approvals/approval.model.js';
import { MerchantLotModel } from '../orders/merchant-lot.model.js';
import { ProductModel } from '../catalog/product.model.js';
import { UserModel } from '../users/user.model.js';
import { MerchantModel } from '../merchants/merchant.model.js';
import { StoreModel } from '../location/models.js';
import { PaymentModel } from '../payments/payment.model.js';
import { PaymentService } from '../payments/payment.service.js';
import { PricingService } from '../pricing/pricing.service.js';
import { InventoryService } from '../inventory/inventory.service.js';
import { InventoryItemModel } from '../inventory/inventory-item.model.js';
import { InventoryBatchModel } from '../inventory/inventory-batch.model.js';
import { SubstitutionRequestModel, ISubstitutionRequest } from './substitution-request.model.js';
import { auditService } from '../audit/audit.service.js';
import { realtimeService } from '../realtime/websocket.service.js';
import { notificationService } from '../notifications/notification.service.js';
import {
  AppError,
  BadRequestError,
  ForbiddenError,
  NotFoundError,
} from '../../common/errors/app-error.js';

const OMS_ALLOWED_TRANSITIONS: Record<string, OrderStatus[]> = {
  PENDING_PAYMENT: ['CONFIRMED', 'CANCELLED'],
  PAID: ['CONFIRMED', 'ACCEPTED', 'CANCELLED'],
  CONFIRMED: ['ACCEPTED', 'PACKING', 'CANCELLED'],
  ACCEPTED: ['PREPARING', 'PACKING', 'CANCELLED'],
  PREPARING: ['PACKING', 'PACKED', 'CANCELLED'],
  PACKING: ['PACKED', 'CANCELLED'],
  PACKED: ['READY_FOR_HANDOVER', 'DISPATCHED', 'OUT_FOR_DELIVERY', 'CANCELLED'],
  READY_FOR_HANDOVER: ['DISPATCHED', 'OUT_FOR_DELIVERY', 'CANCELLED'],
  DISPATCHED: ['OUT_FOR_DELIVERY', 'DELIVERED'],
  OUT_FOR_DELIVERY: ['DELIVERED'],
};

const NEXT_STAGE_STEP: Record<string, { label: string; targetStatus: OrderStatus } | null> = {
  PENDING_PAYMENT: { label: 'Confirm Order', targetStatus: 'CONFIRMED' },
  PAID: { label: 'Accept Order', targetStatus: 'ACCEPTED' },
  CONFIRMED: { label: 'Accept Order', targetStatus: 'ACCEPTED' },
  ACCEPTED: { label: 'Start Picking / Packing', targetStatus: 'PACKING' },
  PREPARING: { label: 'Mark Packed & Gen OTP', targetStatus: 'PACKED' },
  PACKING: { label: 'Mark Packed & Gen OTP', targetStatus: 'PACKED' },
  PACKED: { label: 'Dispatch Rider', targetStatus: 'OUT_FOR_DELIVERY' },
  READY_FOR_HANDOVER: { label: 'Dispatch Rider', targetStatus: 'OUT_FOR_DELIVERY' },
  DISPATCHED: { label: 'Verify OTP & Deliver', targetStatus: 'DELIVERED' },
  OUT_FOR_DELIVERY: { label: 'Verify OTP & Deliver', targetStatus: 'DELIVERED' },
};

export class OmsService {
  public static async getSummary(storeId?: string) {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const filter: Record<string, any> = {};
    if (storeId && storeId !== 'ALL') filter.storeId = storeId;

    const [orders, activeLots, pendingApprovals, pendingSubstitutions] = await Promise.all([
      OrderModel.find(filter).select('status pricingSnapshot createdAt placedAt').lean(),
      MerchantLotModel.countDocuments({ status: { $ne: 'COLLECTED' } }),
      ApprovalModel.countDocuments({ status: 'PENDING', expiresAt: { $gt: new Date() } }),
      SubstitutionRequestModel.countDocuments({ status: 'PENDING' }),
    ]);

    const summary = {
      totalOrders: orders.length,
      newOrders: 0,
      accepted: 0,
      packing: 0,
      packed: 0,
      outForDelivery: 0,
      delivered: 0,
      cancelled: 0,
      todayRevenuePaise: 0,
      activeLots,
      pendingApprovals,
      pendingSubstitutions,
    };

    for (const o of orders) {
      if (['PENDING_PAYMENT', 'PAID', 'CONFIRMED'].includes(o.status)) summary.newOrders++;
      else if (o.status === 'ACCEPTED') summary.accepted++;
      else if (['PREPARING', 'PACKING'].includes(o.status)) summary.packing++;
      else if (['PACKED', 'READY_FOR_HANDOVER'].includes(o.status)) summary.packed++;
      else if (['DISPATCHED', 'OUT_FOR_DELIVERY'].includes(o.status)) summary.outForDelivery++;
      else if (o.status === 'DELIVERED') summary.delivered++;
      else if (['CANCELLED', 'REJECTED', 'FAILED', 'REFUNDED'].includes(o.status)) summary.cancelled++;

      const placed = new Date(o.placedAt || o.createdAt);
      if (placed >= startOfDay && !['CANCELLED', 'REJECTED', 'FAILED'].includes(o.status)) {
        summary.todayRevenuePaise += o.pricingSnapshot?.totalPaise || 0;
      }
    }

    return summary;
  }

  public static async listOmsOrders(filters?: {
    status?: string;
    storeId?: string;
    slot?: string;
  }): Promise<Array<Record<string, any>>> {
    const query: Record<string, any> = {};
    if (filters?.status && filters.status !== 'ALL') {
      if (filters.status === 'NEW') query.status = { $in: ['PENDING_PAYMENT', 'PAID', 'CONFIRMED'] };
      else query.status = filters.status;
    }
    if (filters?.storeId && filters.storeId !== 'ALL') {
      query.storeId = filters.storeId;
    }
    if (filters?.slot && filters.slot !== 'ALL') {
      query.deliverySlot = filters.slot;
    }

    const orders = await OrderModel.find(query)
      .sort({ createdAt: -1 })
      .limit(250)
      .lean();

    const orderIds = orders.map((o: any) => o._id);
    const payments = orderIds.length
      ? await PaymentModel.find({ orderId: { $in: orderIds } }).lean()
      : [];
    const paymentByOrderId = new Map(payments.map((p: any) => [p.orderId.toString(), p]));

    const nowMs = Date.now();
    return orders.map((o: any) => {
      const pay: any = paymentByOrderId.get(o._id.toString());
      return {
        ...o,
        tokenNumber: o.tokenNumber || `TKN-${String(o.orderNumber || '').slice(-3) || '100'}`,
        nextStep: NEXT_STAGE_STEP[o.status] || null,
        paymentMethod: o.paymentMethod || pay?.method || 'ONLINE',
        paymentStatus: pay?.status || (o.status === 'PENDING_PAYMENT' ? 'PENDING' : 'PAID'),
        ageMinutes: Math.max(0, Math.floor((nowMs - new Date(o.placedAt || o.createdAt).getTime()) / 60000)),
      };
    });
  }

  public static async getOmsOrderById(orderId: string): Promise<Record<string, any>> {
    if (!mongoose.Types.ObjectId.isValid(orderId)) {
      throw new BadRequestError('Invalid order ID');
    }
    const order = await OrderModel.findById(orderId).lean();
    if (!order) {
      throw new NotFoundError('Order not found');
    }
    const pay = await PaymentModel.findOne({ orderId: order._id }).lean();
    const nowMs = Date.now();
    return {
      ...order,
      tokenNumber: order.tokenNumber || `TKN-${String(order.orderNumber || '').slice(-3) || '100'}`,
      nextStep: NEXT_STAGE_STEP[order.status] || null,
      paymentMethod: order.paymentMethod || pay?.method || 'ONLINE',
      paymentStatus: pay?.status || (order.status === 'PENDING_PAYMENT' ? 'PENDING' : 'PAID'),
      ageMinutes: Math.max(0, Math.floor((nowMs - new Date(order.placedAt || order.createdAt).getTime()) / 60000)),
    };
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

    const [invItems, batches] = await Promise.all([
      InventoryItemModel.find({ storeId, productId: { $in: productIds } }).lean(),
      InventoryBatchModel.find({
        storeId,
        productId: { $in: productIds },
        status: 'ACTIVE',
        qtyRemaining: { $gt: 0 },
      })
        .sort({ expiryDate: 1, createdAt: 1 })
        .lean(),
    ]);

    const invMap = new Map(invItems.map((i) => [i.productId.toString(), i]));
    const batchMap = new Map<string, any[]>();
    for (const b of batches) {
      const k = b.productId.toString();
      if (!batchMap.has(k)) batchMap.set(k, []);
      batchMap.get(k)!.push(b);
    }

    const lines = order.items.map((it) => {
      const pid = it.productId.toString();
      const inv = invMap.get(pid);
      const itemBatches = batchMap.get(pid) || [];
      return {
        productId: pid,
        name: it.name,
        quantity: it.quantity,
        packageSize: it.packageSize,
        packageUnit: it.packageUnit,
        unitPricePaise: it.unitPricePaise,
        subtotalPaise: it.subtotalPaise,
        binLocation: itemBatches[0]?.binLocation || inv?.defaultBinLocation || 'A1-01',
        fefoBatches: itemBatches.slice(0, 3).map((b) => ({
          batchNumber: b.batchNumber,
          binLocation: b.binLocation,
          qtyRemaining: b.qtyRemaining,
          expiryDate: b.expiryDate,
        })),
      };
    });

    return {
      order,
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
   * Optimistic-locked OMS state transition + picker/rider assignment + OTP handover generation/verification.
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
      notes?: string;
    },
    actorRole: 'ADMIN' | 'OMS_OPERATOR' = 'ADMIN'
  ): Promise<IOrder> {
    if (!mongoose.Types.ObjectId.isValid(orderId)) {
      throw new BadRequestError('Invalid order ID');
    }
    if (!Number.isInteger(input.expectedVersion) || input.expectedVersion < 1) {
      throw new BadRequestError('expectedVersion integer is required for optimistic concurrency control');
    }

    const existing = await OrderModel.findById(orderId);
    if (!existing) {
      throw new NotFoundError('Order not found');
    }

    if ((existing.version || 1) !== input.expectedVersion) {
      throw new AppError(
        'OPTIMISTIC_LOCK_CONFLICT',
        `Concurrency conflict: Order ${existing.orderNumber} was modified by another operator (expected v${input.expectedVersion}, found v${existing.version || 1}). Please refresh.`,
        409
      );
    }

    const allowed = OMS_ALLOWED_TRANSITIONS[existing.status] || [];
    if (!allowed.includes(input.targetStatus)) {
      throw new BadRequestError(
        `Invalid OMS transition from "${existing.status}" to "${input.targetStatus}". Allowed: ${allowed.join(', ') || 'None (terminal state)'}`
      );
    }

    if (
      input.targetStatus === 'DELIVERED' &&
      input.verifyOtp &&
      existing.handoverOtp &&
      input.handoverOtp?.trim() !== existing.handoverOtp
    ) {
      throw new BadRequestError('Invalid customer handover OTP');
    }

    const updates: Record<string, any> = {
      status: input.targetStatus,
    };

    if (input.pickerName !== undefined) updates.pickerName = input.pickerName.trim();
    if (input.riderName !== undefined) updates.riderName = input.riderName.trim();
    if (input.riderPhone !== undefined) updates.riderPhone = input.riderPhone.trim();
    if (input.deliverySlot !== undefined) updates.deliverySlot = input.deliverySlot;
    if (input.notes !== undefined) updates.internalNotes = input.notes.trim().slice(0, 1000);

    if (['PACKED', 'READY_FOR_HANDOVER'].includes(input.targetStatus)) {
      updates.packedAt = existing.packedAt || new Date();
      updates.fulfilmentStatus = 'PACKED';
      if (!existing.handoverOtp) {
        updates.handoverOtp = String(Math.floor(1000 + Math.random() * 9000));
      }
    } else if (['DISPATCHED', 'OUT_FOR_DELIVERY'].includes(input.targetStatus)) {
      updates.dispatchedAt = existing.dispatchedAt || new Date();
      updates.fulfilmentStatus = 'OUT_FOR_DELIVERY';
      if (!existing.handoverOtp) {
        updates.handoverOtp = String(Math.floor(1000 + Math.random() * 9000));
      }
    } else if (input.targetStatus === 'DELIVERED') {
      updates.fulfilmentStatus = 'DELIVERED';
      updates.deliveredAt = new Date();
    }

    if (input.targetStatus === 'CANCELLED') {
      return OrderService.cancelOrder(orderId, actorUserId, actorRole, input.notes || 'Cancelled by Company OMS');
    }

    // Ensure stock reservation is permanently consumed once accepted/packing starts
    if (existing.reservationId && ['ACCEPTED', 'PREPARING', 'PACKING', 'PACKED'].includes(input.targetStatus)) {
      await InventoryService.consumeReservation(existing.reservationId).catch(() => null);
    }

    const updated = await OrderModel.findOneAndUpdate(
      { _id: existing._id, version: input.expectedVersion },
      { $set: updates, $inc: { version: 1 } },
      { new: true }
    );

    if (!updated) {
      throw new AppError(
        'OPTIMISTIC_LOCK_CONFLICT',
        `Concurrent update detected on ${existing.orderNumber}. Please refresh queue.`,
        409
      );
    }

    if (input.targetStatus === 'DELIVERED') {
      void (async () => {
        try {
          const user = await UserModel.findById(updated.userId);
          const cleanEmail =
            user?.email && !user.email.endsWith('.local') && !user.email.endsWith('@cartpilot.local')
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

    await auditService.recordEvent({
      eventType: 'DELIVERY_STATUS_UPDATED',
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
      },
    });

    realtimeService.emitOrderUpdated(updated.userId.toString(), updated);
    return updated;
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
        ...(input.shippingAddress.name !== undefined ? { name: input.shippingAddress.name.trim() } : {}),
        ...(input.shippingAddress.phone !== undefined ? { phone: input.shippingAddress.phone.trim() } : {}),
        ...(input.shippingAddress.street !== undefined ? { street: input.shippingAddress.street.trim() } : {}),
        ...(input.shippingAddress.city !== undefined ? { city: input.shippingAddress.city.trim() } : {}),
        ...(input.shippingAddress.state !== undefined ? { state: input.shippingAddress.state.trim() } : {}),
        ...(input.shippingAddress.postalCode !== undefined ? { postalCode: input.shippingAddress.postalCode.trim() } : {}),
      };
    }

    if (input.deliverySlot !== undefined) {
      if (input.deliverySlot !== 'MORNING' && input.deliverySlot !== 'EVENING') {
        throw new BadRequestError('deliverySlot must be MORNING or EVENING');
      }
      order.deliverySlot = input.deliverySlot;
    }
    if (input.deliveryNote !== undefined) order.deliveryNote = input.deliveryNote.trim().slice(0, 500);
    if (input.internalNotes !== undefined) order.internalNotes = input.internalNotes.trim().slice(0, 1000);
    if (input.pickerName !== undefined) order.pickerName = input.pickerName.trim();
    if (input.riderName !== undefined) order.riderName = input.riderName.trim();
    if (input.riderPhone !== undefined) order.riderPhone = input.riderPhone.trim();

    if (input.items !== undefined) {
      const editableItemStatuses = new Set(['PAID', 'CONFIRMED', 'ACCEPTED', 'PREPARING', 'PACKING']);
      if (!editableItemStatuses.has(order.status)) {
        throw new BadRequestError(
          `Order line items can only be edited while pre-pack (${Array.from(editableItemStatuses).join(', ')})`
        );
      }
      if (!Array.isArray(input.items) || input.items.length === 0) {
        throw new BadRequestError('Order must contain at least one item (use Cancel Order instead)');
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
        mergedNewQtyByPid.set(rawLine.productId, (mergedNewQtyByPid.get(rawLine.productId) || 0) + qty);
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
      $or: [{ email: cleanEmail }, ...(input.customerPhone ? [{ phone: input.customerPhone.trim() }] : [])],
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
      const qty = Math.max(1, Math.floor(Number(line.quantity)));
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

      pricingItems.push({ productId: prod._id.toString(), pricePaise: prod.pricePaise, quantity: qty });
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
          email: cleanEmail.endsWith('.com') && !cleanEmail.includes('@phone.cartpilot.com') ? cleanEmail : undefined,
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

      realtimeService.emitOrderUpdated(customer._id.toString(), order);

      return {
        order,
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
      throw new BadRequestError(`Substitutions only allowed before PACKED (current: ${order.status})`);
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

    const subQty = Math.max(1, Math.floor(Number(input.substituteQty || origLine.quantity)));
    if (subProduct.availableStock < subQty) {
      throw new BadRequestError(`Insufficient substitute stock (${subProduct.availableStock} left)`);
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

    realtimeService.emitToUser(order.userId.toString(), 'substitution:requested', reqDoc.toObject());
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
    shopperUserId: string,
    decision: 'APPROVE' | 'REJECT'
  ) {
    if (!['APPROVE', 'REJECT'].includes(decision)) {
      throw new BadRequestError('decision must be APPROVE or REJECT');
    }
    const subReq = await SubstitutionRequestModel.findById(reqId);
    if (!subReq) {
      throw new NotFoundError('Substitution request not found');
    }
    if (subReq.userId.toString() !== shopperUserId) {
      throw new ForbiddenError('You can only respond to substitutions on your own orders');
    }
    if (subReq.status !== 'PENDING') {
      throw new BadRequestError(`Substitution request already resolved (${subReq.status})`);
    }

    const order = await OrderModel.findById(subReq.orderId);
    if (!order) {
      throw new NotFoundError('Parent order not found');
    }

    if (decision === 'APPROVE') {
      const storeId = order.storeId || (await InventoryService.getOrResolveDefaultStoreId());
      const subProd = await ProductModel.findById(subReq.substituteProductId);
      if (!subProd || subProd.availableStock < subReq.substituteQty) {
        throw new BadRequestError('Substitute item is no longer available in stock');
      }

      // Restore original item back to Dark Store shelf + deduct substitute item cleanly
      await InventoryService.adjustStock({
        storeId,
        productId: subReq.originalProductId.toString(),
        type: 'RETURNED',
        quantityDelta: subReq.originalQty,
        reason: `Pre-pack substitution swap out (${order.orderNumber})`,
        actorId: shopperUserId,
      });

      await InventoryService.adjustStock({
        storeId,
        productId: subReq.substituteProductId.toString(),
        type: 'ADJUSTED',
        quantityDelta: -subReq.substituteQty,
        reason: `Pre-pack substitution swap in (${order.orderNumber})`,
        actorId: shopperUserId,
      });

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
      order.version = (order.version || 1) + 1;
      await order.save();
    }

    subReq.status = decision === 'APPROVE' ? 'APPROVED' : 'REJECTED';
    subReq.respondedAt = new Date();
    await subReq.save();

    await auditService.recordEvent({
      eventType: 'ORDER_SUBSTITUTION_DECIDED',
      actorId: shopperUserId,
      actorRole: 'CUSTOMER',
      resourceId: order._id.toString(),
      resourceType: 'ORDER',
      payload: {
        substitutionRequestId: subReq._id.toString(),
        decision,
      },
    });

    realtimeService.emitToUser(order.userId.toString(), 'substitution:decided', subReq.toObject());
    realtimeService.emitOrderUpdated(order.userId.toString(), order);
    return { substitution: subReq, order };
  }
}
