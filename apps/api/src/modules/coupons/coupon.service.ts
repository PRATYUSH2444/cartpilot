import mongoose from 'mongoose';
import { CouponModel, ICoupon, CouponDiscountType } from './coupon.model.js';
import { OrderModel } from '../orders/order.model.js';
import { BadRequestError, ForbiddenError, NotFoundError } from '../../common/errors/app-error.js';
import { realtimeService } from '../realtime/websocket.service.js';

export interface CouponValidationResult {
  isValid: boolean;
  coupon?: {
    id: string;
    code: string;
    title: string;
    description: string;
    discountType: CouponDiscountType;
    discountValue: number;
    minOrderPaise: number;
    maxDiscountPaise: number;
    firstOrderOnly: boolean;
    badge?: string;
    merchantId?: string | null;
    validUntil?: string | null;
  };
  discountPaise: number;
  discountRupees: number;
  reason?: string;
}

export class CouponService {
  /**
   * Idempotently ensures core platform promo codes exist in MongoDB.
   */
  public static async ensureDefaultCoupons(): Promise<void> {
    const existingCount = await CouponModel.countDocuments();
    if (existingCount > 0) return;

    const defaults = [
      {
        code: 'WELCOME',
        title: 'Welcome First Order Bonus',
        description: 'Flat ₹100 OFF on your first grocery basket of ₹300 or more.',
        discountType: 'FLAT' as CouponDiscountType,
        discountValue: 100,
        minOrderPaise: 30000,
        maxDiscountPaise: 10000,
        firstOrderOnly: true,
        badge: 'FIRST ORDER',
        merchantId: null,
        validUntil: new Date('2027-12-31T23:59:59.000Z'),
        isActive: true,
      },
      {
        code: 'FRESH50',
        title: 'Everyday Fresh Savings',
        description: 'Flat ₹50 OFF on orders above ₹399 across all groceries.',
        discountType: 'FLAT' as CouponDiscountType,
        discountValue: 50,
        minOrderPaise: 39900,
        maxDiscountPaise: 5000,
        firstOrderOnly: false,
        badge: 'POPULAR',
        merchantId: null,
        validUntil: new Date('2027-12-31T23:59:59.000Z'),
        isActive: true,
      },
    ];

    for (const def of defaults) {
      await CouponModel.findOneAndUpdate(
        { code: def.code },
        { $setOnInsert: def },
        { upsert: true }
      );
    }
  }

  private static serializeCoupon(c: ICoupon) {
    return {
      id: c._id.toString(),
      code: c.code,
      title: c.title,
      description: c.description,
      discountType: c.discountType,
      discountValue: c.discountValue,
      discountAmount: c.discountValue,
      minOrderPaise: c.minOrderPaise,
      minCartValue: Math.round(c.minOrderPaise / 100),
      maxDiscountPaise: c.maxDiscountPaise,
      firstOrderOnly: c.firstOrderOnly,
      badge: c.badge,
      merchantId: c.merchantId ? c.merchantId.toString() : null,
      validUntil: c.validUntil ? new Date(c.validUntil).toISOString() : null,
      usageLimit: c.usageLimit ?? null,
      usageCount: c.usageCount || 0,
      totalDiscountGivenPaise: c.totalDiscountGivenPaise || 0,
      totalAttributedSalesPaise: c.totalAttributedSalesPaise || 0,
      isActive: c.isActive,
    };
  }

  public static async isUserFirstOrder(userId: string): Promise<boolean> {
    if (!mongoose.Types.ObjectId.isValid(userId)) return true;
    const priorActiveOrderCount = await OrderModel.countDocuments({
      userId: new mongoose.Types.ObjectId(userId),
      status: { $nin: ['CANCELLED', 'REJECTED', 'FAILED'] },
    });
    return priorActiveOrderCount === 0;
  }

