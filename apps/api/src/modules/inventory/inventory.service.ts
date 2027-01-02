import mongoose from 'mongoose';
import { StockReservationModel, IStockReservation } from './stock-reservation.model.js';
import { InventoryItemModel, IInventoryItem } from './inventory-item.model.js';
import { InventoryBatchModel, IInventoryBatch } from './inventory-batch.model.js';
import { InventoryLedgerModel, InventoryLedgerType } from './inventory-ledger.model.js';
import { ProductModel } from '../catalog/product.model.js';
import { StoreModel, ServiceAreaModel } from '../location/models.js';
import { AppError, BadRequestError, NotFoundError } from '../../common/errors/app-error.js';
import { logger } from '../../common/logging/logger.js';
import { auditService } from '../audit/audit.service.js';
import { realtimeService } from '../realtime/websocket.service.js';

export interface ReservationItemInput {
  productId: string | mongoose.Types.ObjectId;
  quantity: number;
}

export interface ReceiveLineInput {
  productId: string | mongoose.Types.ObjectId;
  acceptedQty: number;
  batchNumber: string;
  expiryDate?: Date;
  binLocation: string;
  supplyPricePaise?: number;
}

export class InventoryService {
  public static readonly RESERVATION_TTL_MS = 15 * 60 * 1000; // 15 Minutes TTL

  /**
   * Resolves the active default Dark Store ID (falls back to first active store or 'store_hub_01').
   */
  public static async getOrResolveDefaultStoreId(preferredPincode?: string): Promise<string> {
    if (preferredPincode) {
      const area = await ServiceAreaModel.findOne({
        pincode: preferredPincode.trim(),
        status: 'active',
        storeId: { $exists: true, $ne: '' },
      }).lean();
      if (area?.storeId) {
        return area.storeId;
      }
      const pincodeStore = await StoreModel.findOne({
        status: 'active',
        serviceablePincodes: preferredPincode.trim(),
      }).lean();
      if (pincodeStore?.storeId) {
        return pincodeStore.storeId;
      }
    }

    const defaultStore =
      (await StoreModel.findOne({ status: 'active', isDefault: true }).lean()) ||
      (await StoreModel.findOne({ status: 'active' }).sort({ createdAt: 1 }).lean());

    if (defaultStore?.storeId) {
      return defaultStore.storeId;
    }

    // Ensure at least one company Dark Store exists cleanly
    const created = await StoreModel.findOneAndUpdate(
      { storeId: 'store_hub_01' },
      {
        $setOnInsert: {
          storeId: 'store_hub_01',
          code: 'DS-HUB-01',
          name: 'SMARTCART Central Dark Store',
          address: 'Dark Store Fulfillment Hub #01, Bengaluru',
          city: 'Bengaluru',
          state: 'Karnataka',
          lat: 12.9716,
          lng: 77.5946,
          serviceRadiusKm: 30,
          isDefault: true,
          status: 'active',
        },
      },
      { upsert: true, returnDocument: 'after' }
    ).lean();
    return created.storeId;
  }

  /**
   * Ensures an InventoryItem record exists for (storeId, productId), lazily migrating from ProductModel
   * on first access and recording an initial baseline ledger entry if needed.
   */
  public static async ensureStoreInventoryItem(
    storeId: string,
    productId: string | mongoose.Types.ObjectId,
    session?: mongoose.ClientSession
  ): Promise<IInventoryItem> {
    const sessOpt = session ? { session } : {};
    const pId = new mongoose.Types.ObjectId(productId);
    let item = await InventoryItemModel.findOne({ storeId, productId: pId }, null, sessOpt);
    if (item) {
      return item;
    }

    const product = await ProductModel.findById(pId, null, sessOpt).lean();
    if (!product) {
      throw new NotFoundError(`Product not found: ${productId}`);
    }

    // Check if another store already holds ledgered stock for this product
    const existingAnyStore = await InventoryItemModel.findOne(
      { productId: pId },
      null,
      sessOpt
    ).lean();
    const initialAvailable = existingAnyStore ? 0 : Math.max(0, product.availableStock || 0);
    const initialReserved = existingAnyStore ? 0 : Math.max(0, product.reservedStock || 0);
    const initialOnHand = initialAvailable + initialReserved;

    try {
      const createdItem = new InventoryItemModel({
        storeId,
        productId: pId,
        supplierId: product.merchantId,
        onHand: initialOnHand,
        reserved: initialReserved,
        damaged: 0,
        expired: 0,
        inTransit: 0,
        returned: 0,
        defaultBinLocation: 'A1-01',
      });
      await createdItem.save(sessOpt);
      item = createdItem;

      if (initialOnHand > 0) {
        const batch = new InventoryBatchModel({
          storeId,
          productId: pId,
          supplierId: product.merchantId,
          batchNumber: `BASE-${pId.toString().slice(-6).toUpperCase()}`,
          binLocation: 'A1-01',
          expiryDate: new Date(Date.now() + (product.shelfLifeDays || 30) * 24 * 60 * 60 * 1000),
          unitSupplyPricePaise:
            product.supplyPricePaise ?? Math.round((product.pricePaise || 0) * 0.8),
          initialQty: initialOnHand,
          qtyRemaining: initialOnHand,
          status: 'ACTIVE',
        });
        await batch.save(sessOpt);

        const ledgerEntry = new InventoryLedgerModel({
          storeId,
          productId: pId,
          supplierId: product.merchantId,
          batchId: batch._id,
          batchNumber: batch.batchNumber,
          type: 'RECEIVED',
          quantityDelta: initialOnHand,
          reservedDelta: 0,
          onHandBefore: 0,
          onHandAfter: initialOnHand,
          reservedBefore: 0,
          reservedAfter: initialReserved,
          unitSupplyPricePaise: batch.unitSupplyPricePaise,
          actorId: 'SYSTEM',
          actorRole: 'SYSTEM',
          reason: 'Initial Dark Store inventory baseline sync',
          referenceType: 'BASELINE',
          referenceId: batch.batchNumber,
        });
        await ledgerEntry.save(sessOpt);
      }

      return item;
    } catch (err: any) {
      if (err?.code === 11000) {
        const found = await InventoryItemModel.findOne({ storeId, productId: pId }, null, sessOpt);
        if (found) return found;
      }
      throw err;
    }
  }

