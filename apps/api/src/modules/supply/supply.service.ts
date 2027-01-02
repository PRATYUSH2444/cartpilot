import mongoose from 'mongoose';
import { ProductModel, ProductCategory, PackageUnit } from '../catalog/product.model.js';
import {
  IncomingTranslationsInput,
  mergeProductTranslationsPatch,
} from '../catalog/catalog-translation.service.js';
import { MerchantModel } from '../merchants/merchant.model.js';
import { StoreModel } from '../location/models.js';
import { InventoryItemModel } from '../inventory/inventory-item.model.js';
import { InventoryBatchModel } from '../inventory/inventory-batch.model.js';
import { InventoryLedgerModel } from '../inventory/inventory-ledger.model.js';
import { InventoryService } from '../inventory/inventory.service.js';
import { SupplyShipmentModel, ISupplyShipment } from './supply-shipment.model.js';
import { GoodsReceiptNoteModel, IGoodsReceiptNote } from './grn.model.js';
import { SupplierPayoutModel } from './supplier-payout.model.js';
import { auditService } from '../audit/audit.service.js';
import { resolveIngredientMappingForProduct } from '../recipe/canonical-ingredients-seed.data.js';
import { realtimeService } from '../realtime/websocket.service.js';
import { withMongoTransaction } from '../../common/db/transaction.js';
import { BadRequestError, ForbiddenError, NotFoundError } from '../../common/errors/app-error.js';

export class SupplyService {
  private static async assertApprovedSupplier(supplierId: string) {
    if (!mongoose.Types.ObjectId.isValid(supplierId)) {
      throw new BadRequestError('Invalid supplier ID format');
    }
    const supplier = await MerchantModel.findById(supplierId).lean();
    if (!supplier) {
      throw new NotFoundError('Supplier account not found');
    }
    if (supplier.status !== 'APPROVED') {
      throw new ForbiddenError(
        `Supplier status is "${supplier.status}". Admin approval is required before proposing products or sending stock.`
      );
    }
    return supplier;
  }

  public static async listActiveDarkStoresForSuppliers() {
    return StoreModel.find({ status: { $ne: 'closed' } })
      .select('storeId code name address city state status')
      .sort({ isDefault: -1, name: 1 })
      .lean();
  }

  // ──────────────────────────────────────────────────────────────────────────
  // 1. SUPPLIER PRODUCT PROPOSALS & ADMIN APPROVAL / RETAIL PRICING
  // ──────────────────────────────────────────────────────────────────────────
  public static async listSupplierProducts(supplierId: string) {
    return ProductModel.find({ merchantId: new mongoose.Types.ObjectId(supplierId) })
      .sort({ createdAt: -1 })
      .lean();
  }

  public static async proposeProduct(
    supplierId: string,
    actorUserId: string,
    input: {
      name: string;
      brand?: string;
      description: string;
      category: ProductCategory;
      supplyPricePaise: number;
      pricePaise?: number;
      packageSize: number;
      packageUnit: PackageUnit;
      shelfLifeDays?: number;
      aliases?: string[];
      searchAliases?: string[];
      translations?: IncomingTranslationsInput;
      ingredientId?: string;
      dietTags?: Array<'veg' | 'vegan' | 'jain' | 'non_veg'>;
      isVegetarian?: boolean;
      imageUrl?: string;
    }
  ) {
    await this.assertApprovedSupplier(supplierId);

    const supplyPrice = Number(input.supplyPricePaise ?? input.pricePaise);
    if (!Number.isInteger(supplyPrice) || supplyPrice <= 0) {
      throw new BadRequestError('Supply price must be a positive integer in paise');
    }

    const baseSlug = (input.name || 'sku')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
    const slug = `${baseSlug}-${Date.now().toString(36)}`;

    const normalizedAliases = (input.aliases || [])
      .map((a) => a.toLowerCase().trim())
      .filter(Boolean);
    const normalizedSearchAliases = Array.from(
      new Set(
        [...normalizedAliases, ...(input.searchAliases || [])]
          .map((a) => a.toLowerCase().trim())
          .filter(Boolean)
      )
    );
    const mergedTranslations = mergeProductTranslationsPatch({
      incoming: input.translations,
      fallbackName: input.name.trim(),
      fallbackDescription: (input.description || input.name).trim(),
      fallbackUnit: input.packageUnit || 'PIECE',
      actorId: actorUserId,
      actorRole: 'MERCHANT',
    });
    const mappedIngredient = resolveIngredientMappingForProduct(
      input.name,
      normalizedAliases,
      input.ingredientId
    );

    const product = await ProductModel.create({
      merchantId: new mongoose.Types.ObjectId(supplierId),
      name: input.name.trim(),
      brand: input.brand?.trim() || undefined,
      slug,
      description: (input.description || input.name).trim(),
      category: input.category,
      supplyPricePaise: supplyPrice,
      pricePaise: supplyPrice, // Temporary floor until Admin sets live selling price on approval
      packageSize: Number(input.packageSize) || 1,
      packageUnit: input.packageUnit || 'PIECE',
      shelfLifeDays: Number(input.shelfLifeDays) || 7,
      availableStock: 0, // Sellable stock ONLY enters via Dark Store GRN
      reservedStock: 0,
      approvalStatus: 'PENDING',
      ingredientId: mappedIngredient.ingredientId,
      ingredientKeys: mappedIngredient.ingredientKeys,
      dietTags:
        input.dietTags && input.dietTags.length > 0
          ? input.dietTags
          : input.isVegetarian === false
            ? ['non_veg']
            : ['veg'],
      isVegetarian: input.isVegetarian !== undefined ? Boolean(input.isVegetarian) : true,
      isActive: false, // Not visible to shoppers until Admin approves & sets price
      aliases: normalizedAliases,
      searchAliases: normalizedSearchAliases,
      translations: mergedTranslations,
      imageUrl: input.imageUrl || 'https://images.unsplash.com/photo-1542838132-92c53300491e?w=500',
    });

    await auditService.recordEvent({
      eventType: 'SUPPLIER_PRODUCT_PROPOSED',
      actorId: actorUserId,
      actorRole: 'MERCHANT',
      resourceId: product._id.toString(),
      resourceType: 'PRODUCT',
      payload: {
        supplierId,
        name: product.name,
        supplyPricePaise: supplyPrice,
        approvalStatus: 'PENDING',
      },
    });

    return product;
  }

