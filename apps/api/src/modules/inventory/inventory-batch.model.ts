import mongoose, { Schema, Document, Model } from 'mongoose';

export type BatchStatus = 'ACTIVE' | 'EXPIRED' | 'DEPLETED' | 'QUARANTINED';

export interface IInventoryBatch extends Document {
  _id: mongoose.Types.ObjectId;
  storeId: string;
  productId: mongoose.Types.ObjectId;
  supplierId?: mongoose.Types.ObjectId;
  grnId?: mongoose.Types.ObjectId;
  shipmentId?: mongoose.Types.ObjectId;
  batchNumber: string;
  binLocation: string;
  expiryDate?: Date;
  unitSupplyPricePaise?: number;
  initialQty: number;
  qtyRemaining: number;
  damagedQty: number;
  status: BatchStatus;
  createdAt: Date;
  updatedAt: Date;
}

const InventoryBatchSchema = new Schema<IInventoryBatch>(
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
    grnId: {
      type: Schema.Types.ObjectId,
      ref: 'GoodsReceiptNote',
    },
    shipmentId: {
      type: Schema.Types.ObjectId,
      ref: 'SupplyShipment',
    },
    batchNumber: {
      type: String,
      required: true,
      trim: true,
    },
    binLocation: {
      type: String,
      required: true,
      trim: true,
      default: 'A1-B1',
    },
    expiryDate: {
      type: Date,
      index: true,
    },
    unitSupplyPricePaise: {
      type: Number,
      min: 0,
    },
    initialQty: {
      type: Number,
      required: true,
      min: 0,
    },
    qtyRemaining: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: 'qtyRemaining must be a non-negative integer',
      },
    },
    damagedQty: {
      type: Number,
      default: 0,
      min: 0,
    },
    status: {
      type: String,
      enum: ['ACTIVE', 'EXPIRED', 'DEPLETED', 'QUARANTINED'],
      default: 'ACTIVE',
      index: true,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

// Compound FEFO index for fast earliest-expiry batch allocation & expiry sweeps
InventoryBatchSchema.index({ storeId: 1, productId: 1, status: 1, expiryDate: 1 });
InventoryBatchSchema.index({ status: 1, expiryDate: 1, qtyRemaining: 1 });

export const InventoryBatchModel: Model<IInventoryBatch> =
  mongoose.models.InventoryBatch ||
  mongoose.model<IInventoryBatch>('InventoryBatch', InventoryBatchSchema, 'inventory_batches');
