import mongoose, { Schema, Document, Model } from 'mongoose';

export type CouponDiscountType = 'FLAT' | 'PERCENT';

export interface ICoupon extends Document {
  _id: mongoose.Types.ObjectId;
  code: string;
  title: string;
  description: string;
  discountType: CouponDiscountType;
  /** Rupees for FLAT (e.g. 100 = ₹100) or Percentage 1-100 for PERCENT (e.g. 20 = 20%) */
  discountValue: number;
  minOrderPaise: number;
  maxDiscountPaise: number;
  firstOrderOnly: boolean;
  badge?: string;
  merchantId?: mongoose.Types.ObjectId | null;
  validFrom?: Date;
  validUntil?: Date | null;
  usageLimit?: number | null;
  usageCount: number;
  totalDiscountGivenPaise: number;
  totalAttributedSalesPaise: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const CouponSchema = new Schema<ICoupon>(
  {
    code: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
      index: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    description: {
      type: String,
      required: true,
      trim: true,
    },
    discountType: {
      type: String,
      enum: ['FLAT', 'PERCENT'],
      required: true,
      default: 'FLAT',
    },
    discountValue: {
      type: Number,
      required: true,
      min: 1,
    },
    minOrderPaise: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    maxDiscountPaise: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    firstOrderOnly: {
      type: Boolean,
      default: false,
    },
    badge: {
      type: String,
      trim: true,
    },
    merchantId: {
      type: Schema.Types.ObjectId,
      ref: 'Merchant',
      default: null,
      index: true,
    },
    validFrom: {
      type: Date,
      default: Date.now,
    },
    validUntil: {
      type: Date,
      default: null,
    },
    usageLimit: {
      type: Number,
      default: null,
    },
    usageCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    totalDiscountGivenPaise: {
      type: Number,
      default: 0,
      min: 0,
    },
    totalAttributedSalesPaise: {
      type: Number,
      default: 0,
      min: 0,
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

export const CouponModel: Model<ICoupon> =
  mongoose.models.Coupon || mongoose.model<ICoupon>('Coupon', CouponSchema);