  /**
   * Synchronizes aggregate sellable stock back to ProductModel so search/catalog/cart stay strictly accurate.
   */
  public static async syncProductAggregateStock(
    productId: string | mongoose.Types.ObjectId,
    session?: mongoose.ClientSession
  ): Promise<{ onHand: number; reserved: number; availableStock: number }> {
    const sessOpt = session ? { session } : {};
    const pId = new mongoose.Types.ObjectId(productId);
    const rows = await InventoryItemModel.find({ productId: pId }, null, sessOpt).lean();
    if (rows.length === 0) {
      const p = await ProductModel.findById(pId, 'availableStock reservedStock', sessOpt).lean();
      return {
        onHand: (p?.availableStock || 0) + (p?.reservedStock || 0),
        reserved: p?.reservedStock || 0,
        availableStock: p?.availableStock || 0,
      };
    }

    const totalOnHand = rows.reduce((sum, r) => sum + Math.max(0, r.onHand || 0), 0);
    const totalReserved = rows.reduce((sum, r) => sum + Math.max(0, r.reserved || 0), 0);
    const availableStock = Math.max(0, totalOnHand - totalReserved);

    await ProductModel.updateOne(
      { _id: pId },
      { $set: { availableStock, reservedStock: totalReserved } },
      sessOpt
    );

    return { onHand: totalOnHand, reserved: totalReserved, availableStock };
  }

  /**
   * Resolves sellable stock (onHand - reserved) scoped to a single Dark Store for a batch of products.
   * Mirrors `ensureStoreInventoryItem`: if any store already holds ledgered stock for a product and
   * `storeId` has no inventory row, `storeId` is treated as having `0` units instead of leaking global stock.
   */
  public static async getStoreSellableStockMap(
    storeId: string,
    productIds: Array<string | mongoose.Types.ObjectId>
  ): Promise<Map<string, number>> {
    const objIds = productIds
      .map((id) => (typeof id === 'string' ? id : id.toString()))
      .filter((id) => mongoose.Types.ObjectId.isValid(id))
      .map((id) => new mongoose.Types.ObjectId(id));

    const result = new Map<string, number>();
    if (!storeId || objIds.length === 0) return result;

    const [storeRows, anyStoreProductIds] = await Promise.all([
      InventoryItemModel.find({ storeId, productId: { $in: objIds } })
        .select('productId onHand reserved')
        .lean(),
      InventoryItemModel.distinct('productId', { productId: { $in: objIds } }),
    ]);

    const anyStoreSet = new Set(anyStoreProductIds.map((id) => id.toString()));
    for (const row of storeRows) {
      result.set(row.productId.toString(), Math.max(0, (row.onHand || 0) - (row.reserved || 0)));
    }
    for (const pid of anyStoreSet) {
      if (!result.has(pid)) {
        result.set(pid, 0);
      }
    }
    return result;
  }

  /**
   * Returns exact sellable units for a single product at `storeId`, falling back to `fallbackGlobalStock`
   * only when no Dark Store inventory ledger rows exist yet for that product.
   */
  public static async getStoreProductAvailability(
    storeId: string | undefined,
    productId: string | mongoose.Types.ObjectId,
    fallbackGlobalStock: number
  ): Promise<number> {
    if (!storeId) return Math.max(0, fallbackGlobalStock || 0);
    const stockMap = await this.getStoreSellableStockMap(storeId, [productId]);
    const key = typeof productId === 'string' ? productId : productId.toString();
    const mapped = stockMap.get(key);
    return mapped !== undefined ? mapped : Math.max(0, fallbackGlobalStock || 0);
  }

  /**
   * Blocks expired active batches from sale, increments `expired`, deducts `onHand`, and writes EXPIRED ledger entries.
   */
  public static async sweepExpiredBatches(storeId?: string, productId?: string): Promise<number> {
    const now = new Date();
    const filter: Record<string, any> = {
      status: 'ACTIVE',
      expiryDate: { $lte: now },
      qtyRemaining: { $gt: 0 },
    };
    if (storeId) filter.storeId = storeId;
    if (productId && mongoose.Types.ObjectId.isValid(productId)) {
      filter.productId = new mongoose.Types.ObjectId(productId);
    }

    const expiredBatches = await InventoryBatchModel.find(filter);
    let expiredCount = 0;

    for (const batch of expiredBatches) {
      const marked = await InventoryBatchModel.findOneAndUpdate(
        { _id: batch._id, status: 'ACTIVE', qtyRemaining: { $gt: 0 } },
        { $set: { status: 'EXPIRED' } },
        { returnDocument: 'after' }
      );
      if (!marked) continue;

      const invItem = await this.ensureStoreInventoryItem(marked.storeId, marked.productId);
      const maxDeductible = Math.max(0, invItem.onHand - invItem.reserved);
      const expireQty = Math.min(marked.qtyRemaining, maxDeductible);

      const onHandBefore = invItem.onHand;
      const reservedBefore = invItem.reserved;

      if (expireQty > 0) {
        const updated = await InventoryItemModel.findOneAndUpdate(
          {
            _id: invItem._id,
            $expr: { $gte: [{ $subtract: ['$onHand', '$reserved'] }, expireQty] },
          },
          { $inc: { onHand: -expireQty, expired: expireQty } },
          { returnDocument: 'after' }
        );
        if (updated) {
          await InventoryLedgerModel.create({
            storeId: marked.storeId,
            productId: marked.productId,
            supplierId: marked.supplierId,
            batchId: marked._id,
            batchNumber: marked.batchNumber,
            type: 'EXPIRED',
            quantityDelta: -expireQty,
            reservedDelta: 0,
            onHandBefore,
            onHandAfter: updated.onHand,
            reservedBefore,
            reservedAfter: updated.reserved,
            unitSupplyPricePaise: marked.unitSupplyPricePaise,
            actorId: 'SYSTEM',
            actorRole: 'SYSTEM',
            reason: `Batch ${marked.batchNumber} expired on ${marked.expiryDate?.toISOString().slice(0, 10)}`,
            referenceType: 'EXPIRY_SWEEP',
            referenceId: marked._id.toString(),
          });

          const agg = await this.syncProductAggregateStock(marked.productId);
          realtimeService.emitStockChanged({
            storeId: marked.storeId,
            productId: marked.productId.toString(),
            onHand: updated.onHand,
            reserved: updated.reserved,
            availableStock: agg.availableStock,
            supplierId: marked.supplierId?.toString(),
          });
        }
      }
      expiredCount++;
    }

    return expiredCount;
  }

  /**
   * Allocates quantity using First-Expired, First-Out (FEFO) across active non-expired batches.
   */
  public static async allocateFefoBatches(
    storeId: string,
    productId: string | mongoose.Types.ObjectId,
    quantity: number
  ): Promise<
    Array<{ batchId: string; batchNumber: string; binLocation: string; quantity: number }>
  > {
    const pId = new mongoose.Types.ObjectId(productId);
    await this.sweepExpiredBatches(storeId, pId.toString());

    const now = new Date();
    const expiringBatches = await InventoryBatchModel.find({
      storeId,
      productId: pId,
      status: 'ACTIVE',
      qtyRemaining: { $gt: 0 },
      expiryDate: { $gt: now },
    }).sort({ expiryDate: 1, createdAt: 1 });

    const nonExpiringBatches = await InventoryBatchModel.find({
      storeId,
      productId: pId,
      status: 'ACTIVE',
      qtyRemaining: { $gt: 0 },
      $or: [{ expiryDate: { $exists: false } }, { expiryDate: null }],
    }).sort({ createdAt: 1 });

    const activeBatches = [...expiringBatches, ...nonExpiringBatches];

    const allocations: Array<{
      batchId: string;
      batchNumber: string;
      binLocation: string;
      quantity: number;
    }> = [];
    let remaining = quantity;

    for (const batch of activeBatches) {
      if (remaining <= 0) break;
      const take = Math.min(remaining, batch.qtyRemaining);
      if (take <= 0) continue;

      const updated = await InventoryBatchModel.findOneAndUpdate(
        { _id: batch._id, qtyRemaining: { $gte: take }, status: 'ACTIVE' },
        {
          $inc: { qtyRemaining: -take },
          ...(batch.qtyRemaining - take === 0 ? { $set: { status: 'DEPLETED' } } : {}),
        },
        { returnDocument: 'after' }
      );

      if (updated) {
        allocations.push({
          batchId: updated._id.toString(),
          batchNumber: updated.batchNumber,
          binLocation: updated.binLocation,
          quantity: take,
        });
        remaining -= take;
      }
    }

    return allocations;
  }

