import mongoose, { Schema, Document, Model } from 'mongoose';

export type OrderStatus =
  | 'PENDING_PAYMENT'
  | 'PAID'
  | 'CONFIRMED'
  | 'ACCEPTED'
  | 'PREPARING'
  | 'PACKING'
  | 'PACKED'
  | 'READY_FOR_HANDOVER'
  | 'OUT_FOR_DELIVERY'
  | 'DISPATCHED'
  | 'DELIVERED'
  | 'ON_HOLD'
  | 'DELIVERY_FAILED'
  | 'RETURNED'
  | 'CANCELLED'
  | 'REJECTED'
  | 'FAILED'
  | 'REFUNDED';

export interface IOrderItemSnapshot {
  variantId?: string;
  productId: mongoose.Types.ObjectId;
  merchantId?: mongoose.Types.ObjectId;
  name: string;
  category: string;
  unitPricePaise: number;
  quantity: number;
  subtotalPaise: number;
  packageSize: number;
  packageUnit: string;
  commissionPaise?: number;
  itemStatus?: 'PENDING_PROCUREMENT' | 'PROCURED' | 'PACKED' | 'SHORTAGE' | 'SUBSTITUTED';
  isPicked?: boolean;
  pickedQuantity?: number;
  pickedBy?: string;
  pickedAt?: Date;
  shortageReason?: string;
  batchNumber?: string;
  binLocation?: string;
  imageUrl?: string;
  lotId?: mongoose.Types.ObjectId;
}

export interface IPricingSnapshot {
  subtotalPaise: number;
  deliveryFeePaise: number;
  platformFeePaise?: number;
  taxPaise: number;
  discountPaise: number;
  totalPaise: number;
}

export interface IShippingAddressSnapshot {
  name?: string;
  phone?: string;
  email?: string;
  street: string;
  city: string;
  state: string;
  postalCode: string;
}

export interface IApprovalSnapshot {
  approvalId: mongoose.Types.ObjectId;
  approvalHash: string;
}

export interface IOrder extends Document {
  _id: mongoose.Types.ObjectId;
  orderNumber: string;
  tokenNumber?: string;
  invoiceNumber?: string;
  userId: mongoose.Types.ObjectId;
  merchantId: mongoose.Types.ObjectId;
  storeId?: string;
  version: number;
  status: OrderStatus;
  items: IOrderItemSnapshot[];
  pricingSnapshot: IPricingSnapshot;
  shippingAddressSnapshot: IShippingAddressSnapshot;
  deliveryNote?: string;
  approvalSnapshot?: IApprovalSnapshot;
  reservationId?: mongoose.Types.ObjectId;
  paymentId?: mongoose.Types.ObjectId;
  paymentMethod?: string;
  walletAmountPaidPaise?: number;
  couponCode?: string;
  internalNotes?: string;
  cancellationReason?: string;
  cancelledAt?: Date;
  refundStatus?: 'NONE' | 'PENDING' | 'PROCESSED' | 'FAILED';
  refundId?: string;
  refundedAmountPaise?: number;
  review?: {
    rating: number;
    comment?: string;
    reviewedAt: Date;
  };
  targetDeliveryDate?: Date;
  deliverySlot?: 'MORNING' | 'EVENING';
  deliverySlotLabel?: string;
  orderSource?: 'APP' | 'PHONE_MANUAL';
  pickerId?: string;
  pickerName?: string;
  riderId?: string;
  riderName?: string;
  riderPhone?: string;
  bagCount?: number;
  codCollectedPaise?: number;
  handoverOtp?: string;
  handoverOtpHash?: string;
  handoverOtpExpiresAt?: Date;
  handoverOtpAttempts?: number;
  handoverOtpLastSentAt?: Date;
  deliveryFailedReason?: string;
  deliveryFailedAt?: Date;
  onHoldReason?: string;
  modifiedByName?: string;
  idempotencyKeys?: string[];
  returnInspectionStatus?: 'NONE' | 'PENDING' | 'RESTOCKED' | 'DAMAGED';
  returnInspectedAt?: Date;
  returnInspectionNotes?: string;
  fulfilmentStatus?: 'ROUTED' | 'PROCURED' | 'PACKED' | 'OUT_FOR_DELIVERY' | 'DELIVERED';
  packedAt?: Date;
  dispatchedAt?: Date;
  placedAt: Date;
  deliveredAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const OrderItemSnapshotSchema = new Schema<IOrderItemSnapshot>(
  {
    variantId: {
      type: String,
      required: false,
    },
    productId: {
      type: Schema.Types.ObjectId,
      ref: 'Product',
      required: true,
    },
    name: {
      type: String,
      required: true,
    },
    category: {
      type: String,
      required: true,
    },
    unitPricePaise: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: 'unitPricePaise must be an integer',
      },
    },
    quantity: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: Number.isInteger,
        message: 'quantity must be an integer >= 1',
      },
    },
    subtotalPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: 'subtotalPaise must be an integer',
      },
    },
    packageSize: {
      type: Number,
      required: true,
    },
    packageUnit: {
      type: String,
      required: true,
    },
    merchantId: {
      type: Schema.Types.ObjectId,
      ref: 'Merchant',
      required: false,
      index: true,
    },
    commissionPaise: {
      type: Number,
      default: 0,
      min: 0,
    },
    itemStatus: {
      type: String,
      enum: ['PENDING_PROCUREMENT', 'PROCURED', 'PACKED', 'SHORTAGE', 'SUBSTITUTED'],
      default: 'PENDING_PROCUREMENT',
    },
    isPicked: {
      type: Boolean,
      default: false,
    },
    pickedQuantity: {
      type: Number,
      default: 0,
      min: 0,
    },
    pickedBy: {
      type: String,
      trim: true,
    },
    pickedAt: {
      type: Date,
    },
    shortageReason: {
      type: String,
      trim: true,
    },
    batchNumber: {
      type: String,
      trim: true,
    },
    binLocation: {
      type: String,
      trim: true,
    },
    imageUrl: {
      type: String,
      trim: true,
    },
    lotId: {
      type: Schema.Types.ObjectId,
      ref: 'MerchantLot',
      required: false,
    },
  },
  { _id: false }
);