  public static async withdrawOrUpdateProposal(
    supplierId: string,
    actorUserId: string,
    productId: string,
    updates: {
      name?: string;
      brand?: string;
      description?: string;
      category?: ProductCategory;
      supplyPricePaise?: number;
      packageSize?: number;
      packageUnit?: PackageUnit;
      shelfLifeDays?: number;
      imageUrl?: string;
      aliases?: string[];
      searchAliases?: string[];
      translations?: IncomingTranslationsInput;
      withdraw?: boolean;
    }
  ) {
    const product = await ProductModel.findOne({
      _id: new mongoose.Types.ObjectId(productId),
      merchantId: new mongoose.Types.ObjectId(supplierId),
    });
    if (!product) {
      throw new NotFoundError('Product proposal not found for your supplier account');
    }

    if (updates.withdraw) {
      product.isActive = false;
      product.approvalStatus = 'REJECTED';
      product.rejectionReason = 'Withdrawn by supplier';
      await product.save();
      return product;
    }

    if (product.approvalStatus === 'APPROVED') {
      const locksViolated =
        (updates.supplyPricePaise !== undefined &&
          updates.supplyPricePaise !== product.supplyPricePaise) ||
        (updates.name !== undefined && updates.name.trim() !== product.name) ||
        (updates.category !== undefined && updates.category !== product.category) ||
        (updates.packageSize !== undefined &&
          Number(updates.packageSize) !== product.packageSize) ||
        (updates.packageUnit !== undefined && updates.packageUnit !== product.packageUnit);
      if (locksViolated) {
        throw new BadRequestError(
          'Approved catalog SKUs cannot modify supplyPricePaise or core identity fields directly. Propose a new revision or withdraw first.'
        );
      }
    }

    if (updates.name !== undefined) product.name = updates.name.trim();
    if (updates.brand !== undefined) product.brand = updates.brand.trim();
    if (updates.description !== undefined) product.description = updates.description.trim();
    if (updates.category !== undefined) product.category = updates.category;
    if (updates.supplyPricePaise !== undefined) {
      if (!Number.isInteger(updates.supplyPricePaise) || updates.supplyPricePaise <= 0) {
        throw new BadRequestError('supplyPricePaise must be a positive integer');
      }
      product.supplyPricePaise = updates.supplyPricePaise;
    }
    if (updates.packageSize !== undefined) product.packageSize = Number(updates.packageSize);
    if (updates.packageUnit !== undefined) product.packageUnit = updates.packageUnit;
    if (updates.shelfLifeDays !== undefined) product.shelfLifeDays = Number(updates.shelfLifeDays);
    if (updates.imageUrl !== undefined) product.imageUrl = updates.imageUrl;
    if (updates.aliases !== undefined) {
      product.aliases = updates.aliases.map((a) => a.toLowerCase().trim()).filter(Boolean);
    }
    if (updates.searchAliases !== undefined) {
      product.searchAliases = Array.from(
        new Set(updates.searchAliases.map((a) => a.toLowerCase().trim()).filter(Boolean))
      );
    }
    if (updates.translations !== undefined) {
      product.translations = mergeProductTranslationsPatch({
        existing: product.translations as any,
        incoming: updates.translations,
        fallbackName: product.name,
        fallbackDescription: product.description,
        fallbackUnit: product.packageUnit,
        actorId: actorUserId,
        actorRole: 'MERCHANT',
      });
      product.markModified('translations');
    }
    if (!product.ingredientId) {
      const remapped = resolveIngredientMappingForProduct(product.name, product.aliases || []);
      product.ingredientId = remapped.ingredientId;
      product.ingredientKeys = remapped.ingredientKeys;
    }

    // Re-queue for review if previously rejected
    if (product.approvalStatus === 'REJECTED') {
      product.approvalStatus = 'PENDING';
      product.rejectionReason = undefined;
    }

    await product.save();

    await auditService.recordEvent({
      eventType: 'SUPPLIER_PRODUCT_UPDATED',
      actorId: actorUserId,
      actorRole: 'MERCHANT',
      resourceId: product._id.toString(),
      resourceType: 'PRODUCT',
      payload: { supplierId, updates },
    });

    return product;
  }