  /**
   * Credits GRN-accepted inventory into a Dark Store bin & batch, appends immutable RECEIVED ledger entries,
   * updates sellable stock, and emits real-time stock change events.
   */
  public static async receiveIntoStore(params: {
    storeId: string;
    supplierId: string | mongoose.Types.ObjectId;
    grnId: string | mongoose.Types.ObjectId;
    grnNumber: string;
    shipmentId: string | mongoose.Types.ObjectId;
    lines: ReceiveLineInput[];
    actorId: string;
    session?: mongoose.ClientSession;
  }): Promise<IInventoryBatch[]> {
    const createdBatches: IInventoryBatch[] = [];
    const supplierObjId = new mongoose.Types.ObjectId(params.supplierId);
    const grnObjId = new mongoose.Types.ObjectId(params.grnId);
    const shipmentObjId = new mongoose.Types.ObjectId(params.shipmentId);
    const sessOpt = params.session ? { session: params.session } : {};

    for (const line of params.lines) {
      if (line.acceptedQty <= 0) continue;

      const pId = new mongoose.Types.ObjectId(line.productId);
      const item = await this.ensureStoreInventoryItem(params.storeId, pId, params.session);

      const batch = new InventoryBatchModel({
        storeId: params.storeId,
        productId: pId,
        supplierId: supplierObjId,
        grnId: grnObjId,
        shipmentId: shipmentObjId,
        batchNumber: line.batchNumber.trim(),
        binLocation: line.binLocation.trim() || 'A1-01',
        expiryDate: line.expiryDate,
        unitSupplyPricePaise: line.supplyPricePaise,
        initialQty: line.acceptedQty,
        qtyRemaining: line.acceptedQty,
        status: 'ACTIVE',
      });
      await batch.save(sessOpt);
      createdBatches.push(batch);

      const updatedItem = await InventoryItemModel.findOneAndUpdate(
        { _id: item._id },
        {
          $inc: { onHand: line.acceptedQty },
          $set: {
            supplierId: supplierObjId,
            defaultBinLocation: line.binLocation.trim() || item.defaultBinLocation,
          },
        },
        { returnDocument: 'after', ...sessOpt }
      );

      if (updatedItem) {
        const ledgerEntry = new InventoryLedgerModel({
          storeId: params.storeId,
          productId: pId,
          supplierId: supplierObjId,
          batchId: batch._id,
          batchNumber: batch.batchNumber,
          type: 'RECEIVED',
          quantityDelta: line.acceptedQty,
          reservedDelta: 0,
          onHandBefore: updatedItem.onHand - line.acceptedQty,
          onHandAfter: updatedItem.onHand,
          reservedBefore: updatedItem.reserved,
          reservedAfter: updatedItem.reserved,
          unitSupplyPricePaise: line.supplyPricePaise,
          actorId: params.actorId,
          actorRole: 'ADMIN',
          reason: `GRN ${params.grnNumber} accepted into bin ${batch.binLocation}`,
          referenceType: 'GRN',
          referenceId: grnObjId.toString(),
        });
        await ledgerEntry.save(sessOpt);

        const agg = await this.syncProductAggregateStock(pId, params.session);
        realtimeService.emitStockChanged({
          storeId: params.storeId,
          productId: pId.toString(),
          onHand: updatedItem.onHand,
          reserved: updatedItem.reserved,
          availableStock: agg.availableStock,
          supplierId: supplierObjId.toString(),
        });
      }
    }

    return createdBatches;
  }