  public static computeDiscountPaise(coupon: ICoupon, itemsTotalPaise: number): number {
    if (itemsTotalPaise <= 0) return 0;
    if (coupon.discountType === 'PERCENT') {
      const pct = Math.max(0, Math.min(100, coupon.discountValue));
      const rawDiscount = Math.round((itemsTotalPaise * pct) / 100);
      const cap = coupon.maxDiscountPaise > 0 ? coupon.maxDiscountPaise : itemsTotalPaise;
      return Math.min(itemsTotalPaise, cap, rawDiscount);
    }
    const flatPaise = Math.max(0, Math.round(coupon.discountValue * 100));
    const cap =
      coupon.maxDiscountPaise > 0 ? Math.min(flatPaise, coupon.maxDiscountPaise) : flatPaise;
    return Math.min(itemsTotalPaise, cap);
  }

  /**
   * Validates a coupon against MongoDB rules, expiry, merchant scope, and user first-order status.
   */
  public static async validateCoupon(params: {
    code: string;
    userId?: string;
    itemsTotalPaise: number;
    merchantIds?: string[];
  }): Promise<CouponValidationResult> {
    await this.ensureDefaultCoupons();
    const cleanCode = params.code.trim().toUpperCase();
    if (!cleanCode) {
      return {
        isValid: false,
        discountPaise: 0,
        discountRupees: 0,
        reason: 'Coupon code is required.',
      };
    }

    const coupon = await CouponModel.findOne({ code: cleanCode });
    if (!coupon || !coupon.isActive) {
      return {
        isValid: false,
        discountPaise: 0,
        discountRupees: 0,
        reason: `Coupon '${cleanCode}' is invalid or no longer active.`,
      };
    }

    const now = new Date();
    if (coupon.validFrom && new Date(coupon.validFrom) > now) {
      return {
        isValid: false,
        coupon: this.serializeCoupon(coupon),
        discountPaise: 0,
        discountRupees: 0,
        reason: `Coupon '${cleanCode}' is not active yet.`,
      };
    }
    if (coupon.validUntil && new Date(coupon.validUntil) < now) {
      return {
        isValid: false,
        coupon: this.serializeCoupon(coupon),
        discountPaise: 0,
        discountRupees: 0,
        reason: `Coupon '${cleanCode}' has expired.`,
      };
    }

    if (coupon.usageLimit && coupon.usageLimit > 0 && coupon.usageCount >= coupon.usageLimit) {
      return {
        isValid: false,
        coupon: this.serializeCoupon(coupon),
        discountPaise: 0,
        discountRupees: 0,
        reason: `Coupon '${cleanCode}' has reached its maximum redemption limit.`,
      };
    }

    if (coupon.merchantId && params.merchantIds && params.merchantIds.length > 0) {
      const targetMerchant = coupon.merchantId.toString();
      if (!params.merchantIds.includes(targetMerchant)) {
        return {
          isValid: false,
          coupon: this.serializeCoupon(coupon),
          discountPaise: 0,
          discountRupees: 0,
          reason: `Coupon '${cleanCode}' is only valid for items from the issuing store.`,
        };
      }
    }

    if (coupon.firstOrderOnly && params.userId) {
      const isFirst = await this.isUserFirstOrder(params.userId);
      if (!isFirst) {
        return {
          isValid: false,
          coupon: this.serializeCoupon(coupon),
          discountPaise: 0,
          discountRupees: 0,
          reason: `Coupon '${coupon.code}' is valid on your first order only.`,
        };
      }
    }

    // Single-use per user across active/completed orders (failed/cancelled orders restore eligibility)
    if (params.userId && mongoose.Types.ObjectId.isValid(params.userId)) {
      const alreadyRedeemedByUser = await OrderModel.exists({
        userId: new mongoose.Types.ObjectId(params.userId),
        couponCode: cleanCode,
        status: { $nin: ['CANCELLED', 'REJECTED', 'FAILED', 'RETURNED'] },
      });
      if (alreadyRedeemedByUser) {
        return {
          isValid: false,
          coupon: this.serializeCoupon(coupon),
          discountPaise: 0,
          discountRupees: 0,
          reason: `You have already redeemed coupon '${coupon.code}'. Coupons are single-use per shopper.`,
        };
      }
    }

    if (params.itemsTotalPaise < coupon.minOrderPaise) {
      const shortfallRupees = Math.ceil((coupon.minOrderPaise - params.itemsTotalPaise) / 100);
      const minRupees = Math.round(coupon.minOrderPaise / 100);
      return {
        isValid: false,
        coupon: this.serializeCoupon(coupon),
        discountPaise: 0,
        discountRupees: 0,
        reason: `Add ₹${shortfallRupees} more to use '${coupon.code}' (min order ₹${minRupees}).`,
      };
    }

    const discountPaise = this.computeDiscountPaise(coupon, params.itemsTotalPaise);
    return {
      isValid: discountPaise > 0,
      coupon: this.serializeCoupon(coupon),
      discountPaise,
      discountRupees: Math.round((discountPaise / 100) * 100) / 100,
    };
  }

