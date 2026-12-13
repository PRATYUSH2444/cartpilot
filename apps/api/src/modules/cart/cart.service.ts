import mongoose from 'mongoose';
import { CartModel, ICart } from './cart.model.js';
import { ProductModel, IProduct } from '../catalog/product.model.js';
import { MerchantModel } from '../merchants/merchant.model.js';
import { PricingService, CalculatedPricing } from '../pricing/pricing.service.js';
import { AppError, NotFoundError } from '../../common/errors/app-error.js';
import { approvalService } from '../approvals/approval.service.js';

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
  version: number;
  status: string;
  items: PopulatedCartItem[];
  pricing: CalculatedPricing;
  itemCount: number;
  deliveryNote?: string;
  deliveryEstimate?: CartDeliveryEstimate;
}

export class CartService {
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

  /**
   * Retrieves or creates an active cart for the specified user and computes authoritative pricing.
   */
  public static async getOrCreateActiveCart(userId: string): Promise<CartResponse> {
    const userObjectId = new mongoose.Types.ObjectId(userId);

    let cart = await CartModel.findOne({ userId: userObjectId, status: 'ACTIVE' });
    if (!cart) {
      cart = await CartModel.create({
        userId: userObjectId,
        items: [],
        version: 1,
        status: 'ACTIVE',
      });
    } else {
      const wasNormalized = this.normalizeCartItems(cart);
      if (wasNormalized) {
        cart.version += 1;
        await cart.save();
      }
    }

    return this.buildCartResponse(cart);
  }

  /**
   * Executes an optimistic-locked read-compute-CAS mutation against the user's active cart
   * with bounded retries so concurrent requests never overwrite each other or skip versions.
   */
  private static async mutateCartAtomically(
    userId: string,
    mutator: (cart: ICart) => Promise<{ items?: ICart['items']; deliveryNote?: string } | void>
  ): Promise<ICart> {
    const userObjectId = new mongoose.Types.ObjectId(userId);
    const MAX_ATTEMPTS = 6;

    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      let cart = await CartModel.findOne({ userId: userObjectId, status: 'ACTIVE' });
      if (!cart) {
        try {
          cart = await CartModel.create({
            userId: userObjectId,
            items: [],
            version: 1,
            status: 'ACTIVE',
          });
        } catch {
          cart = await CartModel.findOne({ userId: userObjectId, status: 'ACTIVE' });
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

  /**
   * Adds an item to the user's active cart. Atomic stock safety & monotonic version increment.
   */
  public static async addItem(
    userId: string,
    productId: string,
    quantity: number
  ): Promise<CartResponse> {
    const productObjectId = new mongoose.Types.ObjectId(productId);

    const product = await ProductModel.findOne({ _id: productObjectId, isActive: true });
    if (!product) {
      throw new NotFoundError('Product not found or is currently unavailable');
    }

    const updatedCart = await this.mutateCartAtomically(userId, async (cart) => {
      const existingIndex = cart.items.findIndex((item) => item.productId.equals(productObjectId));
      const existingItem = existingIndex > -1 ? cart.items[existingIndex] : undefined;
      const existingQty = existingItem ? existingItem.quantity : 0;
      const requestedTotalQty = existingQty + quantity;

      if (requestedTotalQty > product.availableStock) {
        throw new AppError(
          'INSUFFICIENT_STOCK',
          `Requested quantity (${requestedTotalQty}) exceeds available stock (${product.availableStock}) for ${product.name}`,
          409,
          { availableStock: product.availableStock, requestedQuantity: requestedTotalQty }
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

    await approvalService.invalidateApprovalsForCart(updatedCart._id.toString());
    return this.buildCartResponse(updatedCart);
  }

  /**
   * Updates the quantity of a specific product in the cart.
   * If quantity is 0, the item is removed.
   */
  public static async updateItemQuantity(
    userId: string,
    productId: string,
    quantity: number
  ): Promise<CartResponse> {
    const productObjectId = new mongoose.Types.ObjectId(productId);
    const existingCartCheck = await CartModel.findOne({
      userId: new mongoose.Types.ObjectId(userId),
      status: 'ACTIVE',
    }).lean();
    if (!existingCartCheck) {
      throw new NotFoundError('Active cart not found');
    }

    const product =
      quantity > 0 ? await ProductModel.findOne({ _id: productObjectId, isActive: true }) : null;
    if (quantity > 0 && !product) {
      throw new NotFoundError('Product not found or unavailable');
    }

    const updatedCart = await this.mutateCartAtomically(userId, async (cart) => {
      if (quantity <= 0) {
        cart.items = cart.items.filter((item) => !item.productId.equals(productObjectId)) as any;
        return;
      }

      if (product && quantity > product.availableStock) {
        throw new AppError(
          'INSUFFICIENT_STOCK',
          `Requested quantity (${quantity}) exceeds available stock (${product.availableStock}) for ${product.name}`,
          409,
          { availableStock: product.availableStock, requestedQuantity: quantity }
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

    await approvalService.invalidateApprovalsForCart(updatedCart._id.toString());
    return this.buildCartResponse(updatedCart);
  }

  /**
   * Removes a specific item from the cart idempotently.
   */
  public static async removeItem(userId: string, productId: string): Promise<CartResponse> {
    const productObjectId = new mongoose.Types.ObjectId(productId);
    const existingCartCheck = await CartModel.findOne({
      userId: new mongoose.Types.ObjectId(userId),
      status: 'ACTIVE',
    }).lean();
    if (!existingCartCheck) {
      throw new NotFoundError('Active cart not found');
    }

    const updatedCart = await this.mutateCartAtomically(userId, async (cart) => {
      cart.items = cart.items.filter((item) => !item.productId.equals(productObjectId)) as any;
    });

    await approvalService.invalidateApprovalsForCart(updatedCart._id.toString());
    return this.buildCartResponse(updatedCart);
  }

  /**
   * Clears all items in the active cart.
   */
  public static async clearCart(userId: string): Promise<CartResponse> {
    const existingCartCheck = await CartModel.findOne({
      userId: new mongoose.Types.ObjectId(userId),
      status: 'ACTIVE',
    }).lean();
    if (!existingCartCheck) {
      return this.getOrCreateActiveCart(userId);
    }

    const updatedCart = await this.mutateCartAtomically(userId, async (cart) => {
      cart.items = [] as any;
    });

    await approvalService.invalidateApprovalsForCart(updatedCart._id.toString());
    return this.buildCartResponse(updatedCart);
  }

  /**
   * Updates the shopper delivery note on the active cart.
   */
  public static async updateDeliveryNote(
    userId: string,
    deliveryNote: string
  ): Promise<CartResponse> {
    const updatedCart = await this.mutateCartAtomically(userId, async () => ({
      deliveryNote: deliveryNote.trim(),
    }));
    return this.buildCartResponse(updatedCart);
  }

  /**
   * Helper that populates product details and applies authoritative pure server pricing.
   */
  public static async buildCartResponse(cart: ICart): Promise<CartResponse> {
    this.normalizeCartItems(cart);

    const productIds = cart.items.map((i) => i.productId);
    const products =
      productIds.length > 0 ? await ProductModel.find({ _id: { $in: productIds } }) : [];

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

    if (cart.items.length === 0) {
      const pricing = PricingService.calculate([]);
      return {
        id: cart._id.toString(),
        userId: cart.userId.toString(),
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
          availableStock: prod.availableStock,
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
      userId: cart.userId.toString(),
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