  public static async listCatalogForAdmin(statusFilter?: string) {
    const filter: Record<string, any> = {};
    if (statusFilter && ['PENDING', 'APPROVED', 'REJECTED'].includes(statusFilter)) {
      filter.approvalStatus = statusFilter;
    }
    return ProductModel.find(filter)
      .populate('merchantId', 'businessName contactEmail status')
      .sort({ approvalStatus: 1, createdAt: -1 })
      .lean();
  }

  public static async reviewProductProposal(
    productId: string,
    adminUserId: string,
    input: {
      action: 'APPROVE' | 'REJECT';
      pricePaise?: number;
      mrpPaise?: number;
      lowStockThreshold?: number;
      reason?: string;
    }
  ) {
    if (!mongoose.Types.ObjectId.isValid(productId)) {
      throw new BadRequestError('Invalid product ID format');
    }
    const product = await ProductModel.findById(productId);
    if (!product) {
      throw new NotFoundError('Product not found');
    }

    if (input.action === 'REJECT') {
      product.approvalStatus = 'REJECTED';
      product.isActive = false;
      product.rejectionReason = input.reason?.trim() || 'Rejected by catalog review';
      await product.save();
    } else {
      const sellingPrice = Number(input.pricePaise ?? product.pricePaise);
      if (!Number.isInteger(sellingPrice) || sellingPrice <= 0) {
        throw new BadRequestError('Admin must set a valid positive integer selling pricePaise');
      }
      product.pricePaise = sellingPrice;
      if (input.mrpPaise !== undefined && Number.isInteger(input.mrpPaise)) {
        product.mrpPaise = Math.max(input.mrpPaise, sellingPrice);
      }
      if (input.lowStockThreshold !== undefined) {
        product.lowStockThreshold = Math.max(0, Number(input.lowStockThreshold));
      }
      product.approvalStatus = 'APPROVED';
      product.rejectionReason = undefined;
      product.approvedBy = adminUserId;
      product.approvedAt = new Date();
      product.isActive = true;
      await product.save();

      const defaultStoreId = await InventoryService.getOrResolveDefaultStoreId();
      await InventoryService.ensureStoreInventoryItem(defaultStoreId, product._id);

      realtimeService.emitPriceChanged({
        productId: product._id.toString(),
        pricePaise: product.pricePaise,
        mrpPaise: product.mrpPaise,
        approvalStatus: product.approvalStatus,
      });
    }

    await auditService.recordEvent({
      eventType: input.action === 'APPROVE' ? 'ADMIN_PRODUCT_APPROVED' : 'ADMIN_PRODUCT_REJECTED',
      actorId: adminUserId,
      actorRole: 'ADMIN',
      resourceId: product._id.toString(),
      resourceType: 'PRODUCT',
      payload: {
        action: input.action,
        pricePaise: product.pricePaise,
        mrpPaise: product.mrpPaise,
        reason: input.reason,
      },
    });

    return product;
  }

