import mongoose, { Schema, Document, Model } from 'mongoose';

export type InventoryLedgerType =
  | 'RECEIVED'
  | 'RESERVED'
  | 'RELEASED'
  | 'SOLD'
  | 'RETURNED'
  | 'DAMAGED'
  | 'EXPIRED'
  | 'ADJUSTED'
  | 'SENT_BACK';

export interface IInventoryLedgerEntry extends Document {
  _id: mongoose.Types.ObjectId;
  storeId: string;
  productId: mongoose.Types.ObjectId;
  supplierId?: mongoose.Types.ObjectId;
  batchId?: mongoose.Types.ObjectId;
  batchNumber?: string;
  type: InventoryLedgerType;
  quantityDelta: number; // Positive for additions to onHand, negative for deductions; 0 if reservation-only
  reservedDelta: number; // Positive when reserving, negative when releasing/consuming
  onHandBefore: number;
  onHandAfter: number;
  reservedBefore: number;
  reservedAfter: number;
  unitSupplyPricePaise?: number;
  actorId: string;
  actorRole: 'ADMIN' | 'OMS_OPERATOR' | 'SYSTEM' | 'CUSTOMER' | 'MERCHANT';
  reason: string;
  referenceType?: string;
  referenceId?: string;
  createdAt: Date;
}

const InventoryLedgerSchema = new Schema<IInventoryLedgerEntry>(
  {
    storeId: { type: String, required: true, trim: true, index: true },
    productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true, index: true },
    supplierId: { type: Schema.Types.ObjectId, ref: 'Merchant', index: true },
    batchId: { type: Schema.Types.ObjectId, ref: 'InventoryBatch' },
    batchNumber: { type: String, trim: true },
    type: {
      type: String,
      enum: [
        'RECEIVED',
        'RESERVED',
        'RELEASED',
        'SOLD',
        'RETURNED',
        'DAMAGED',
        'EXPIRED',
        'ADJUSTED',
        'SENT_BACK',
      ],
      required: true,
      index: true,
    },
    quantityDelta: { type: Number, required: true },
    reservedDelta: { type: Number, default: 0 },
    onHandBefore: { type: Number, required: true, min: 0 },
    onHandAfter: { type: Number, required: true, min: 0 },
    reservedBefore: { type: Number, required: true, min: 0 },
    reservedAfter: { type: Number, required: true, min: 0 },
    unitSupplyPricePaise: { type: Number, min: 0 },
    actorId: { type: String, required: true },
    actorRole: {
      type: String,
      enum: ['ADMIN', 'OMS_OPERATOR', 'SYSTEM', 'CUSTOMER', 'MERCHANT'],
      required: true,
    },
    reason: { type: String, required: true, trim: true },
    referenceType: { type: String, trim: true },
    referenceId: { type: String, trim: true },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
  }
);

InventoryLedgerSchema.index({ storeId: 1, productId: 1, createdAt: -1 });
InventoryLedgerSchema.index({ supplierId: 1, type: 1, createdAt: -1 });
InventoryLedgerSchema.index({ referenceType: 1, referenceId: 1 });

// Enforce append-only immutability
const rejectMutation = function (next: (err?: Error) => void) {
  next(new Error('InventoryLedger entries are append-only and immutable'));
};

InventoryLedgerSchema.pre('updateOne', rejectMutation);
InventoryLedgerSchema.pre('updateMany', rejectMutation);
InventoryLedgerSchema.pre('findOneAndUpdate', rejectMutation);
InventoryLedgerSchema.pre('deleteOne', rejectMutation);
InventoryLedgerSchema.pre('deleteMany', rejectMutation);
InventoryLedgerSchema.pre('findOneAndDelete', rejectMutation);

export const InventoryLedgerModel: Model<IInventoryLedgerEntry> =
  mongoose.models.InventoryLedger ||
  mongoose.model<IInventoryLedgerEntry>(
    'InventoryLedger',
    InventoryLedgerSchema,
    'inventory_ledger'
  );
