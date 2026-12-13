import mongoose, { Schema, Document, Model } from 'mongoose';

export type ShipmentStatus =
  'DRAFT' | 'SENT' | 'RECEIVING' | 'ACCEPTED' | 'PARTIALLY_ACCEPTED' | 'REJECTED' | 'CANCELLED';

export interface IShipmentLine {
  productId: mongoose.Types.ObjectId;
  productName: string;
  packLabel: string;
  submittedQty: number;
  supplyPricePaise: number;
  batchNumber: string;
  expiryDate?: Date;
  receivedQty?: number;
  acceptedQty?: number;
  rejectedQty?: number;
  rejectionReason?: string;
  binLocation?: string;
}

export interface ISupplyShipment extends Document {
  _id: mongoose.Types.ObjectId;
  shipmentNumber: string;
  supplierId: mongoose.Types.ObjectId;
  storeId: string;
  status: ShipmentStatus;
  items: IShipmentLine[];
  totalSubmittedUnits: number;
  totalSubmittedValuePaise: number;
  expectedArrivalAt?: Date;
  sentAt?: Date;
  receivingStartedAt?: Date;
  receivedAt?: Date;
  grnId?: mongoose.Types.ObjectId;
  notes?: string;
  cancellationReason?: string;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

const ShipmentLineSchema = new Schema<IShipmentLine>(
  {
    productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    productName: { type: String, required: true, trim: true },
    packLabel: { type: String, required: true, trim: true },
    submittedQty: { type: Number, required: true, min: 1 },
    supplyPricePaise: { type: Number, required: true, min: 0 },
    batchNumber: { type: String, required: true, trim: true },
    expiryDate: { type: Date },
    receivedQty: { type: Number, min: 0 },
    acceptedQty: { type: Number, min: 0 },
    rejectedQty: { type: Number, min: 0 },
    rejectionReason: { type: String, trim: true },
    binLocation: { type: String, trim: true },
  },
  { _id: false }
);

const SupplyShipmentSchema = new Schema<ISupplyShipment>(
  {
    shipmentNumber: { type: String, required: true, unique: true, trim: true },
    supplierId: { type: Schema.Types.ObjectId, ref: 'Merchant', required: true, index: true },
    storeId: { type: String, required: true, trim: true, index: true },
    status: {
      type: String,
      enum: [
        'DRAFT',
        'SENT',
        'RECEIVING',
        'ACCEPTED',
        'PARTIALLY_ACCEPTED',
        'REJECTED',
        'CANCELLED',
      ],
      default: 'DRAFT',
      index: true,
    },
    items: { type: [ShipmentLineSchema], required: true },
    totalSubmittedUnits: { type: Number, required: true, min: 0 },
    totalSubmittedValuePaise: { type: Number, required: true, min: 0 },
    expectedArrivalAt: { type: Date },
    sentAt: { type: Date },
    receivingStartedAt: { type: Date },
    receivedAt: { type: Date },
    grnId: { type: Schema.Types.ObjectId, ref: 'GoodsReceiptNote' },
    notes: { type: String, trim: true },
    cancellationReason: { type: String, trim: true },
    createdBy: { type: String, required: true },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

SupplyShipmentSchema.index({ supplierId: 1, createdAt: -1 });
SupplyShipmentSchema.index({ storeId: 1, status: 1 });

export const SupplyShipmentModel: Model<ISupplyShipment> =
  mongoose.models.SupplyShipment ||
  mongoose.model<ISupplyShipment>('SupplyShipment', SupplyShipmentSchema, 'supply_shipments');