  // ──────────────────────────────────────────────────────────────────────────
  // 2. SUPPLIER SHIPMENTS & ADMIN GRN RECEIVING
  // ──────────────────────────────────────────────────────────────────────────
  public static async createShipment(
    supplierId: string,
    actorUserId: string,
    input: {
      storeId: string;
      expectedArrivalAt?: string;
      notes?: string;
      submitImmediately?: boolean;
      items: Array<{
        productId: string;
        submittedQty: number;
        batchNumber: string;
        expiryDate?: string;
        supplyPricePaise?: number;
      }>;
    }
  ): Promise<ISupplyShipment> {
    await this.assertApprovedSupplier(supplierId);

    const store = await StoreModel.findOne({
      storeId: input.storeId,
      status: { $ne: 'closed' },
    }).lean();
    if (!store) {
      throw new NotFoundError(`Target Dark Store not found or closed: ${input.storeId}`);
    }

    if (!input.items || input.items.length === 0) {
      throw new BadRequestError('Shipment must include at least one product line');
    }

    const lines = [];
    let totalUnits = 0;
    let totalValue = 0;

    for (const reqLine of input.items) {
      const qty = Number(reqLine.submittedQty);
      if (!Number.isInteger(qty) || qty <= 0) {
        throw new BadRequestError('submittedQty must be a positive integer');
      }
      if (!reqLine.batchNumber || !reqLine.batchNumber.trim()) {
        throw new BadRequestError('Each shipment line requires a batchNumber');
      }

      const product = await ProductModel.findOne({
        _id: new mongoose.Types.ObjectId(reqLine.productId),
        merchantId: new mongoose.Types.ObjectId(supplierId),
      }).lean();

      if (!product) {
        throw new NotFoundError(
          `Product ${reqLine.productId} not found under your supplier catalog`
        );
      }

      if (product.approvalStatus !== 'APPROVED') {
        throw new BadRequestError(
          `Product "${product.name}" must be APPROVED before it can be included in a shipment`
        );
      }

      // Server-authoritative supply price (never trust client supplyPricePaise override)
      const supplyPrice = product.supplyPricePaise ?? product.pricePaise;

      lines.push({
        productId: product._id,
        productName: product.name,
        packLabel: `${product.packageSize} ${product.packageUnit}`,
        submittedQty: qty,
        supplyPricePaise: supplyPrice,
        batchNumber: reqLine.batchNumber.trim(),
        expiryDate: reqLine.expiryDate ? new Date(reqLine.expiryDate) : undefined,
      });

      totalUnits += qty;
      totalValue += qty * supplyPrice;
    }

    const dateKey = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const shipmentNumber = `SHIP-${dateKey}-${Math.floor(1000 + Math.random() * 9000)}`;
    const status = input.submitImmediately ? 'SENT' : 'DRAFT';

    const shipment = await SupplyShipmentModel.create({
      shipmentNumber,
      supplierId: new mongoose.Types.ObjectId(supplierId),
      storeId: store.storeId,
      status,
      items: lines,
      totalSubmittedUnits: totalUnits,
      totalSubmittedValuePaise: totalValue,
      expectedArrivalAt: input.expectedArrivalAt ? new Date(input.expectedArrivalAt) : undefined,
      sentAt: status === 'SENT' ? new Date() : undefined,
      notes: input.notes?.trim(),
      createdBy: actorUserId,
    });

    if (status === 'SENT') {
      await this.markInTransitForShipment(shipment, 1);
      realtimeService.emitShipmentSent(shipment.toObject());
    }

    await auditService.recordEvent({
      eventType: `SUPPLY_SHIPMENT_${status}`,
      actorId: actorUserId,
      actorRole: 'MERCHANT',
      resourceId: shipment._id.toString(),
      resourceType: 'SHIPMENT',
      payload: { shipmentNumber, supplierId, storeId: store.storeId, totalUnits },
    });

    return shipment;
  }

  private static async markInTransitForShipment(
    shipment: ISupplyShipment,
    direction: 1 | -1,
    session?: mongoose.ClientSession
  ) {
    const sessOpt = session ? { session } : {};
    for (const line of shipment.items) {
      const inv = await InventoryService.ensureStoreInventoryItem(
        shipment.storeId,
        line.productId,
        session
      );
      const delta = direction * line.submittedQty;
      if (direction === -1) {
        const deduct = Math.min(inv.inTransit || 0, line.submittedQty);
        if (deduct > 0) {
          await InventoryItemModel.updateOne(
            { _id: inv._id },
            { $inc: { inTransit: -deduct } },
            sessOpt
          );
        }
      } else {
        await InventoryItemModel.updateOne(
          { _id: inv._id },
          { $inc: { inTransit: delta } },
          sessOpt
        );
      }
    }
  }

  public static async updateOrSendShipment(
    supplierId: string,
    actorUserId: string,
    shipmentId: string,
    input: {
      action?: 'SEND' | 'CANCEL' | 'UPDATE';
      expectedArrivalAt?: string;
      notes?: string;
      reason?: string;
      items?: Array<{
        productId: string;
        submittedQty: number;
        batchNumber: string;
        expiryDate?: string;
      }>;
    }
  ) {
    await this.assertApprovedSupplier(supplierId);

    const shipment = await SupplyShipmentModel.findOne({
      _id: new mongoose.Types.ObjectId(shipmentId),
      supplierId: new mongoose.Types.ObjectId(supplierId),
    });
    if (!shipment) {
      throw new NotFoundError('Shipment not found for your supplier account');
    }

    if (!['DRAFT', 'SENT'].includes(shipment.status)) {
      throw new BadRequestError(
        `Shipment cannot be modified or cancelled after Dark Store receiving started (status: ${shipment.status})`
      );
    }

    if (input.action === 'CANCEL') {
      const wasSent = shipment.status === 'SENT';
      shipment.status = 'CANCELLED';
      shipment.cancellationReason = input.reason?.trim() || 'Cancelled by supplier';
      await shipment.save();
      if (wasSent) {
        await this.markInTransitForShipment(shipment, -1);
      }
      return shipment;
    }

    if (input.items && input.items.length > 0) {
      const wasSent = shipment.status === 'SENT';
      if (wasSent) {
        await this.markInTransitForShipment(shipment, -1);
      }
      const nextLines = [];
      let totalUnits = 0;
      let totalValue = 0;
      for (const reqLine of input.items) {
        const qty = Number(reqLine.submittedQty);
        if (!Number.isInteger(qty) || qty <= 0) {
          throw new BadRequestError('submittedQty must be a positive integer');
        }
        if (!reqLine.batchNumber || !reqLine.batchNumber.trim()) {
          throw new BadRequestError('Each shipment line requires a batchNumber');
        }
        const product = await ProductModel.findOne({
          _id: new mongoose.Types.ObjectId(reqLine.productId),
          merchantId: new mongoose.Types.ObjectId(supplierId),
        }).lean();
        if (!product) {
          throw new NotFoundError(`Product ${reqLine.productId} not found`);
        }
        if (product.approvalStatus !== 'APPROVED') {
          throw new BadRequestError(
            `Product "${product.name}" must be APPROVED before shipment updates`
          );
        }
        const supplyPrice = product.supplyPricePaise ?? product.pricePaise;
        nextLines.push({
          productId: product._id,
          productName: product.name,
          packLabel: `${product.packageSize} ${product.packageUnit}`,
          submittedQty: qty,
          supplyPricePaise: supplyPrice,
          batchNumber: reqLine.batchNumber.trim(),
          expiryDate: reqLine.expiryDate ? new Date(reqLine.expiryDate) : undefined,
        });
        totalUnits += qty;
        totalValue += qty * supplyPrice;
      }
      shipment.items = nextLines;
      shipment.totalSubmittedUnits = totalUnits;
      shipment.totalSubmittedValuePaise = totalValue;
      if (wasSent) {
        await this.markInTransitForShipment(shipment, 1);
      }
    }

    if (input.notes !== undefined) shipment.notes = input.notes.trim();
    if (input.expectedArrivalAt) shipment.expectedArrivalAt = new Date(input.expectedArrivalAt);

    if (input.action === 'SEND' && shipment.status === 'DRAFT') {
      shipment.status = 'SENT';
      shipment.sentAt = new Date();
      await shipment.save();
      await this.markInTransitForShipment(shipment, 1);
      realtimeService.emitShipmentSent(shipment.toObject());
    } else {
      await shipment.save();
    }

    await auditService.recordEvent({
      eventType: `SUPPLY_SHIPMENT_${shipment.status}`,
      actorId: actorUserId,
      actorRole: 'MERCHANT',
      resourceId: shipment._id.toString(),
      resourceType: 'SHIPMENT',
      payload: { shipmentId, status: shipment.status },
    });

    return shipment;
  }

