import mongoose from 'mongoose';
import { CartModel, ICart } from './cart.model.js';
import { ProductModel, IProduct } from '../catalog/product.model.js';
import { MerchantModel } from '../merchants/merchant.model.js';
import { PricingService, CalculatedPricing } from '../pricing/pricing.service.js';
import { AppError, BadRequestError, NotFoundError } from '../../common/errors/app-error.js';
import { approvalService } from '../approvals/approval.service.js';
import { InventoryService } from '../inventory/inventory.service.js';

export type CartOwner = { userId: string } | { guestToken: string };

export interface PopulatedCartItem {
  variantId?: string;
  productId: string;
  name: string;
  slug: string;
  category: string;
  pricePaise: number;
  unitPricePaise: number;
  packageSize: number;
  packageUnit: string;
  availableStock: number;
  imageUrl?: string;
  quantity: number;
  itemTotalPaise: number;
  subtotalPaise: number;
  formattedItemTotal: string;
  addedAt: Date;
}

export interface CartDeliveryEstimate {
  prepMinutes: number;
  travelMinutes: number;
  totalDeliveryMinutes: number;
  workloadPreset: string;
  orderAcceptanceMode: string;
  formattedEta: string;
}

export interface CartResponse {
  id: string;
  userId: string;
  guestToken?: string;
  version: number;
  status: string;
  items: PopulatedCartItem[];
  pricing: CalculatedPricing;
  itemCount: number;
  deliveryNote?: string;
  deliveryEstimate?: CartDeliveryEstimate;
}

export class CartService {
  private static buildOwnerQuery(owner: CartOwner): Record<string, any> {
    if ('userId' in owner) {
      return { userId: new mongoose.Types.ObjectId(owner.userId), status: 'ACTIVE' };
    }
    const cleanGuest = owner.guestToken.trim();
    if (!cleanGuest || cleanGuest.length < 8) {
      throw new BadRequestError('Valid guestToken is required');
    }
    return { guestToken: cleanGuest, status: 'ACTIVE' };
  }

  private static buildCreateDoc(owner: CartOwner): Record<string, any> {
    if ('userId' in owner) {
      return {
        userId: new mongoose.Types.ObjectId(owner.userId),
        items: [],
        version: 1,
        status: 'ACTIVE',
      };
    }
    return {
      guestToken: owner.guestToken.trim(),
      items: [],
      version: 1,
      status: 'ACTIVE',
    };
  }

  /**
   * Internal helper to normalize and deduplicate cart items by productId.
   * Merges duplicate entries and ensures strictly unique productIds.
   */
  private static normalizeCartItems(cart: ICart): boolean {
    if (!cart.items || cart.items.length === 0) return false;

    const mergedMap = new Map<
      string,
      { productId: mongoose.Types.ObjectId; quantity: number; addedAt: Date }
    >();
    let hasDuplicates = false;

    for (const item of cart.items) {
      if (!item.productId) continue;
      const key = item.productId.toString();
      if (mergedMap.has(key)) {
        hasDuplicates = true;
        const existing = mergedMap.get(key)!;
        existing.quantity += item.quantity;
      } else {
        mergedMap.set(key, {
          productId: item.productId,
          quantity: item.quantity,
          addedAt: item.addedAt || new Date(),
        });
      }
    }

    if (hasDuplicates || cart.items.length !== mergedMap.size) {
      cart.items = Array.from(mergedMap.values()) as any;
      return true;
    }
    return false;
  }

  public static async getOrCreateActiveCartForOwner(
    owner: CartOwner,
    storeId?: string
  ): Promise<CartResponse> {
    const query = this.buildOwnerQuery(owner);

    let cart = await CartModel.findOne(query);
    if (!cart) {
      try {
        cart = await CartModel.create(this.buildCreateDoc(owner));
      } catch {
        cart = await CartModel.findOne(query);
        if (!cart) throw new NotFoundError('Active cart not found');
      }
    } else {
      const wasNormalized = this.normalizeCartItems(cart);
      if (wasNormalized) {
        cart.version += 1;
        await cart.save();
      }
    }

    return this.buildCartResponse(cart, storeId);
  }

