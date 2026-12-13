import mongoose, { Schema, Document, Model } from 'mongoose';

export type SubstitutionStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface ISubstitutionRequest extends Document {
  _id: mongoose.Types.ObjectId;
  orderId: mongoose.Types.ObjectId;
  orderNumber: string;
  userId: mongoose.Types.ObjectId;
  originalProductId: mongoose.Types.ObjectId;
  originalName: string;
  substituteProductId: mongoose.Types.ObjectId;
  substituteName: string;
  originalQty: number;
  substituteQty: number;
  originalUnitPricePaise: number;
  substituteUnitPricePaise: number;
  priceDeltaPaise: number;
  reason?: string;
  status: SubstitutionStatus;
  requestedBy: string;
  respondedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const SubstitutionRequestSchema = new Schema<ISubstitutionRequest>(
  {
    orderId: { type: Schema.Types.ObjectId, ref: 'Order', required: true, index: true },
    orderNumber: { type: String, required: true, trim: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    originalProductId: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    originalName: { type: String, required: true, trim: true },
    substituteProductId: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    substituteName: { type: String, required: true, trim: true },
    originalQty: { type: Number, required: true, min: 1 },
    substituteQty: { type: Number, required: true, min: 1 },
    originalUnitPricePaise: { type: Number, required: true, min: 0 },
    substituteUnitPricePaise: { type: Number, required: true, min: 0 },
    priceDeltaPaise: { type: Number, required: true },
    reason: { type: String, trim: true, maxlength: 300 },
    status: {
      type: String,
      enum: ['PENDING', 'APPROVED', 'REJECTED'],
      default: 'PENDING',
      index: true,
    },
    requestedBy: { type: String, required: true },
    respondedAt: { type: Date },
  },
  { timestamps: true }
);

SubstitutionRequestSchema.index({ userId: 1, status: 1, createdAt: -1 });

export const SubstitutionRequestModel: Model<ISubstitutionRequest> =
  mongoose.models.SubstitutionRequest ||
  mongoose.model<ISubstitutionRequest>('SubstitutionRequest', SubstitutionRequestSchema);