  public static async listSupplierShipments(supplierId: string) {
    return SupplyShipmentModel.find({ supplierId: new mongoose.Types.ObjectId(supplierId) })
      .populate('grnId')
      .sort({ createdAt: -1 })
      .lean();
  }

  public static async listAdminShipments(filters?: { storeId?: string; status?: string }) {
    const query: Record<string, any> = {};
    if (filters?.storeId) query.storeId = filters.storeId;
    if (filters?.status) query.status = filters.status;
    return SupplyShipmentModel.find(query)
      .populate('supplierId', 'businessName contactEmail contactPhone')
      .populate('grnId')
      .sort({ createdAt: -1 })
      .lean();
  }

  public static async startReceiving(shipmentId: string, adminUserId: string) {
    const shipment = await SupplyShipmentModel.findById(shipmentId);
    if (!shipment) {
      throw new NotFoundError('Supply shipment not found');
    }
    if (shipment.status !== 'SENT') {
      throw new BadRequestError(
        `Only SENT shipments can begin receiving (current: ${shipment.status})`
      );
    }
    shipment.status = 'RECEIVING';
    shipment.receivingStartedAt = new Date();
    await shipment.save();

    await auditService.recordEvent({
      eventType: 'DARKSTORE_RECEIVING_STARTED',
      actorId: adminUserId,
      actorRole: 'ADMIN',
      resourceId: shipment._id.toString(),
      resourceType: 'SHIPMENT',
      payload: { shipmentNumber: shipment.shipmentNumber, storeId: shipment.storeId },
    });

    return shipment;
  }