const PricingSnapshotSchema = new Schema<IPricingSnapshot>(
  {
    subtotalPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: { validator: Number.isInteger, message: 'subtotalPaise must be an integer' },
    },
    deliveryFeePaise: {
      type: Number,
      required: true,
      min: 0,
      validate: { validator: Number.isInteger, message: 'deliveryFeePaise must be an integer' },
    },
    platformFeePaise: {
      type: Number,
      default: 0,
      min: 0,
      validate: { validator: Number.isInteger, message: 'platformFeePaise must be an integer' },
    },
    taxPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: { validator: Number.isInteger, message: 'taxPaise must be an integer' },
    },
    discountPaise: {
      type: Number,
      default: 0,
      min: 0,
      validate: { validator: Number.isInteger, message: 'discountPaise must be an integer' },
    },
    totalPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: { validator: Number.isInteger, message: 'totalPaise must be an integer' },
    },
  },
  { _id: false }
);

const ShippingAddressSnapshotSchema = new Schema<IShippingAddressSnapshot>(
  {
    name: { type: String, required: false },
    phone: { type: String, required: false },
    email: { type: String, required: false },
    street: { type: String, required: true },
    city: { type: String, required: true },
    state: { type: String, required: true },
    postalCode: { type: String, required: true },
  },
  { _id: false }
);