  public static async listShopperCoupons(userId?: string, itemsTotalPaise = 0) {
    await this.ensureDefaultCoupons();
    const now = new Date();
    const coupons = await CouponModel.find({
      isActive: true,
      $or: [{ validUntil: null }, { validUntil: { $gte: now } }],
    }).sort({ firstOrderOnly: -1, createdAt: -1 });

    const isFirstOrder = userId ? await this.isUserFirstOrder(userId) : true;
    const usedCodesSet = new Set<string>();
    if (userId && mongoose.Types.ObjectId.isValid(userId)) {
      const usedOrders = await OrderModel.find({
        userId: new mongoose.Types.ObjectId(userId),
        couponCode: { $ne: null },
        status: { $nin: ['CANCELLED', 'REJECTED', 'FAILED', 'RETURNED'] },
      })
        .select('couponCode')
        .lean();
      usedOrders.forEach((o) => {
        if (o.couponCode) usedCodesSet.add(o.couponCode.toUpperCase());
      });
    }

    const evaluated = coupons.map((c) => {
      const serialized = this.serializeCoupon(c);
      let isEligible = true;
      let reason: string | undefined;

      if (c.usageLimit && c.usageLimit > 0 && c.usageCount >= c.usageLimit) {
        isEligible = false;
        reason = 'Maximum redemption limit reached.';
      } else if (usedCodesSet.has(c.code.toUpperCase())) {
        isEligible = false;
        reason = `You have already redeemed coupon '${c.code}'.`;
      } else if (c.firstOrderOnly && !isFirstOrder) {
        isEligible = false;
        reason = `Coupon '${c.code}' is valid on your first order only.`;
      } else if (itemsTotalPaise > 0 && itemsTotalPaise < c.minOrderPaise) {
        isEligible = false;
        const shortfall = Math.ceil((c.minOrderPaise - itemsTotalPaise) / 100);
        reason = `Add ₹${shortfall} more to unlock '${c.code}' (min ₹${Math.round(c.minOrderPaise / 100)}).`;
      }

      const estimatedDiscountPaise =
        isEligible && itemsTotalPaise > 0
          ? this.computeDiscountPaise(c, itemsTotalPaise)
          : c.discountType === 'FLAT'
            ? Math.round(c.discountValue * 100)
            : c.maxDiscountPaise || 0;

      return {
        ...serialized,
        isEligible,
        reason,
        estimatedDiscountPaise,
      };
    });

    return {
      isFirstOrder,
      coupons: evaluated,
    };
  }

  public static async getMerchantMarketingDashboard(merchantId?: string, role?: string) {
    await this.ensureDefaultCoupons();
    const query =
      role === 'ADMIN' || !merchantId
        ? {}
        : {
            $or: [{ merchantId: new mongoose.Types.ObjectId(merchantId) }, { merchantId: null }],
          };

    const coupons = await CouponModel.find(query).sort({ createdAt: -1 });

    const serialized = coupons.map((c) => ({
      ...this.serializeCoupon(c),
      scope: c.merchantId ? 'STORE' : 'PLATFORM',
    }));

    const totalRedemptions = serialized.reduce((sum, c) => sum + c.usageCount, 0);
    const totalDiscountGivenPaise = serialized.reduce(
      (sum, c) => sum + c.totalDiscountGivenPaise,
      0
    );
    const incrementalSalesPaise = serialized.reduce(
      (sum, c) => sum + c.totalAttributedSalesPaise,
      0
    );

    return {
      coupons: serialized,
      stats: {
        totalRedemptions,
        totalDiscountGivenPaise,
        incrementalSalesPaise,
        roiMultiplier:
          totalDiscountGivenPaise > 0
            ? Number((incrementalSalesPaise / totalDiscountGivenPaise).toFixed(1))
            : 0,
      },
    };
  }

