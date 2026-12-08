import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { OrderModel, IOrder, OrderStatus } from '../orders/order.model.js';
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

export class OmsService {
  public static async listOmsOrders(filters?: {
    status?: string;
    storeId?: string;
    slot?: string;
  }) {
    const query: Record<string, any> = {};
    if (filters?.status && filters.status !== 'ALL') {
      query.status = filters.status;
    }
    if (filters?.storeId && filters.storeId !== 'ALL') {
      query.storeId = filters.storeId;
    }
    if (filters?.slot && filters.slot !== 'ALL') {
      query.deliverySlot = filters.slot;
    }

    const orders = await OrderModel.find(query)
      .sort({ createdAt: 1 }) // Oldest active orders surface cleanly at top for FIFO SLA
      .limit(250)
      .lean();

    const nowMs = Date.now();
    return orders.map((o: any) => ({
      ...o,
      ageMinutes: Math.max(0, Math.floor((nowMs - new Date(o.placedAt || o.createdAt).getTime()) / 60000)),
    }));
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
    }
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
      const { OrderService } = await import('../orders/order.service.js');
      return OrderService.cancelOrder(orderId, actorUserId, 'ADMIN', input.notes || 'Cancelled by Company OMS');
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
      actorRole: 'ADMIN',
      resourceId: updated._id.toString(),
      resourceType: 'ORDER',
      payload: {
        orderNumber: updated.orderNumber,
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
    }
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
      const isCod = input.paymentMethod === 'COD';

      const order = await OrderModel.create({
        orderNumber,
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
        actorRole: 'ADMIN',
        resourceId: order._id.toString(),
        resourceType: 'ORDER',
        payload: {
          orderNumber,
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