const OrderSchema = new Schema<IOrder>(
  {
    orderNumber: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
    },
    tokenNumber: {
      type: String,
      required: false,
      trim: true,
      index: true,
    },
    invoiceNumber: {
      type: String,
      required: false,
      trim: true,
      index: true,
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    merchantId: {
      type: Schema.Types.ObjectId,
      ref: 'Merchant',
      required: true,
      index: true,
    },
    storeId: {
      type: String,
      required: false,
      trim: true,
      index: true,
    },
    version: {
      type: Number,
      required: true,
      default: 1,
      min: 1,
    },
    status: {
      type: String,
      enum: [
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
        'DELIVERED',
        'ON_HOLD',
        'DELIVERY_FAILED',
        'RETURNED',
        'CANCELLED',
        'REJECTED',
        'FAILED',
        'REFUNDED',
      ],
      default: 'PENDING_PAYMENT',
      required: true,
      index: true,
    },
    items: {
      type: [OrderItemSnapshotSchema],
      required: true,
      validate: {
        validator: (items: IOrderItemSnapshot[]) => items.length > 0,
        message: 'Order must contain at least one item',
      },
    },
    pricingSnapshot: {
      type: PricingSnapshotSchema,
      required: true,
    },
    shippingAddressSnapshot: {
      type: ShippingAddressSnapshotSchema,
      required: true,
    },
    deliveryNote: {
      type: String,
      required: false,
      trim: true,
      maxlength: 500,
    },
    approvalSnapshot: {
      type: new Schema(
        {
          approvalId: { type: Schema.Types.ObjectId, ref: 'Approval' },
          approvalHash: { type: String },
        },
        { _id: false }
      ),
      required: false,
    },
    reservationId: {
      type: Schema.Types.ObjectId,
      ref: 'StockReservation',
    },
    paymentId: {
      type: Schema.Types.ObjectId,
      ref: 'Payment',
    },
    paymentMethod: {
      type: String,
      trim: true,
    },
    walletAmountPaidPaise: {
      type: Number,
      min: 0,
      default: 0,
    },
    couponCode: {
      type: String,
      trim: true,
      uppercase: true,
    },
    internalNotes: {
      type: String,
      trim: true,
      maxlength: 1000,
    },
    cancellationReason: {
      type: String,
      trim: true,
      maxlength: 500,
    },
    cancelledAt: {
      type: Date,
    },
    refundStatus: {
      type: String,
      enum: ['NONE', 'PENDING', 'PROCESSED', 'FAILED'],
      default: 'NONE',
    },
    refundId: {
      type: String,
      trim: true,
    },
    refundedAmountPaise: {
      type: Number,
      min: 0,
      default: 0,
    },
    review: {
      type: new Schema(
        {
          rating: { type: Number, min: 1, max: 5, required: true },
          comment: { type: String, trim: true, maxlength: 500 },
          reviewedAt: { type: Date, default: Date.now },
        },
        { _id: false }
      ),
      required: false,
    },
    targetDeliveryDate: {
      type: Date,
      index: true,
    },
    deliverySlot: {
      type: String,
      enum: ['MORNING', 'EVENING'],
      default: 'MORNING',
    },
    deliverySlotLabel: {
      type: String,
      trim: true,
    },
    orderSource: {
      type: String,
      enum: ['APP', 'PHONE_MANUAL'],
      default: 'APP',
    },
    pickerId: { type: String, trim: true },
    pickerName: { type: String, trim: true },
    riderId: { type: String, trim: true },
    riderName: { type: String, trim: true },
    riderPhone: { type: String, trim: true },
    bagCount: { type: Number, min: 1 },
    codCollectedPaise: { type: Number, min: 0 },
    handoverOtp: { type: String, trim: true },
    handoverOtpHash: { type: String, trim: true, select: false },
    handoverOtpExpiresAt: { type: Date },
    handoverOtpAttempts: { type: Number, default: 0, min: 0 },
    handoverOtpLastSentAt: { type: Date },
    deliveryFailedReason: { type: String, trim: true, maxlength: 500 },
    deliveryFailedAt: { type: Date },
    onHoldReason: { type: String, trim: true, maxlength: 500 },
    modifiedByName: { type: String, trim: true },
    idempotencyKeys: { type: [String], default: [] },
    returnInspectionStatus: {
      type: String,
      enum: ['NONE', 'PENDING', 'RESTOCKED', 'DAMAGED'],
      default: 'NONE',
    },
    returnInspectedAt: { type: Date },
    returnInspectionNotes: { type: String, trim: true, maxlength: 500 },
    fulfilmentStatus: {
      type: String,
      enum: ['ROUTED', 'PROCURED', 'PACKED', 'OUT_FOR_DELIVERY', 'DELIVERED'],
      default: 'ROUTED',
      index: true,
    },
    packedAt: {
      type: Date,
    },
    dispatchedAt: {
      type: Date,
    },
    placedAt: {
      type: Date,
      default: Date.now,
      required: true,
    },
    deliveredAt: {
      type: Date,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

OrderSchema.index({ userId: 1, createdAt: -1 });
OrderSchema.index({ merchantId: 1, createdAt: -1 });
OrderSchema.index({ merchantId: 1, status: 1 });
OrderSchema.index({ status: 1, createdAt: -1 });
OrderSchema.index({ 'items.merchantId': 1, createdAt: -1 });
OrderSchema.index({ targetDeliveryDate: 1, deliverySlot: 1 });
OrderSchema.index({ storeId: 1, status: 1, createdAt: -1 });
OrderSchema.index({ storeId: 1, deliveredAt: -1 });
OrderSchema.index({ storeId: 1, tokenNumber: 1 }, { sparse: true });
OrderSchema.index({ 'shippingAddressSnapshot.postalCode': 1 });
OrderSchema.index({ placedAt: -1 });
OrderSchema.index(
  { userId: 1, idempotencyKeys: 1 },
  { unique: true, partialFilterExpression: { 'idempotencyKeys.0': { $exists: true } } }
);

export const OrderModel: Model<IOrder> =
  mongoose.models.Order || mongoose.model<IOrder>('Order', OrderSchema);
