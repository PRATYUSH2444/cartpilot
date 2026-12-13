import mongoose, { Schema, Document, Model } from 'mongoose';

export interface IGrnLine {
  productId: mongoose.Types.ObjectId;
  productName: string;
  submittedQty: number;
  receivedQty: number;
  acceptedQty: number;
  rejectedQty: number;
  rejectionReason?: string;
  batchNumber: string;
  expiryDate?: Date;
  binLocation: string;
  supplyPricePaise: number;
}

export interface IGoodsReceiptNote extends Document {
  _id: mongoose.Types.ObjectId;
  grnNumber: string;
  shipmentId: mongoose.Types.ObjectId;
  shipmentNumber: string;
  supplierId: mongoose.Types.ObjectId;
  storeId: string;
  lines: IGrnLine[];
  totalSubmitted: number;
  totalReceived: number;
  totalAccepted: number;
  totalRejected: number;
  discrepancyCount: number;
  notes?: string;
  receivedBy: string;
  receivedAt: Date;
  createdAt: Date;
}

const GrnLineSchema = new Schema<IGrnLine>(
  {
    productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    productName: { type: String, required: true, trim: true },
    submittedQty: { type: Number, required: true, min: 0 },
    receivedQty: { type: Number, required: true, min: 0 },
    acceptedQty: { type: Number, required: true, min: 0 },
    rejectedQty: { type: Number, required: true, min: 0 },
    rejectionReason: { type: String, trim: true },
    batchNumber: { type: String, required: true, trim: true },
    expiryDate: { type: Date },
    binLocation: { type: String, required: true, trim: true, default: 'A1-B1' },
    supplyPricePaise: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

const GoodsReceiptNoteSchema = new Schema<IGoodsReceiptNote>(
  {
    grnNumber: { type: String, required: true, unique: true, trim: true },
    shipmentId: {
      type: Schema.Types.ObjectId,
      ref: 'SupplyShipment',
      required: true,
      unique: true,
    },
    shipmentNumber: { type: String, required: true, trim: true },
    supplierId: { type: Schema.Types.ObjectId, ref: 'Merchant', required: true, index: true },
    storeId: { type: String, required: true, trim: true, index: true },
    lines: { type: [GrnLineSchema], required: true },
    totalSubmitted: { type: Number, required: true, min: 0 },
    totalReceived: { type: Number, required: true, min: 0 },
    totalAccepted: { type: Number, required: true, min: 0 },
    totalRejected: { type: Number, required: true, min: 0 },
    discrepancyCount: { type: Number, required: true, min: 0 },
    notes: { type: String, trim: true },
    receivedBy: { type: String, required: true },
    receivedAt: { type: Date, default: Date.now },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
  }
);

export const GoodsReceiptNoteModel: Model<IGoodsReceiptNote> =
  mongoose.models.GoodsReceiptNote ||
  mongoose.model<IGoodsReceiptNote>(
    'GoodsReceiptNote',
    GoodsReceiptNoteSchema,
    'goods_receipt_notes'
  );