  /**
   * Manual Admin inventory adjustment (damage, expiry write-off, stock count correction, supplier return).
   * Enforces mandatory reason, non-negative bounds (onHand >= reserved), and immutable ledger tracking.
   */
  public static async adjustStock(params: {
    storeId: string;
    productId: string;
    type: Extract<
      InventoryLedgerType,
      'ADJUSTED' | 'DAMAGED' | 'EXPIRED' | 'SENT_BACK' | 'RETURNED'
    >;
    quantityDelta: number;
    reason: string;
    actorId: string;
    actorRole?: 'ADMIN' | 'OMS_OPERATOR' | 'SYSTEM';
    batchId?: string;
    binLocation?: string;
  }) {
    if (!params.reason || params.reason.trim().length < 3) {
      throw new BadRequestError(
        'A detailed reason (at least 3 characters) is mandatory for stock adjustments'
      );
    }
    if (!Number.isInteger(params.quantityDelta) || params.quantityDelta === 0) {
      throw new BadRequestError('quantityDelta must be a non-zero integer');
    }

    const pId = new mongoose.Types.ObjectId(params.productId);
    const item = await this.ensureStoreInventoryItem(params.storeId, pId);
    const nextOnHand = item.onHand + params.quantityDelta;

    if (nextOnHand < item.reserved || nextOnHand < 0) {
      throw new BadRequestError(
        `Adjustment violates non-negative available stock (onHand=${item.onHand}, reserved=${item.reserved}, delta=${params.quantityDelta})`
      );
    }

    const extraInc: Record<string, number> = {};
    if (params.type === 'DAMAGED' && params.quantityDelta < 0) {
      extraInc.damaged = Math.abs(params.quantityDelta);
    } else if (params.type === 'EXPIRED' && params.quantityDelta < 0) {
      extraInc.expired = Math.abs(params.quantityDelta);
    } else if (params.type === 'RETURNED' && params.quantityDelta > 0) {
      extraInc.returned = params.quantityDelta;
    }

    const updatedItem = await InventoryItemModel.findOneAndUpdate(
      {
        _id: item._id,
        onHand: {
          $gte: params.quantityDelta < 0 ? Math.abs(params.quantityDelta) + item.reserved : 0,
        },
      },
      {
        $inc: { onHand: params.quantityDelta, ...extraInc },
        ...(params.binLocation ? { $set: { defaultBinLocation: params.binLocation.trim() } } : {}),
      },
      { returnDocument: 'after' }
    );

    if (!updatedItem) {
      throw new BadRequestError('Stock adjustment conflicted with concurrent reservations');
    }

    let resolvedBatchNumber: string | undefined;
    let resolvedBatchId: mongoose.Types.ObjectId | undefined;
    let resolvedSupplyPrice: number | undefined;

    if (params.batchId && mongoose.Types.ObjectId.isValid(params.batchId)) {
      const batch = await InventoryBatchModel.findOne({
        _id: params.batchId,
        storeId: params.storeId,
        productId: pId,
      });
      if (batch) {
        resolvedBatchId = batch._id;
        resolvedBatchNumber = batch.batchNumber;
        resolvedSupplyPrice = batch.unitSupplyPricePaise;
        const nextQty = Math.max(0, batch.qtyRemaining + params.quantityDelta);
        batch.qtyRemaining = nextQty;
        if (nextQty === 0) batch.status = params.type === 'EXPIRED' ? 'EXPIRED' : 'DEPLETED';
        if (params.type === 'DAMAGED' && params.quantityDelta < 0) {
          batch.damagedQty += Math.abs(params.quantityDelta);
        }
        await batch.save();
      }
    } else if (params.quantityDelta < 0) {
      const allocs = await this.allocateFefoBatches(
        params.storeId,
        pId,
        Math.abs(params.quantityDelta)
      );
      if (allocs[0]) {
        resolvedBatchNumber = allocs.map((a) => `${a.batchNumber}(x${a.quantity})`).join(', ');
      }
    }

    const ledgerEntry = await InventoryLedgerModel.create({
      storeId: params.storeId,
      productId: pId,
      supplierId: updatedItem.supplierId,
      batchId: resolvedBatchId,
      batchNumber: resolvedBatchNumber,
      type: params.type,
      quantityDelta: params.quantityDelta,
      reservedDelta: 0,
      onHandBefore: item.onHand,
      onHandAfter: updatedItem.onHand,
      reservedBefore: item.reserved,
      reservedAfter: updatedItem.reserved,
      unitSupplyPricePaise: resolvedSupplyPrice,
      actorId: params.actorId,
      actorRole: params.actorRole || 'ADMIN',
      reason: params.reason.trim(),
      referenceType: 'MANUAL_ADJUSTMENT',
      referenceId: updatedItem._id.toString(),
    });

    const agg = await this.syncProductAggregateStock(pId);
    realtimeService.emitStockChanged({
      storeId: params.storeId,
      productId: pId.toString(),
      onHand: updatedItem.onHand,
      reserved: updatedItem.reserved,
      availableStock: agg.availableStock,
      supplierId: updatedItem.supplierId?.toString(),
    });

    await auditService.recordEvent({
      eventType: `INVENTORY_${params.type}`,
      actorId: params.actorId,
      actorRole: params.actorRole || 'ADMIN',
      resourceId: pId.toString(),
      resourceType: 'INVENTORY',
      payload: {
        storeId: params.storeId,
        type: params.type,
        quantityDelta: params.quantityDelta,
        onHandAfter: updatedItem.onHand,
        reason: params.reason.trim(),
      },
    });

    return { item: updatedItem, ledgerEntry, availableStock: agg.availableStock };
  }

  /**
   * Concurrency-safe atomic inventory reservation at checkout.
   * Sweeps expired batches first, decrements availableStock & increments reservedStock atomically,
   * and records immutable RESERVED entries in InventoryLedgerModel.
   */
  public static async reserveStock(
    userId: string | mongoose.Types.ObjectId,
    cartId: string | mongoose.Types.ObjectId,
    items: ReservationItemInput[],
    storeId?: string
  ): Promise<IStockReservation> {
    if (!items || items.length === 0) {
      throw new AppError('EMPTY_RESERVATION', 'Cannot reserve stock for empty items', 400);
    }

    const resolvedStoreId = storeId || (await this.getOrResolveDefaultStoreId());
    const reservedSoFar: {
      productId: mongoose.Types.ObjectId;
      quantity: number;
      supplierId?: mongoose.Types.ObjectId;
    }[] = [];

    try {
      for (const item of items) {
        if (!Number.isInteger(item.quantity) || item.quantity < 1) {
          throw new BadRequestError('Reservation quantity must be a positive integer');
        }
        const productObjId = new mongoose.Types.ObjectId(item.productId);
        // Ensure store inventory baseline & sweep any expired batches before reservation check
        const storeInv = await this.ensureStoreInventoryItem(resolvedStoreId, productObjId);
        await this.sweepExpiredBatches(resolvedStoreId, productObjId.toString());

        const product = await ProductModel.findOne({ _id: productObjId, isActive: true }).lean();
        if (!product) {
          throw new AppError(
            'INSUFFICIENT_STOCK',
            `Product "${item.productId}" is inactive or unavailable`,
            409,
            { productId: item.productId, requested: item.quantity, available: 0 }
          );
        }

        // Atomic store-scoped reserve check: enforce per-store (onHand - reserved >= quantity)
        const updatedInv = await InventoryItemModel.findOneAndUpdate(
          {
            _id: storeInv._id,
            $expr: { $gte: [{ $subtract: ['$onHand', '$reserved'] }, item.quantity] },
          },
          { $inc: { reserved: item.quantity } },
          { returnDocument: 'after' }
        );

        if (!updatedInv) {
          const freshInv = await InventoryItemModel.findById(storeInv._id).lean();
          const storeAvailable = freshInv ? Math.max(0, freshInv.onHand - freshInv.reserved) : 0;
          throw new AppError(
            'INSUFFICIENT_STOCK',
            `Insufficient stock for "${product.name}" at store ${resolvedStoreId}. Requested: ${item.quantity}, Available: ${storeAvailable}`,
            409,
            {
              productId: item.productId,
              productName: product.name,
              storeId: resolvedStoreId,
              requested: item.quantity,
              available: storeAvailable,
            }
          );
        }

        await this.syncProductAggregateStock(productObjId);

        await InventoryLedgerModel.create({
          storeId: resolvedStoreId,
          productId: productObjId,
          supplierId: updatedInv.supplierId,
          type: 'RESERVED',
          quantityDelta: 0,
          reservedDelta: item.quantity,
          onHandBefore: updatedInv.onHand,
          onHandAfter: updatedInv.onHand,
          reservedBefore: updatedInv.reserved - item.quantity,
          reservedAfter: updatedInv.reserved,
          actorId: userId.toString(),
          actorRole: 'CUSTOMER',
          reason: 'Checkout stock reservation',
          referenceType: 'CART',
          referenceId: cartId.toString(),
        });

        reservedSoFar.push({
          productId: productObjId,
          quantity: item.quantity,
          supplierId: product.merchantId,
        });
      }

      const expiresAt = new Date(Date.now() + this.RESERVATION_TTL_MS);
      const reservation = await StockReservationModel.create({
        storeId: resolvedStoreId,
        userId: new mongoose.Types.ObjectId(userId),
        cartId: new mongoose.Types.ObjectId(cartId),
        items: reservedSoFar.map((r) => ({ productId: r.productId, quantity: r.quantity })),
        status: 'ACTIVE',
        expiresAt,
      });

      for (const r of reservedSoFar) {
        const p = await ProductModel.findById(r.productId)
          .select('availableStock reservedStock')
          .lean();
        const inv = await InventoryItemModel.findOne({
          storeId: resolvedStoreId,
          productId: r.productId,
        }).lean();
        if (p) {
          realtimeService.emitStockChanged({
            storeId: resolvedStoreId,
            productId: r.productId.toString(),
            onHand: inv?.onHand ?? p.availableStock + p.reservedStock,
            reserved: inv?.reserved ?? p.reservedStock,
            availableStock: p.availableStock,
            supplierId: r.supplierId?.toString(),
          });
        }
      }

      logger.info(
        {
          reservationId: reservation._id,
          storeId: resolvedStoreId,
          userId,
          itemCount: items.length,
        },
        'Stock reservation created successfully'
      );

      return reservation;
    } catch (err) {
      // Rollback any items reserved in this batch
      if (reservedSoFar.length > 0) {
        logger.warn(
          { count: reservedSoFar.length },
          'Rolling back partial stock reservations due to failure'
        );
        for (const reserved of reservedSoFar) {
          const inv = await InventoryItemModel.findOneAndUpdate(
            {
              storeId: resolvedStoreId,
              productId: reserved.productId,
              reserved: { $gte: reserved.quantity },
            },
            { $inc: { reserved: -reserved.quantity } },
            { returnDocument: 'after' }
          );
          if (inv) {
            await InventoryLedgerModel.create({
              storeId: resolvedStoreId,
              productId: reserved.productId,
              supplierId: inv.supplierId,
              type: 'RELEASED',
              quantityDelta: 0,
              reservedDelta: -reserved.quantity,
              onHandBefore: inv.onHand,
              onHandAfter: inv.onHand,
              reservedBefore: inv.reserved + reserved.quantity,
              reservedAfter: inv.reserved,
              actorId: userId.toString(),
              actorRole: 'SYSTEM',
              reason: 'Rollback after failed reservation',
              referenceType: 'CART',
              referenceId: cartId.toString(),
            });
          }
          const agg = await this.syncProductAggregateStock(reserved.productId);
          if (inv) {
            realtimeService.emitStockChanged({
              storeId: resolvedStoreId,
              productId: reserved.productId.toString(),
              onHand: inv.onHand,
              reserved: inv.reserved,
              availableStock: agg.availableStock,
              supplierId: (inv.supplierId || reserved.supplierId)?.toString(),
            });
          }
        }
      }
      throw err;
    }
  }

