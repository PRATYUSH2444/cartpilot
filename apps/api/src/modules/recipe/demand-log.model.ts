import mongoose, { Schema, Document, Model } from 'mongoose';

export interface IDemandLog extends Document {
  _id: mongoose.Types.ObjectId;
  ingredientKey: string;
  name: string;
  dishKey?: string;
  requestCount: number;
  lastUserId?: mongoose.Types.ObjectId;
  lastRequestedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const DemandLogSchema = new Schema<IDemandLog>(
  {
    ingredientKey: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    name: { type: String, required: true, trim: true },
    dishKey: { type: String, trim: true, lowercase: true },
    requestCount: { type: Number, default: 1, min: 1 },
    lastUserId: { type: Schema.Types.ObjectId, ref: 'User' },
    lastRequestedAt: { type: Date, default: Date.now },
  },
  {
    timestamps: true,
    collection: 'demand_logs',
  }
);

DemandLogSchema.index({ requestCount: -1, lastRequestedAt: -1 });

export const DemandLogModel: Model<IDemandLog> =
  mongoose.models.DemandLog || mongoose.model<IDemandLog>('DemandLog', DemandLogSchema);