  /**
   * Retrieves or creates an active cart for the specified user and computes authoritative pricing.
   */
  public static async getOrCreateActiveCart(
    userId: string,
    storeId?: string
  ): Promise<CartResponse> {
    return this.getOrCreateActiveCartForOwner({ userId }, storeId);
  }

  public static async getOrCreateGuestCart(
    guestToken: string,
    storeId?: string
  ): Promise<CartResponse> {
    return this.getOrCreateActiveCartForOwner({ guestToken }, storeId);
  }

  /**
   * Executes an optimistic-locked read-compute-CAS mutation against an owner's active cart
   * with bounded retries so concurrent requests never overwrite each other or skip versions.
   */
  private static async mutateCartAtomically(
    ownerOrUserId: CartOwner | string,
    mutator: (cart: ICart) => Promise<{ items?: ICart['items']; deliveryNote?: string } | void>
  ): Promise<ICart> {
    const owner: CartOwner =
      typeof ownerOrUserId === 'string' ? { userId: ownerOrUserId } : ownerOrUserId;
    const query = this.buildOwnerQuery(owner);
    const MAX_ATTEMPTS = 6;

    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      let cart = await CartModel.findOne(query);
      if (!cart) {
        try {
          cart = await CartModel.create(this.buildCreateDoc(owner));
        } catch {
          cart = await CartModel.findOne(query);
          if (!cart) throw new NotFoundError('Active cart not found');
        }
      }

      const expectedVersion = cart.version;
      this.normalizeCartItems(cart);
      const patch = await mutator(cart);

      const updateFields: Record<string, any> = {
        items: patch?.items ?? cart.items,
      };
      if (patch?.deliveryNote !== undefined) {
        updateFields.deliveryNote = patch.deliveryNote;
      }

      const updated = await CartModel.findOneAndUpdate(
        { _id: cart._id, version: expectedVersion },
        { $set: updateFields, $inc: { version: 1 } },
        { returnDocument: 'after' }
      );

      if (updated) {
        return updated;
      }
    }