  public static async createCoupon(input: {
    code: string;
    title?: string;
    description?: string;
    discountType?: CouponDiscountType;
    discountValue: number;
    minOrderPaise: number;
    maxDiscountPaise?: number;
    firstOrderOnly?: boolean;
    badge?: string;
    validUntil?: string | null;
    usageLimit?: number | null;
    merchantId?: string;
    role?: string;
  }) {
    const cleanCode = (input.code || '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '');
    if (cleanCode.length < 3 || cleanCode.length > 24) {
      throw new BadRequestError('Coupon code must be 3–24 alphanumeric characters');
    }

    const existing = await CouponModel.findOne({ code: cleanCode });
    if (existing) {
      throw new BadRequestError(`Coupon code '${cleanCode}' already exists`);
    }

    const discountType: CouponDiscountType = input.discountType === 'PERCENT' ? 'PERCENT' : 'FLAT';
    if (!Number.isFinite(input.discountValue) || input.discountValue <= 0) {
      throw new BadRequestError('Discount value must be greater than zero');
    }
    if (discountType === 'PERCENT' && input.discountValue > 90) {
      throw new BadRequestError('Percentage discount cannot exceed 90%');
    }

    const minOrderPaise = Math.max(0, Math.round(Number(input.minOrderPaise || 0)));
    const maxDiscountPaise =
      input.maxDiscountPaise !== undefined && input.maxDiscountPaise > 0
        ? Math.round(Number(input.maxDiscountPaise))
        : discountType === 'FLAT'
          ? Math.round(input.discountValue * 100)
          : 25000;

    const defaultDesc =
      discountType === 'FLAT'
        ? `Flat ₹${input.discountValue} OFF on orders above ₹${Math.round(minOrderPaise / 100)}.`
        : `${input.discountValue}% OFF (up to ₹${Math.round(maxDiscountPaise / 100)}) on orders above ₹${Math.round(minOrderPaise / 100)}.`;

    const coupon = await CouponModel.create({
      code: cleanCode,
      title: input.title?.trim() || `${cleanCode} Store Offer`,
      description: input.description?.trim() || defaultDesc,
      discountType,
      discountValue: input.discountValue,
      minOrderPaise,
      maxDiscountPaise,
      firstOrderOnly: Boolean(input.firstOrderOnly),
      badge:
        input.badge?.trim() ||
        (discountType === 'PERCENT'
          ? `${input.discountValue}% OFF`
          : `₹${input.discountValue} OFF`),
      merchantId:
        input.role === 'ADMIN'
          ? input.merchantId
            ? new mongoose.Types.ObjectId(input.merchantId)
            : null
          : input.merchantId
            ? new mongoose.Types.ObjectId(input.merchantId)
            : null,
      validUntil: input.validUntil
        ? new Date(input.validUntil)
        : new Date('2027-12-31T23:59:59.000Z'),
      usageLimit: input.usageLimit && input.usageLimit > 0 ? input.usageLimit : null,
      isActive: true,
    });

    const publicCoupon = {
      id: coupon._id.toString(),
      code: coupon.code,
      title: coupon.title,
      description: coupon.description,
      discountType: coupon.discountType,
      discountValue: coupon.discountValue,
      minOrderPaise: coupon.minOrderPaise,
      maxDiscountPaise: coupon.maxDiscountPaise,
      firstOrderOnly: coupon.firstOrderOnly,
      isActive: coupon.isActive,
    };
    realtimeService.emitToCustomers('coupon_updated', {
      action: 'created',
      coupon: publicCoupon,
    });
    realtimeService.emitToAdmins('coupon_updated', {
      action: 'created',
      coupon: this.serializeCoupon(coupon),
    });

    return this.serializeCoupon(coupon);
  }

  public static async toggleCoupon(
    couponId: string,
    isActive: boolean,
    actor: { role?: string; merchantId?: string }
  ) {
    if (!mongoose.Types.ObjectId.isValid(couponId)) {
      throw new BadRequestError('Invalid coupon ID');
    }
    const coupon = await CouponModel.findById(couponId);
    if (!coupon) throw new NotFoundError('Coupon not found');

    if (actor.role !== 'ADMIN') {
      if (!coupon.merchantId || coupon.merchantId.toString() !== actor.merchantId) {
        throw new ForbiddenError('You can only modify coupons created by your store');
      }
    }

    coupon.isActive = Boolean(isActive);
    await coupon.save();
    const serialized = this.serializeCoupon(coupon);
    realtimeService.emitToCustomers('coupon_updated', {
      action: 'updated',
      coupon: {
        id: serialized.id,
        code: serialized.code,
        isActive: serialized.isActive,
      },
    });
    realtimeService.emitToAdmins('coupon_updated', {
      action: 'updated',
      coupon: serialized,
    });
    return serialized;
  }

  public static async deleteCoupon(
    couponId: string,
    actor: { role?: string; merchantId?: string }
  ) {
    if (!mongoose.Types.ObjectId.isValid(couponId)) {
      throw new BadRequestError('Invalid coupon ID');
    }
    const coupon = await CouponModel.findById(couponId);
    if (!coupon) throw new NotFoundError('Coupon not found');

    if (actor.role !== 'ADMIN') {
      if (!coupon.merchantId || coupon.merchantId.toString() !== actor.merchantId) {
        throw new ForbiddenError('You can only delete coupons created by your store');
      }
    }

    await CouponModel.findByIdAndDelete(couponId);
    realtimeService.emitToCustomers('coupon_updated', { action: 'deleted', couponId });
    realtimeService.emitToAdmins('coupon_updated', { action: 'deleted', couponId });
  }

  public static async recordRedemption(
    code: string,
    discountPaise: number,
    orderTotalPaise: number
  ) {
    if (!code) return;
    const cleanCode = code.trim().toUpperCase();
    const now = new Date();
    const updated = await CouponModel.findOneAndUpdate(
      {
        code: cleanCode,
        isActive: true,
        $and: [
          {
            $or: [
              { validFrom: null },
              { validFrom: { $exists: false } },
              { validFrom: { $lte: now } },
            ],
          },
          {
            $or: [
              { validUntil: null },
              { validUntil: { $exists: false } },
              { validUntil: { $gte: now } },
            ],
          },
          {
            $expr: {
              $or: [
                { $lte: [{ $ifNull: ['$usageLimit', 0] }, 0] },
                { $lt: ['$usageCount', '$usageLimit'] },
              ],
            },
          },
        ],
      },
      {
        $inc: {
          usageCount: 1,
          totalDiscountGivenPaise: Math.max(0, Math.round(discountPaise)),
          totalAttributedSalesPaise: Math.max(0, Math.round(orderTotalPaise)),
        },
      },
      { returnDocument: 'after' }
    );
    if (!updated) {
      throw new BadRequestError(
        `Coupon '${cleanCode}' is no longer available or has reached its redemption limit.`,
        'INVALID_COUPON'
      );
    }
  }

  public static async reverseRedemption(
    code: string,
    discountPaise: number,
    orderTotalPaise: number
  ) {
    if (!code) return;
    await CouponModel.updateOne(
      { code: code.trim().toUpperCase(), usageCount: { $gt: 0 } },
      {
        $inc: {
          usageCount: -1,
          totalDiscountGivenPaise: -Math.max(0, Math.round(discountPaise)),
          totalAttributedSalesPaise: -Math.max(0, Math.round(orderTotalPaise)),
        },
      }
    );
  }
}