  /**
   * Consumes an active reservation upon payment confirmation.
   * Clears TTL expiry while keeping stock earmarked until PACKED deduction, or deducts reserved counter safely.
   */
  public static async consumeReservation(
    reservationId: string | mongoose.Types.ObjectId
  ): Promise<IStockReservation | null> {
    const reservation = await StockReservationModel.findOneAndUpdate(
      { _id: new mongoose.Types.ObjectId(reservationId), status: 'ACTIVE' },
      { status: 'CONSUMED' },
      { returnDocument: 'after' }
    );

    if (!reservation) {
      return null;
    }

    const storeId = reservation.storeId || (await this.getOrResolveDefaultStoreId());

    for (const item of reservation.items) {
      const inv = await InventoryItemModel.findOneAndUpdate(
        {
          storeId,
          productId: item.productId,
          onHand: { $gte: item.quantity },
          reserved: { $gte: item.quantity },
        },
        { $inc: { onHand: -item.quantity, reserved: -item.quantity } },
        { returnDocument: 'after' }
      );

      if (!inv) {
        logger.error(
          { reservationId: reservation._id.toString(), productId: item.productId.toString() },
          'consumeReservation: store InventoryItem guard missed reserved/onHand counter'
        );
        await this.syncProductAggregateStock(item.productId);
        continue;
      }

      const allocations = await this.allocateFefoBatches(storeId, item.productId, item.quantity);
      const prod = await ProductModel.findById(item.productId)
        .select('supplyPricePaise pricePaise merchantId')
        .lean();
      const supplyUnit = prod?.supplyPricePaise ?? Math.round((prod?.pricePaise || 0) * 0.8);

      await InventoryLedgerModel.create({
        storeId,
        productId: item.productId,
        supplierId: inv.supplierId || prod?.merchantId,
        batchNumber: allocations.map((a) => a.batchNumber).join(', ') || undefined,
        type: 'SOLD',
        quantityDelta: -item.quantity,
        reservedDelta: -item.quantity,
        onHandBefore: inv.onHand + item.quantity,
        onHandAfter: inv.onHand,
        reservedBefore: inv.reserved + item.quantity,
        reservedAfter: inv.reserved,
        unitSupplyPricePaise: supplyUnit,
        actorId: reservation.userId.toString(),
        actorRole: 'SYSTEM',
        reason: 'Reservation committed on confirmed order payment (FEFO allocated)',
        referenceType: 'RESERVATION',
        referenceId: reservation._id.toString(),
      });

      const agg = await this.syncProductAggregateStock(item.productId);
      realtimeService.emitStockChanged({
        storeId,
        productId: item.productId.toString(),
        onHand: inv.onHand,
        reserved: inv.reserved,
        availableStock: agg.availableStock,
        supplierId: (inv.supplierId || prod?.merchantId)?.toString(),
      });
    }

    logger.info(
      { reservationId },
      'Stock reservation consumed with FEFO batch allocation and SOLD ledger entry'
    );
    return reservation;
  }

  /**
   * Releases an active stock reservation (payment failed/abandoned/cancelled before confirmation).
   */
  public static async releaseReservation(
    reservationId: string | mongoose.Types.ObjectId
  ): Promise<IStockReservation | null> {
    const reservation = await StockReservationModel.findOneAndUpdate(
      { _id: new mongoose.Types.ObjectId(reservationId), status: 'ACTIVE' },
      { status: 'RELEASED' },
      { returnDocument: 'after' }
    );

    if (!reservation) {
      return null;
    }

    const storeId = reservation.storeId || (await this.getOrResolveDefaultStoreId());

    for (const item of reservation.items) {
      await ProductModel.updateOne(
        { _id: item.productId, reservedStock: { $gte: item.quantity } },
        {
          $inc: {
            availableStock: item.quantity,
            reservedStock: -item.quantity,
          },
        }
      );

      const inv = await InventoryItemModel.findOneAndUpdate(
        { storeId, productId: item.productId, reserved: { $gte: item.quantity } },
        { $inc: { reserved: -item.quantity } },
        { returnDocument: 'after' }
      );
      if (inv) {
        await InventoryLedgerModel.create({
          storeId,
          productId: item.productId,
          supplierId: inv.supplierId,
          type: 'RELEASED',
          quantityDelta: 0,
          reservedDelta: -item.quantity,
          onHandBefore: inv.onHand,
          onHandAfter: inv.onHand,
          reservedBefore: inv.reserved + item.quantity,
          reservedAfter: inv.reserved,
          actorId: reservation.userId.toString(),
          actorRole: 'SYSTEM',
          reason: 'Stock reservation released',
          referenceType: 'RESERVATION',
          referenceId: reservation._id.toString(),
        });

        const agg = await this.syncProductAggregateStock(item.productId);
        realtimeService.emitStockChanged({
          storeId,
          productId: item.productId.toString(),
          onHand: inv.onHand,
          reserved: inv.reserved,
          availableStock: agg.availableStock,
          supplierId: inv.supplierId?.toString(),
        });
      }
    }

    logger.info({ reservationId }, 'Stock reservation released; stock restored to catalog');
    return reservation;
  }

