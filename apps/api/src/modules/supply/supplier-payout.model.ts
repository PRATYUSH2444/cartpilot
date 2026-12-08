import mongoose, { Schema, Document, Model } from 'mongoose';

export interface ISupplierPayout extends Document {
  _id: mongoose.Types.ObjectId;
  payoutNumber: string;
  supplierId: mongoose.Types.ObjectId;
  amountPaise: number;
  referenceNumber: string;
  periodLabel: string;
  notes?: string;
  recordedBy: string;
  paidAt: Date;
  createdAt: Date;
}

const SupplierPayoutSchema = new Schema<ISupplierPayout>(
  {
    payoutNumber: { type: String, required: true, unique: true, trim: true },
    supplierId: { type: Schema.Types.ObjectId, ref: 'Merchant', required: true, index: true },
    amountPaise: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: Number.isInteger,
        message: 'amountPaise must be a positive integer',
      },
    },
    referenceNumber: { type: String, required: true, trim: true },
    periodLabel: { type: String, required: true, trim: true },
    notes: { type: String, trim: true },
    recordedBy: { type: String, required: true },
    paidAt: { type: Date, default: Date.now },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
  }
);

export const SupplierPayoutModel: Model<ISupplierPayout> =
  mongoose.models.SupplierPayout ||
  mongoose.model<ISupplierPayout>('SupplierPayout', SupplierPayoutSchema, 'supplier_payouts');