  /**
   * Dark Store Goods Receipt Note (GRN) confirmation:
   * - Accepts/rejects quantities per line
   * - Creates immutable GoodsReceiptNote
   * - Credits ONLY acceptedQty into Dark Store Inventory & InventoryBatches & InventoryLedger
   */
  public static async receiveShipmentGrn(
    shipmentId: string,
    adminUserId: string,
    input: {
      notes?: string;
      lines: Array<{
        productId: string;
        receivedQty: number;
        acceptedQty: number;
        rejectedQty?: number;
        rejectionReason?: string;
        binLocation?: string;
        batchNumber?: string;
        expiryDate?: string;
      }>;
    }
  ): Promise<{ grn: IGoodsReceiptNote; shipment: ISupplyShipment }> {
    if (!Array.isArray(input.lines) || input.lines.length === 0) {
      throw new BadRequestError('GRN confirmation requires at least one receiving line');
    }

    const shipmentPreview = await SupplyShipmentModel.findById(shipmentId).lean();
    if (!shipmentPreview) {
      throw new NotFoundError('Supply shipment not found');
    }
    if (!['SENT', 'RECEIVING'].includes(shipmentPreview.status)) {
      throw new BadRequestError(
        `Shipment already processed or invalid state: ${shipmentPreview.status}`
      );
    }

    const lineByProductId = new Map(input.lines.map((l) => [l.productId.toString(), l]));

    const grnLines: any[] = [];
    let totalSubmitted = 0;
    let totalReceived = 0;
    let totalAccepted = 0;
    let totalRejected = 0;

    for (const sLine of shipmentPreview.items) {
      const pIdStr = sLine.productId.toString();
      const rec = lineByProductId.get(pIdStr);
      const receivedQty = rec ? Number(rec.receivedQty) : sLine.submittedQty;
      const acceptedQty = rec ? Number(rec.acceptedQty) : receivedQty;
      const rejectedQty =
        rec && rec.rejectedQty !== undefined
          ? Number(rec.rejectedQty)
          : sLine.submittedQty - acceptedQty;

      if (!Number.isInteger(receivedQty) || receivedQty < 0) {
        throw new BadRequestError(
          `receivedQty for ${sLine.productName} must be a non-negative integer`
        );
      }
      if (!Number.isInteger(acceptedQty) || acceptedQty < 0 || acceptedQty > receivedQty) {
        throw new BadRequestError(
          `acceptedQty for ${sLine.productName} must be an integer between 0 and receivedQty`
        );
      }
      if (!Number.isInteger(rejectedQty) || rejectedQty < 0) {
        throw new BadRequestError(
          `rejectedQty for ${sLine.productName} must be a non-negative integer`
        );
      }
      if (rec && rec.rejectedQty !== undefined && acceptedQty + rejectedQty !== receivedQty) {
        throw new BadRequestError(
          `acceptedQty (${acceptedQty}) + rejectedQty (${rejectedQty}) must equal receivedQty (${receivedQty}) for ${sLine.productName}`
        );
      }

      if (rejectedQty > 0 && !rec?.rejectionReason?.trim()) {
        throw new BadRequestError(`Rejection/discrepancy reason required for ${sLine.productName}`);
      }

      const binLocation = rec?.binLocation?.trim() || 'A1-01';
      const batchNumber = rec?.batchNumber?.trim() || sLine.batchNumber;
      const expiryDate = rec?.expiryDate ? new Date(rec.expiryDate) : sLine.expiryDate;

      grnLines.push({
        productId: sLine.productId,
        productName: sLine.productName,
        submittedQty: sLine.submittedQty,
        receivedQty,
        acceptedQty,
        rejectedQty,
        rejectionReason: rec?.rejectionReason?.trim(),
        batchNumber,
        expiryDate,
        binLocation,
        supplyPricePaise: sLine.supplyPricePaise,
      });

      totalSubmitted += sLine.submittedQty;
      totalReceived += receivedQty;
      totalAccepted += acceptedQty;
      totalRejected += rejectedQty;
    }

    const discrepancyCount = Math.max(0, totalSubmitted - totalAccepted);
    const dateKey = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const grnNumber = `GRN-${dateKey}-${Math.floor(1000 + Math.random() * 9000)}`;
    const nextStatus =
      totalAccepted === 0
        ? 'REJECTED'
        : totalAccepted < totalSubmitted
          ? 'PARTIALLY_ACCEPTED'
          : 'ACCEPTED';

    const txResult = await withMongoTransaction(async (session) => {
      const sessOpt = session ? { session } : {};

      // Atomically transition SENT/RECEIVING -> terminal received state so concurrent double-GRN fails cleanly
      const updatedShipment = await SupplyShipmentModel.findOneAndUpdate(
        { _id: shipmentPreview._id, status: { $in: ['SENT', 'RECEIVING'] } },
        {
          $set: {
            status: nextStatus,
            receivedAt: new Date(),
            items: shipmentPreview.items.map((orig) => {
              const gLine = grnLines.find(
                (gl) => gl.productId.toString() === orig.productId.toString()
              );
              return gLine
                ? {
                    ...orig,
                    receivedQty: gLine.receivedQty,
                    acceptedQty: gLine.acceptedQty,
                    rejectedQty: gLine.rejectedQty,
                    rejectionReason: gLine.rejectionReason,
                    binLocation: gLine.binLocation,
                  }
                : orig;
            }),
          },
        },
        { returnDocument: 'after', ...sessOpt }
      );

      if (!updatedShipment) {
        throw new BadRequestError('Shipment has already been processed concurrently');
      }

      const grn = new GoodsReceiptNoteModel({
        grnNumber,
        shipmentId: updatedShipment._id,
        shipmentNumber: updatedShipment.shipmentNumber,
        supplierId: updatedShipment.supplierId,
        storeId: updatedShipment.storeId,
        lines: grnLines,
        totalSubmitted,
        totalReceived,
        totalAccepted,
        totalRejected,
        discrepancyCount,
        notes: input.notes?.trim(),
        receivedBy: adminUserId,
        receivedAt: new Date(),
      });
      await grn.save(sessOpt);

      updatedShipment.grnId = grn._id;
      await updatedShipment.save(sessOpt);

      // Clear in-transit count for this shipment
      await this.markInTransitForShipment(updatedShipment, -1, session);

      // Credit ONLY accepted quantities into Dark Store Inventory & Batches & Ledger
      await InventoryService.receiveIntoStore({
        storeId: updatedShipment.storeId,
        supplierId: updatedShipment.supplierId,
        grnId: grn._id,
        grnNumber: grn.grnNumber,
        shipmentId: updatedShipment._id,
        lines: grnLines.map((gl) => ({
          productId: gl.productId,
          acceptedQty: gl.acceptedQty,
          batchNumber: gl.batchNumber,
          expiryDate: gl.expiryDate,
          binLocation: gl.binLocation,
          supplyPricePaise: gl.supplyPricePaise,
        })),
        actorId: adminUserId,
        session,
      });

      return { grn, shipment: updatedShipment };
    });

    const { grn, shipment } = txResult;

    // Notify supplier + admins in real time (zero customer order PII)
    realtimeService.emitShipmentReceived(
      shipment.supplierId.toString(),
      grn.toObject(),
      shipment.toObject()
    );

    await auditService.recordEvent({
      eventType: 'DARKSTORE_GRN_RECEIVED',
      actorId: adminUserId,
      actorRole: 'ADMIN',
      resourceId: grn._id.toString(),
      resourceType: 'GRN',
      payload: {
        grnNumber,
        shipmentNumber: shipment.shipmentNumber,
        storeId: shipment.storeId,
        totalSubmitted,
        totalAccepted,
        totalRejected,
      },
    });

    return { grn, shipment };
  }