  /**
   * Restores stock when an already-confirmed/consumed order is cancelled before dispatch.
   */
  public static async restoreCancelledOrderStock(params: {
    storeId?: string;
    orderId: string;
    orderNumber: string;
    items: Array<{ productId: mongoose.Types.ObjectId | string; quantity: number }>;
    actorId: string;
    reason?: string;
  }): Promise<void> {
    const storeId = params.storeId || (await this.getOrResolveDefaultStoreId());
    for (const line of params.items) {
      const pId = new mongoose.Types.ObjectId(line.productId);
      const item = await this.ensureStoreInventoryItem(storeId, pId);
      const updatedInv = await InventoryItemModel.findOneAndUpdate(
        { _id: item._id },
        { $inc: { onHand: line.quantity } },
        { returnDocument: 'after' }
      );

      if (updatedInv) {
        const prod = await ProductModel.findById(pId)
          .select('supplyPricePaise pricePaise merchantId')
          .lean();
        await InventoryBatchModel.create({
          storeId,
          productId: pId,
          supplierId: updatedInv.supplierId || prod?.merchantId,
          batchNumber: `RST-${params.orderNumber.slice(-6)}`,
          binLocation: updatedInv.defaultBinLocation || 'A1-01',
          expiryDate: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
          unitSupplyPricePaise: prod?.supplyPricePaise ?? Math.round((prod?.pricePaise || 0) * 0.8),
          initialQty: line.quantity,
          qtyRemaining: line.quantity,
          status: 'ACTIVE',
        });

        await InventoryLedgerModel.create({
          storeId,
          productId: pId,
          supplierId: updatedInv.supplierId || prod?.merchantId,
          type: 'RETURNED',
          quantityDelta: line.quantity,
          reservedDelta: 0,
          onHandBefore: updatedInv.onHand - line.quantity,
          onHandAfter: updatedInv.onHand,
          reservedBefore: updatedInv.reserved,
          reservedAfter: updatedInv.reserved,
          unitSupplyPricePaise: prod?.supplyPricePaise ?? Math.round((prod?.pricePaise || 0) * 0.8),
          actorId: params.actorId,
          actorRole: 'ADMIN',
          reason: params.reason || `Pre-dispatch cancellation restock for ${params.orderNumber}`,
          referenceType: 'ORDER_CANCEL',
          referenceId: params.orderId,
        });

        const agg = await this.syncProductAggregateStock(pId);
        realtimeService.emitStockChanged({
          storeId,
          productId: pId.toString(),
          onHand: updatedInv.onHand,
          reserved: updatedInv.reserved,
          availableStock: agg.availableStock,
          supplierId: (updatedInv.supplierId || prod?.merchantId)?.toString(),
        });
      }
    }
  }

  /**
   * Sweeper job to identify and release expired reservations.
   */
  public static async sweepExpiredReservations(): Promise<number> {
    const now = new Date();
    const expiredReservations = await StockReservationModel.find({
      status: 'ACTIVE',
      expiresAt: { $lt: now },
    });

    let sweptCount = 0;
    for (const res of expiredReservations) {
      const updated = await StockReservationModel.findOneAndUpdate(
        { _id: res._id, status: 'ACTIVE' },
        { status: 'EXPIRED' },
        { returnDocument: 'after' }
      );

      if (updated) {
        const storeId = updated.storeId || (await this.getOrResolveDefaultStoreId());
        for (const item of res.items) {
          const inv = await InventoryItemModel.findOneAndUpdate(
            { storeId, productId: item.productId, reserved: { $gte: item.quantity } },
            { $inc: { reserved: -item.quantity } },
            { returnDocument: 'after' }
          );
          if (inv) {
            const agg = await this.syncProductAggregateStock(item.productId);
            realtimeService.emitStockChanged({
              storeId,
              productId: item.productId.toString(),
              onHand: inv.onHand,
              reserved: inv.reserved,
              availableStock: agg.availableStock,
              supplierId: inv.supplierId?.toString(),
            });
            await InventoryLedgerModel.create({
              storeId,
              productId: item.productId,
              supplierId: inv.supplierId,
              type: 'RELEASED',
              quantityDelta: 0,
              reservedDelta: -item.quantity,
              onHandBefore: inv.onHand,
              onHandAfter: inv.onHand,
              reservedBefore: inv.reserved + item.quantity,
              reservedAfter: inv.reserved,
              actorId: 'SYSTEM',
              actorRole: 'SYSTEM',
              reason: 'Reservation TTL expired automatically',
              referenceType: 'RESERVATION',
              referenceId: res._id.toString(),
            });
          } else {
            const hasStoreLedger = await InventoryItemModel.exists({ productId: item.productId });
            if (!hasStoreLedger) {
              await ProductModel.updateOne(
                { _id: item.productId, reservedStock: { $gte: item.quantity } },
                {
                  $inc: {
                    availableStock: item.quantity,
                    reservedStock: -item.quantity,
                  },
                }
              );
            }
          }
        }
        sweptCount++;
      }
    }

    if (sweptCount > 0) {
      logger.info({ sweptCount }, 'Swept expired stock reservations and restored stock');
    }

    await this.sweepExpiredBatches();
    return sweptCount;
  }