    throw new AppError(
      'CART_CONCURRENCY_CONFLICT',
      'Your cart is being updated concurrently. Please retry in a moment.',
      409
    );
  }

  public static async addItemForOwner(
    owner: CartOwner,
    productId: string,
    quantity: number,
    storeId?: string
  ): Promise<CartResponse> {
    const productObjectId = new mongoose.Types.ObjectId(productId);

    const product = await ProductModel.findOne({ _id: productObjectId, isActive: true });
    if (!product) {
      throw new NotFoundError('Product not found or is currently unavailable');
    }

    const effectiveAvailableStock = await InventoryService.getStoreProductAvailability(
      storeId,
      product._id,
      product.availableStock
    );

    const updatedCart = await this.mutateCartAtomically(owner, async (cart) => {
      const existingIndex = cart.items.findIndex((item) => item.productId.equals(productObjectId));
      const existingItem = existingIndex > -1 ? cart.items[existingIndex] : undefined;
      const existingQty = existingItem ? existingItem.quantity : 0;
      const requestedTotalQty = existingQty + quantity;

      if (requestedTotalQty > effectiveAvailableStock) {
        throw new AppError(
          'INSUFFICIENT_STOCK',
          `Requested quantity (${requestedTotalQty}) exceeds available stock (${effectiveAvailableStock}) for ${product.name}`,
          409,
          {
            productId: product._id.toString(),
            productName: product.name,
            ...(storeId ? { storeId } : {}),
            availableStock: effectiveAvailableStock,
            requestedQuantity: requestedTotalQty,
          }
        );
      }

      if (existingItem) {
        existingItem.quantity = requestedTotalQty;
        existingItem.addedAt = new Date();
      } else {
        cart.items.push({
          productId: productObjectId,
          quantity,
          addedAt: new Date(),
        });
      }
    });

    if ('userId' in owner) {
      await approvalService.invalidateApprovalsForCart(updatedCart._id.toString());
    }
    return this.buildCartResponse(updatedCart, storeId);
  }

  public static async addItem(
    userId: string,
    productId: string,
    quantity: number,
    storeId?: string
  ): Promise<CartResponse> {
    return this.addItemForOwner({ userId }, productId, quantity, storeId);
  }

  public static async addGuestItem(
    guestToken: string,
    productId: string,
    quantity: number,
    storeId?: string
  ): Promise<CartResponse> {
    return this.addItemForOwner({ guestToken }, productId, quantity, storeId);
  }

  public static async updateItemQuantityForOwner(
    owner: CartOwner,
    productId: string,
    quantity: number,
    storeId?: string
  ): Promise<CartResponse> {
    const productObjectId = new mongoose.Types.ObjectId(productId);
    const existingCartCheck = await CartModel.findOne(this.buildOwnerQuery(owner)).lean();
    if (!existingCartCheck) {
      throw new NotFoundError('Active cart not found');
    }

    const product =
      quantity > 0 ? await ProductModel.findOne({ _id: productObjectId, isActive: true }) : null;
    if (quantity > 0 && !product) {
      throw new NotFoundError('Product not found or unavailable');
    }

    const effectiveAvailableStock = product
      ? await InventoryService.getStoreProductAvailability(
          storeId,
          product._id,
          product.availableStock
        )
      : 0;

    const updatedCart = await this.mutateCartAtomically(owner, async (cart) => {
      if (quantity <= 0) {
        cart.items = cart.items.filter((item) => !item.productId.equals(productObjectId)) as any;
        return;
      }

      if (product && quantity > effectiveAvailableStock) {
        throw new AppError(
          'INSUFFICIENT_STOCK',
          `Requested quantity (${quantity}) exceeds available stock (${effectiveAvailableStock}) for ${product.name}`,
          409,
          {
            productId: product._id.toString(),
            productName: product.name,
            ...(storeId ? { storeId } : {}),
            availableStock: effectiveAvailableStock,
            requestedQuantity: quantity,
          }
        );
      }

      const itemIndex = cart.items.findIndex((item) => item.productId.equals(productObjectId));
      if (itemIndex > -1 && cart.items[itemIndex]) {
        cart.items[itemIndex]!.quantity = quantity;
      } else {
        cart.items.push({
          productId: productObjectId,
          quantity,
          addedAt: new Date(),
        });
      }
    });

    if ('userId' in owner) {
      await approvalService.invalidateApprovalsForCart(updatedCart._id.toString());
    }
    return this.buildCartResponse(updatedCart, storeId);
  }

  public static async updateItemQuantity(
    userId: string,
    productId: string,
    quantity: number,
    storeId?: string
  ): Promise<CartResponse> {
    return this.updateItemQuantityForOwner({ userId }, productId, quantity, storeId);
  }

  public static async updateGuestItemQuantity(
    guestToken: string,
    productId: string,
    quantity: number,
    storeId?: string
  ): Promise<CartResponse> {
    return this.updateItemQuantityForOwner({ guestToken }, productId, quantity, storeId);
  }

  public static async removeItemForOwner(
    owner: CartOwner,
    productId: string,
    storeId?: string
  ): Promise<CartResponse> {
    const productObjectId = new mongoose.Types.ObjectId(productId);
    const existingCartCheck = await CartModel.findOne(this.buildOwnerQuery(owner)).lean();
    if (!existingCartCheck) {
      throw new NotFoundError('Active cart not found');
    }

    const updatedCart = await this.mutateCartAtomically(owner, async (cart) => {
      cart.items = cart.items.filter((item) => !item.productId.equals(productObjectId)) as any;
    });

    if ('userId' in owner) {
      await approvalService.invalidateApprovalsForCart(updatedCart._id.toString());
    }
    return this.buildCartResponse(updatedCart, storeId);
  }

  public static async removeItem(
    userId: string,
    productId: string,
    storeId?: string
  ): Promise<CartResponse> {
    return this.removeItemForOwner({ userId }, productId, storeId);
  }

  public static async removeGuestItem(
    guestToken: string,
    productId: string,
    storeId?: string
  ): Promise<CartResponse> {
    return this.removeItemForOwner({ guestToken }, productId, storeId);
  }

  public static async clearCartForOwner(owner: CartOwner, storeId?: string): Promise<CartResponse> {
    const existingCartCheck = await CartModel.findOne(this.buildOwnerQuery(owner)).lean();
    if (!existingCartCheck) {
      return this.getOrCreateActiveCartForOwner(owner, storeId);
    }

    const updatedCart = await this.mutateCartAtomically(owner, async (cart) => {
      cart.items = [] as any;
    });

    if ('userId' in owner) {
      await approvalService.invalidateApprovalsForCart(updatedCart._id.toString());
    }
    return this.buildCartResponse(updatedCart, storeId);
  }

  public static async clearCart(userId: string, storeId?: string): Promise<CartResponse> {
    return this.clearCartForOwner({ userId }, storeId);
  }

  public static async clearGuestCart(guestToken: string, storeId?: string): Promise<CartResponse> {
    return this.clearCartForOwner({ guestToken }, storeId);
  }

  public static async updateDeliveryNote(
    userId: string,
    deliveryNote: string,
    storeId?: string
  ): Promise<CartResponse> {
    const updatedCart = await this.mutateCartAtomically({ userId }, async () => ({
      deliveryNote: deliveryNote.trim(),
    }));
    return this.buildCartResponse(updatedCart, storeId);
  }

  /**
   * Atomically claims a guest active cart (idempotent across double calls) and merges its quantities
   * safely into the logged-in customer's active cart capped at live availableStock.
   */
  public static async mergeGuestCartToUser(
    guestToken: string,
    userId: string
  ): Promise<{ mergedItemsCount: number; cart: CartResponse }> {
    const cleanGuest = guestToken?.trim();
    if (!cleanGuest) {
      return {
        mergedItemsCount: 0,
        cart: await this.getOrCreateActiveCart(userId),
      };
    }

    const claimedGuestCart = await CartModel.findOneAndUpdate(
      { guestToken: cleanGuest, status: 'ACTIVE' },
      { $set: { status: 'CONVERTED' } },
      { returnDocument: 'before' }
    );

    if (!claimedGuestCart || !claimedGuestCart.items || claimedGuestCart.items.length === 0) {
      return {
        mergedItemsCount: 0,
        cart: await this.getOrCreateActiveCart(userId),
      };
    }

    const guestProductIds = claimedGuestCart.items.map((i) => i.productId);
    const liveProducts = await ProductModel.find({
      _id: { $in: guestProductIds },
      isActive: true,
    }).lean();
    const stockByProdId = new Map<string, number>();
    for (const p of liveProducts) {
      stockByProdId.set(p._id.toString(), Math.max(0, p.availableStock || 0));
    }

    let mergedItemsCount = 0;
    const updatedCart = await this.mutateCartAtomically({ userId }, async (userCart) => {
      for (const guestItem of claimedGuestCart.items) {
        const pid = guestItem.productId.toString();
        const availableStock = stockByProdId.get(pid) ?? 0;
        if (availableStock <= 0) continue;

        const existing = userCart.items.find((it) => it.productId.toString() === pid);
        if (existing) {
          const nextQty = Math.min(availableStock, existing.quantity + guestItem.quantity);
          if (nextQty > existing.quantity) {
            mergedItemsCount += nextQty - existing.quantity;
          }
          existing.quantity = nextQty;
          existing.addedAt = new Date();
        } else {
          const addQty = Math.min(availableStock, guestItem.quantity);
          if (addQty > 0) {
            mergedItemsCount += addQty;
            userCart.items.push({
              productId: guestItem.productId,
              quantity: addQty,
              addedAt: guestItem.addedAt || new Date(),
            });
          }
        }
      }

      if (claimedGuestCart.deliveryNote && !userCart.deliveryNote) {
        return { deliveryNote: claimedGuestCart.deliveryNote };
      }
      return;
    });

    await approvalService.invalidateApprovalsForCart(updatedCart._id.toString());
    return {
      mergedItemsCount,
      cart: await this.buildCartResponse(updatedCart),
    };
  }

  /**
   * Helper that populates product details and applies authoritative pure server pricing.
   */
  public static async buildCartResponse(cart: ICart, storeId?: string): Promise<CartResponse> {
    this.normalizeCartItems(cart);

    const productIds = cart.items.map((i) => i.productId);
    const [products, storeStockMap] = await Promise.all([
      productIds.length > 0 ? ProductModel.find({ _id: { $in: productIds } }) : Promise.resolve([]),
      storeId && productIds.length > 0
        ? InventoryService.getStoreSellableStockMap(storeId, productIds)
        : Promise.resolve(new Map<string, number>()),
    ]);

    // Real-time merchant delivery estimate lookup
    let deliveryEstimate: CartDeliveryEstimate = {
      prepMinutes: 30,
      travelMinutes: 15,
      totalDeliveryMinutes: 45,
      workloadPreset: 'NORMAL',
      orderAcceptanceMode: 'OPEN',
      formattedEta: '45 min instant delivery',
    };

    try {
      let targetMerchantId: any = null;
      if (products.length > 0 && products[0]?.merchantId) {
        targetMerchantId = products[0].merchantId;
      }
      let merchant = targetMerchantId ? await MerchantModel.findById(targetMerchantId) : null;
      if (!merchant) {
        merchant = await MerchantModel.findOne({ isActive: true });
      }
      if (merchant?.deliverySettings) {
        const ds = merchant.deliverySettings;
        const total = ds.totalDeliveryMinutes || ds.currentPrepMinutes + ds.estimatedTravelMinutes;
        deliveryEstimate = {
          prepMinutes: ds.currentPrepMinutes || 30,
          travelMinutes: ds.estimatedTravelMinutes || 15,
          totalDeliveryMinutes: total || 45,
          workloadPreset: ds.workloadPreset || 'NORMAL',
          orderAcceptanceMode: ds.orderAcceptanceMode || 'OPEN',
          formattedEta: `${total || 45} min instant delivery`,
        };
      }
    } catch {
      // Non-blocking fallback
    }

    const ownerId = cart.userId ? cart.userId.toString() : cart.guestToken || '';

    if (cart.items.length === 0) {
      const pricing = PricingService.calculate([]);
      return {
        id: cart._id.toString(),
        userId: ownerId,
        ...(cart.guestToken ? { guestToken: cart.guestToken } : {}),
        version: cart.version,
        status: cart.status,
        items: [],
        pricing,
        itemCount: 0,
        deliveryNote: cart.deliveryNote,
        deliveryEstimate,
      };
    }

    const productMap = new Map<string, IProduct>();
    for (const prod of products) {
      productMap.set(prod._id.toString(), prod);
    }

    const populatedItems: PopulatedCartItem[] = [];
    const pricingItems: { productId: string; pricePaise: number; quantity: number }[] = [];

    for (const cartItem of cart.items) {
      const prod = productMap.get(cartItem.productId.toString());
      if (prod && prod.isActive) {
        const storeAvail = storeStockMap.get(prod._id.toString());
        const effectiveStock = storeAvail !== undefined ? storeAvail : prod.availableStock;
        const itemTotalPaise = prod.pricePaise * cartItem.quantity;
        populatedItems.push({
          variantId: undefined,
          productId: prod._id.toString(),
          name: prod.name,
          slug: prod.slug,
          category: prod.category,
          pricePaise: prod.pricePaise,
          unitPricePaise: prod.pricePaise,
          packageSize: prod.packageSize,
          packageUnit: prod.packageUnit,
          availableStock: effectiveStock,
          imageUrl: prod.imageUrl,
          quantity: cartItem.quantity,
          itemTotalPaise,
          subtotalPaise: itemTotalPaise,
          formattedItemTotal: PricingService.formatPaise(itemTotalPaise),
          addedAt: cartItem.addedAt,
        });

        pricingItems.push({
          productId: prod._id.toString(),
          pricePaise: prod.pricePaise,
          quantity: cartItem.quantity,
        });
      }
    }

    const pricing = PricingService.calculate(pricingItems);
    const totalItemCount = populatedItems.reduce((acc, it) => acc + it.quantity, 0);

    return {
      id: cart._id.toString(),
      userId: ownerId,
      ...(cart.guestToken ? { guestToken: cart.guestToken } : {}),
      version: cart.version,
      status: cart.status,
      items: populatedItems,
      pricing,
      itemCount: totalItemCount,
      deliveryNote: cart.deliveryNote,
      deliveryEstimate,
    };
  }
}