  // ──────────────────────────────────────────────────────────────────────────
  // 3. SUPPLIER AGGREGATE STOCK TOTALS, CONSIGNMENT STATEMENT & ALERTS
  // (Zero order IDs, zero customer names, zero delivery addresses)
  // ──────────────────────────────────────────────────────────────────────────
  public static async getSupplierStockSummary(supplierId: string) {
    const sId = new mongoose.Types.ObjectId(supplierId);
    const [products, shipments, invItems, ledgerEntries] = await Promise.all([
      ProductModel.find({ merchantId: sId }).lean(),
      SupplyShipmentModel.find({ supplierId: sId, status: { $ne: 'CANCELLED' } }).lean(),
      InventoryItemModel.find({ supplierId: sId }).lean(),
      InventoryLedgerModel.find({ supplierId: sId }).lean(),
    ]);

    const perProduct = new Map<
      string,
      {
        productId: string;
        name: string;
        packLabel: string;
        category: string;
        approvalStatus: string;
        supplyPricePaise: number;
        sellingPricePaise: number;
        sentQty: number;
        acceptedQty: number;
        rejectedQty: number;
        soldQty: number;
        damagedOrExpiredQty: number;
        returnedQty: number;
        onHandQty: number;
      }
    >();

    for (const p of products) {
      perProduct.set(p._id.toString(), {
        productId: p._id.toString(),
        name: p.name,
        packLabel: `${p.packageSize} ${p.packageUnit}`,
        category: p.category,
        approvalStatus: p.approvalStatus || 'APPROVED',
        supplyPricePaise: p.supplyPricePaise ?? p.pricePaise,
        sellingPricePaise: p.pricePaise,
        sentQty: 0,
        acceptedQty: 0,
        rejectedQty: 0,
        soldQty: 0,
        damagedOrExpiredQty: 0,
        returnedQty: 0,
        onHandQty: 0,
      });
    }

    for (const sh of shipments) {
      if (sh.status === 'DRAFT') continue;
      for (const line of sh.items) {
        const entry = perProduct.get(line.productId.toString());
        if (!entry) continue;
        entry.sentQty += line.submittedQty || 0;
        entry.acceptedQty += line.acceptedQty || 0;
        entry.rejectedQty += line.rejectedQty || 0;
      }
    }

    for (const inv of invItems) {
      const entry = perProduct.get(inv.productId.toString());
      if (!entry) continue;
      entry.onHandQty += Math.max(0, inv.onHand || 0);
      entry.returnedQty += Math.max(0, inv.returned || 0);
      entry.damagedOrExpiredQty += Math.max(0, (inv.damaged || 0) + (inv.expired || 0));
    }

    for (const le of ledgerEntries) {
      const entry = perProduct.get(le.productId.toString());
      if (!entry) continue;
      if (le.type === 'SOLD') {
        entry.soldQty += Math.abs(le.quantityDelta || le.reservedDelta || 0);
      }
    }

    return Array.from(perProduct.values());
  }