  // ──────────────────────────────────────────────────────────────────────────
  // Dark Store CRUD & Central Inventory Queries
  // ──────────────────────────────────────────────────────────────────────────
  public static async seedUninitializedStoreInventory(storeId: string): Promise<number> {
    const cleanStoreId = storeId.trim();
    if (!cleanStoreId) return 0;

    // Preserve any hub where Admin/OMS has already received batches or holds positive stock
    const [batchCount, positiveItemCount] = await Promise.all([
      InventoryBatchModel.countDocuments({ storeId: cleanStoreId }),
      InventoryItemModel.countDocuments({
        storeId: cleanStoreId,
        $or: [{ onHand: { $gt: 0 } }, { inTransit: { $gt: 0 } }],
      }),
    ]);

    if (batchCount > 0 || positiveItemCount > 0) {
      return 0;
    }

    const products = await ProductModel.find({
      isActive: true,
      approvalStatus: { $nin: ['PENDING', 'REJECTED'] },
    })
      .select(
        '_id slug merchantId category availableStock supplyPricePaise pricePaise shelfLifeDays'
      )
      .lean();

    if (products.length === 0) {
      return 0;
    }

    const existingRows = await InventoryItemModel.find({ storeId: cleanStoreId })
      .select('productId onHand inTransit')
      .lean();
    const existingByPid = new Map(existingRows.map((r) => [r.productId.toString(), r]));

    const itemBulkOps: mongoose.AnyBulkWriteOperation[] = [];
    const batchesToInsert: any[] = [];
    const ledgersToInsert: any[] = [];
    const touchedProductIds: mongoose.Types.ObjectId[] = [];
    const storeTag = cleanStoreId.replace(/^store_/, '').toUpperCase();

    for (const prod of products) {
      const pIdStr = prod._id.toString();
      const existing = existingByPid.get(pIdStr);
      if (existing && ((existing.onHand || 0) > 0 || (existing.inTransit || 0) > 0)) {
        continue;
      }

      const qty = Math.min(60, Math.max(25, Number(prod.availableStock) || 35));
      const unitSupplyPricePaise =
        prod.supplyPricePaise ?? Math.max(100, Math.round((prod.pricePaise || 0) * 0.78));
      const expiryDays = prod.shelfLifeDays || (prod.category === 'FRUITS_VEGETABLES' ? 5 : 14);
      const binLoc = `${String(prod.category || 'A1').slice(0, 2)}-01`;
      const batchNumber = `INIT-${storeTag}-${pIdStr.slice(-6).toUpperCase()}`;
      const batchId = new mongoose.Types.ObjectId();

      itemBulkOps.push({
        updateOne: {
          filter: { storeId: cleanStoreId, productId: prod._id },
          update: {
            $set: {
              supplierId: prod.merchantId,
              onHand: qty,
              reserved: 0,
              damaged: 0,
              expired: 0,
              inTransit: 0,
              returned: 0,
              defaultBinLocation: binLoc,
            },
          },
          upsert: true,
        },
      });

      batchesToInsert.push({
        _id: batchId,
        storeId: cleanStoreId,
        productId: prod._id,
        supplierId: prod.merchantId,
        batchNumber,
        binLocation: binLoc,
        expiryDate: new Date(Date.now() + expiryDays * 24 * 60 * 60 * 1000),
        unitSupplyPricePaise,
        initialQty: qty,
        qtyRemaining: qty,
        damagedQty: 0,
        status: 'ACTIVE',
      });

      ledgersToInsert.push({
        storeId: cleanStoreId,
        productId: prod._id,
        supplierId: prod.merchantId,
        batchId,
        batchNumber,
        type: 'RECEIVED',
        quantityDelta: qty,
        reservedDelta: 0,
        onHandBefore: 0,
        onHandAfter: qty,
        reservedBefore: 0,
        reservedAfter: 0,
        unitSupplyPricePaise,
        actorId: 'SYSTEM',
        actorRole: 'SYSTEM',
        reason: `Initial Dark Store inventory baseline (${cleanStoreId})`,
        referenceType: 'BASELINE',
        referenceId: batchNumber,
      });

      touchedProductIds.push(prod._id);
    }

    if (itemBulkOps.length > 0) {
      await InventoryItemModel.bulkWrite(itemBulkOps, { ordered: false });
    }
    if (batchesToInsert.length > 0) {
      await InventoryBatchModel.insertMany(batchesToInsert, { ordered: false }).catch(
        () => undefined
      );
    }
    if (ledgersToInsert.length > 0) {
      await InventoryLedgerModel.insertMany(ledgersToInsert, { ordered: false }).catch(
        () => undefined
      );
    }

    if (touchedProductIds.length > 0) {
      await Promise.all(touchedProductIds.map((pid) => this.syncProductAggregateStock(pid)));
    }

    return touchedProductIds.length;
  }

  public static async listDarkStores() {
    return StoreModel.find({}).sort({ isDefault: -1, createdAt: 1 }).lean();
  }

  public static async createDarkStore(input: {
    storeId?: string;
    code?: string;
    name: string;
    address: string;
    city?: string;
    state?: string;
    lat?: number;
    lng?: number;
    serviceRadiusKm?: number;
    serviceablePincodes?: string[];
    deliveryFeePaise?: number;
    freeDeliveryThresholdPaise?: number;
    minOrderPaise?: number;
    maxActiveOrders?: number;
    operatingHours?: { openTime: string; closeTime: string };
    deliverySlots?: { morningLabel: string; eveningLabel: string; cutoffHour: number };
    isDefault?: boolean;
  }) {
    if (!input.name?.trim() || !input.address?.trim()) {
      throw new BadRequestError('Dark Store name and address are required');
    }
    const generatedId =
      input.storeId?.trim() ||
      `store_${input.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .slice(0, 18)}_${Date.now().toString(36).slice(-4)}`;

    if (input.isDefault) {
      await StoreModel.updateMany({}, { $set: { isDefault: false } });
    }

    const store = await StoreModel.create({
      storeId: generatedId,
      code: input.code || `DS-${generatedId.slice(-4).toUpperCase()}`,
      name: input.name.trim(),
      address: input.address.trim(),
      city: input.city || 'Bengaluru',
      state: input.state || 'Karnataka',
      lat: input.lat ?? 12.9716,
      lng: input.lng ?? 77.5946,
      serviceRadiusKm: input.serviceRadiusKm ?? 25,
      serviceablePincodes: (input.serviceablePincodes || []).map((p) => p.trim()).filter(Boolean),
      deliveryFeePaise: input.deliveryFeePaise ?? 4000,
      freeDeliveryThresholdPaise: input.freeDeliveryThresholdPaise ?? 50000,
      minOrderPaise: input.minOrderPaise ?? 0,
      maxActiveOrders: input.maxActiveOrders ?? 120,
      operatingHours: input.operatingHours || { openTime: '06:00', closeTime: '22:00' },
      deliverySlots: input.deliverySlots || {
        morningLabel: 'Morning Slot (6:00 AM – 10:00 AM)',
        eveningLabel: 'Evening Slot (5:00 PM – 9:00 PM)',
        cutoffHour: 14,
      },
      isDefault: Boolean(input.isDefault),
      status: 'active',
    });

    if (store.serviceablePincodes && store.serviceablePincodes.length > 0) {
      for (const pin of store.serviceablePincodes) {
        await ServiceAreaModel.findOneAndUpdate(
          { pincode: pin },
          {
            pincode: pin,
            city: store.city || 'Bengaluru',
            state: store.state || 'Karnataka',
            type: 'pincode',
            status: 'active',
            storeId: store.storeId,
            radiusKm: store.serviceRadiusKm,
          },
          { upsert: true, returnDocument: 'after' }
        );
      }
    }

    await this.seedUninitializedStoreInventory(store.storeId);

    return store;
  }

