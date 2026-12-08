import mongoose, { Schema, Document, Model } from 'mongoose';

export interface IInventoryItem extends Document {
  _id: mongoose.Types.ObjectId;
  storeId: string;
  productId: mongoose.Types.ObjectId;
  supplierId?: mongoose.Types.ObjectId;
  onHand: number;
  reserved: number;
  damaged: number;
  expired: number;
  inTransit: number;
  returned: number;
  defaultBinLocation?: string;
  createdAt: Date;
  updatedAt: Date;
}

const InventoryItemSchema = new Schema<IInventoryItem>(
  {
    storeId: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    productId: {
      type: Schema.Types.ObjectId,
      ref: 'Product',
      required: true,
      index: true,
    },
    supplierId: {
      type: Schema.Types.ObjectId,
      ref: 'Merchant',
      index: true,
    },
    onHand: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: 'onHand must be a non-negative integer',
      },
    },
    reserved: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: 'reserved must be a non-negative integer',
      },
    },
    damaged: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    expired: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    inTransit: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    returned: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    defaultBinLocation: {
      type: String,
      trim: true,
      default: 'UNASSIGNED',
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

InventoryItemSchema.index({ storeId: 1, productId: 1 }, { unique: true });

export const InventoryItemModel: Model<IInventoryItem> =
  mongoose.models.InventoryItem ||
  mongoose.model<IInventoryItem>('InventoryItem', InventoryItemSchema, 'inventory_items');