  public static async getConsignmentStatement(supplierId: string) {
    const sId = new mongoose.Types.ObjectId(supplierId);
    const [stockSummary, soldAndReturnedLedger, payouts] = await Promise.all([
      this.getSupplierStockSummary(supplierId),
      InventoryLedgerModel.find({
        supplierId: sId,
        type: { $in: ['SOLD', 'RETURNED', 'SENT_BACK'] },
      })
        .populate('productId', 'name supplyPricePaise pricePaise')
        .sort({ createdAt: -1 })
        .limit(100)
        .lean(),
      SupplierPayoutModel.find({ supplierId: sId }).sort({ paidAt: -1 }).lean(),
    ]);

    let earnedSoldPaise = 0;
    let returnsDeductionPaise = 0;

    const movementLines = soldAndReturnedLedger.map((entry: any) => {
      const unitRate =
        entry.unitSupplyPricePaise ??
        entry.productId?.supplyPricePaise ??
        entry.productId?.pricePaise ??
        0;
      const units = Math.abs(entry.quantityDelta || 0);
      const amountPaise = units * unitRate;

      if (entry.type === 'SOLD') {
        earnedSoldPaise += amountPaise;
      } else {
        returnsDeductionPaise += amountPaise;
      }

      return {
        id: entry._id.toString(),
        date: entry.createdAt,
        productName: entry.productId?.name || 'SKU',
        type: entry.type,
        units,
        unitSupplyPricePaise: unitRate,
        amountPaise: entry.type === 'SOLD' ? amountPaise : -amountPaise,
        storeId: entry.storeId,
        batchNumber: entry.batchNumber,
      };
    });

    const totalPaidPaise = payouts.reduce((sum, p) => sum + (p.amountPaise || 0), 0);
    const netEarnedPaise = Math.max(0, earnedSoldPaise - returnsDeductionPaise);
    const amountOwedPaise = Math.max(0, netEarnedPaise - totalPaidPaise);

    return {
      commercialModel: 'CONSIGNMENT',
      summary: {
        earnedSoldPaise,
        returnsDeductionPaise,
        netEarnedPaise,
        totalPaidPaise,
        amountOwedPaise,
        totalUnitsSold: stockSummary.reduce((s, r) => s + r.soldQty, 0),
        totalUnitsReturned: stockSummary.reduce((s, r) => s + r.returnedQty, 0),
        totalUnitsOnHand: stockSummary.reduce((s, r) => s + r.onHandQty, 0),
      },
      movements: movementLines,
      payouts,
    };
  }

  public static async getSupplierAlerts(supplierId: string) {
    const sId = new mongoose.Types.ObjectId(supplierId);
    const next7Days = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    const [products, nearExpiryBatches] = await Promise.all([
      ProductModel.find({ merchantId: sId, approvalStatus: 'APPROVED', isActive: true }).lean(),
      InventoryBatchModel.find({
        supplierId: sId,
        status: 'ACTIVE',
        qtyRemaining: { $gt: 0 },
        expiryDate: { $lte: next7Days },
      })
        .populate('productId', 'name packageSize packageUnit')
        .sort({ expiryDate: 1 })
        .lean(),
    ]);

    const lowStock = products
      .filter((p) => (p.availableStock || 0) <= (p.lowStockThreshold ?? 10))
      .map((p) => ({
        productId: p._id.toString(),
        name: p.name,
        availableStock: p.availableStock || 0,
        threshold: p.lowStockThreshold ?? 10,
        recommendedReplenishQty: Math.max(
          20,
          (p.lowStockThreshold ?? 10) * 3 - (p.availableStock || 0)
        ),
      }));

    return {
      lowStock,
      nearExpiry: nearExpiryBatches.map((b: any) => ({
        batchId: b._id.toString(),
        batchNumber: b.batchNumber,
        productName: b.productId?.name || 'SKU',
        storeId: b.storeId,
        binLocation: b.binLocation,
        qtyRemaining: b.qtyRemaining,
        expiryDate: b.expiryDate,
      })),
    };
  }

  public static async listAdminStatementsAndRecordPayouts() {
    const suppliers = await MerchantModel.find({ status: 'APPROVED' }).lean();
    const statements = await Promise.all(
      suppliers.map(async (sup) => {
        const stmt = await this.getConsignmentStatement(sup._id.toString());
        return {
          supplierId: sup._id.toString(),
          businessName: sup.businessName,
          contactEmail: sup.contactEmail,
          ...stmt.summary,
          payouts: stmt.payouts,
        };
      })
    );
    return statements;
  }

  public static async recordSupplierPayout(
    adminUserId: string,
    input: {
      supplierId: string;
      amountPaise: number;
      referenceNumber: string;
      periodLabel: string;
      notes?: string;
    }
  ) {
    await this.assertApprovedSupplier(input.supplierId);
    const amt = Number(input.amountPaise);
    if (!Number.isInteger(amt) || amt <= 0) {
      throw new BadRequestError('amountPaise must be a positive integer');
    }

    const payoutNumber = `PAY-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Math.floor(1000 + Math.random() * 9000)}`;
    const payout = await SupplierPayoutModel.create({
      payoutNumber,
      supplierId: new mongoose.Types.ObjectId(input.supplierId),
      amountPaise: amt,
      referenceNumber: input.referenceNumber.trim(),
      periodLabel: input.periodLabel.trim(),
      notes: input.notes?.trim(),
      recordedBy: adminUserId,
      paidAt: new Date(),
    });

    await auditService.recordEvent({
      eventType: 'SUPPLIER_PAYOUT_RECORDED',
      actorId: adminUserId,
      actorRole: 'ADMIN',
      resourceId: payout._id.toString(),
      resourceType: 'SUPPLIER_PAYOUT',
      payload: {
        payoutNumber,
        supplierId: input.supplierId,
        amountPaise: amt,
        referenceNumber: input.referenceNumber,
      },
    });

    return payout;
  }
}