  public static async updateDarkStore(
    storeId: string,
    updates: Partial<{
      name: string;
      code: string;
      address: string;
      city: string;
      state: string;
      serviceRadiusKm: number;
      serviceablePincodes: string[];
      deliveryFeePaise: number;
      freeDeliveryThresholdPaise: number;
      minOrderPaise: number;
      maxActiveOrders: number;
      operatingHours: { openTime: string; closeTime: string };
      deliverySlots: { morningLabel: string; eveningLabel: string; cutoffHour: number };
      status: 'active' | 'paused' | 'closed';
      isDefault: boolean;
    }>
  ) {
    const store = await StoreModel.findOne({ storeId });
    if (!store) {
      throw new NotFoundError(`Dark Store not found: ${storeId}`);
    }

    if (updates.isDefault) {
      await StoreModel.updateMany({ storeId: { $ne: storeId } }, { $set: { isDefault: false } });
    }

    Object.assign(store, updates);
    await store.save();

    if (updates.serviceablePincodes) {
      for (const pin of updates.serviceablePincodes) {
        await ServiceAreaModel.findOneAndUpdate(
          { pincode: pin },
          {
            pincode: pin,
            city: store.city || 'Bengaluru',
            state: store.state || 'Karnataka',
            type: 'pincode',
            status: store.status === 'active' ? 'active' : 'paused',
            storeId: store.storeId,
            radiusKm: store.serviceRadiusKm,
          },
          { upsert: true }
        );
      }
    }

    return store;
  }

  public static async getStoreInventory(storeId?: string) {
    const targetStoreId = storeId || (await this.getOrResolveDefaultStoreId());
    await this.sweepExpiredBatches(targetStoreId);

    // Bulk backfill missing store inventory rows without N+1 roundtrips
    const [approvedProducts, existingForStore, existingAnyStoreProductIds] = await Promise.all([
      ProductModel.find({ approvalStatus: { $ne: 'REJECTED' } })
        .select(
          '_id merchantId availableStock reservedStock supplyPricePaise pricePaise shelfLifeDays'
        )
        .lean(),
      InventoryItemModel.find({ storeId: targetStoreId }).select('productId').lean(),
      InventoryItemModel.distinct('productId'),
    ]);

    const storeSet = new Set(existingForStore.map((r) => r.productId.toString()));
    const anyStoreSet = new Set(existingAnyStoreProductIds.map((id) => id.toString()));
    const missingProducts = approvedProducts.filter((p) => !storeSet.has(p._id.toString()));

    if (missingProducts.length > 0) {
      const itemsToInsert: any[] = [];
      const batchesToInsert: any[] = [];
      const ledgersToInsert: any[] = [];

      for (const prod of missingProducts) {
        const pIdStr = prod._id.toString();
        const hasElsewhere = anyStoreSet.has(pIdStr);
        const initialAvailable = hasElsewhere ? 0 : Math.max(0, prod.availableStock || 0);
        const initialReserved = hasElsewhere ? 0 : Math.max(0, prod.reservedStock || 0);
        const initialOnHand = initialAvailable + initialReserved;

        itemsToInsert.push({
          storeId: targetStoreId,
          productId: prod._id,
          supplierId: prod.merchantId,
          onHand: initialOnHand,
          reserved: initialReserved,
          damaged: 0,
          expired: 0,
          inTransit: 0,
          returned: 0,
          defaultBinLocation: 'A1-01',
        });

        if (initialOnHand > 0) {
          const batchId = new mongoose.Types.ObjectId();
          const batchNumber = `BASE-${pIdStr.slice(-6).toUpperCase()}`;
          const unitSupplyPricePaise =
            prod.supplyPricePaise ?? Math.round((prod.pricePaise || 0) * 0.8);
          batchesToInsert.push({
            _id: batchId,
            storeId: targetStoreId,
            productId: prod._id,
            supplierId: prod.merchantId,
            batchNumber,
            binLocation: 'A1-01',
            expiryDate: new Date(Date.now() + (prod.shelfLifeDays || 30) * 24 * 60 * 60 * 1000),
            unitSupplyPricePaise,
            initialQty: initialOnHand,
            qtyRemaining: initialOnHand,
            status: 'ACTIVE',
          });
          ledgersToInsert.push({
            storeId: targetStoreId,
            productId: prod._id,
            supplierId: prod.merchantId,
            batchId,
            batchNumber,
            type: 'RECEIVED',
            quantityDelta: initialOnHand,
            reservedDelta: 0,
            onHandBefore: 0,
            onHandAfter: initialOnHand,
            reservedBefore: 0,
            reservedAfter: initialReserved,
            unitSupplyPricePaise,
            actorId: 'SYSTEM',
            actorRole: 'SYSTEM',
            reason: 'Initial Dark Store inventory baseline sync',
            referenceType: 'BASELINE',
            referenceId: batchNumber,
          });
        }
      }

      if (itemsToInsert.length > 0) {
        await InventoryItemModel.insertMany(itemsToInsert, { ordered: false }).catch((err: any) => {
          if (err?.code !== 11000) throw err;
        });
      }
      if (batchesToInsert.length > 0) {
        await InventoryBatchModel.insertMany(batchesToInsert, { ordered: false }).catch(
          () => undefined
        );
      }
      if (ledgersToInsert.length > 0) {
        await InventoryLedgerModel.insertMany(ledgersToInsert, { ordered: false }).catch(
          () => undefined
        );
      }
    }

    const [items, batches] = await Promise.all([
      InventoryItemModel.find({ storeId: targetStoreId })
        .populate(
          'productId',
          'name category pricePaise mrpPaise supplyPricePaise packageSize packageUnit approvalStatus isActive lowStockThreshold'
        )
        .populate('supplierId', 'businessName')
        .lean(),
      InventoryBatchModel.find({ storeId: targetStoreId, qtyRemaining: { $gt: 0 } })
        .sort({ expiryDate: 1 })
        .lean(),
    ]);

    const batchMap = new Map<string, any[]>();
    for (const b of batches) {
      const k = b.productId.toString();
      const arr = batchMap.get(k) || [];
      arr.push(b);
      batchMap.set(k, arr);
    }

    return items.map((item: any) => {
      const pId = item.productId?._id?.toString() || item.productId?.toString();
      const available = Math.max(0, (item.onHand || 0) - (item.reserved || 0));
      return {
        ...item,
        available,
        batches: batchMap.get(pId) || [],
      };
    });
  }

  public static async getLedgerHistory(filters: {
    storeId?: string;
    productId?: string;
    type?: string;
    limit?: number;
  }) {
    const query: Record<string, any> = {};
    if (filters.storeId) query.storeId = filters.storeId;
    if (filters.productId && mongoose.Types.ObjectId.isValid(filters.productId)) {
      query.productId = new mongoose.Types.ObjectId(filters.productId);
    }
    if (filters.type) query.type = filters.type;

    return InventoryLedgerModel.find(query)
      .populate('productId', 'name packageSize packageUnit')
      .populate('supplierId', 'businessName')
      .sort({ createdAt: -1 })
      .limit(Math.min(filters.limit || 100, 300))
      .lean();
  }
}
