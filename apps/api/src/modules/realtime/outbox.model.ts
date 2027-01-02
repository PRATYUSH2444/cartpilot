import mongoose, { Schema, Document, Model } from 'mongoose';

export interface IOutboxEvent extends Document {
  _id: mongoose.Types.ObjectId;
  event: string;
  roomType: 'USER' | 'ADMIN' | 'SUPPLIER' | 'CUSTOMERS' | 'ORDER';
  roomKey?: string;
  originInstanceId?: string;
  payload: Record<string, any>;
  deliveredAt?: Date;
  createdAt: Date;
}

const OutboxEventSchema = new Schema<IOutboxEvent>(
  {
    event: { type: String, required: true, index: true },
    roomType: {
      type: String,
      enum: ['USER', 'ADMIN', 'SUPPLIER', 'CUSTOMERS', 'ORDER'],
      required: true,
      index: true,
    },
    roomKey: { type: String, index: true },
    originInstanceId: { type: String, index: true },
    payload: { type: Schema.Types.Mixed, required: true },
    deliveredAt: { type: Date },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

// 14-day TTL cleanup for durable outbox logs
OutboxEventSchema.index({ createdAt: 1 }, { expireAfterSeconds: 14 * 24 * 60 * 60 });
OutboxEventSchema.index({ roomType: 1, roomKey: 1, createdAt: 1 });

export const OutboxEventModel: Model<IOutboxEvent> =
  mongoose.models.OutboxEvent || mongoose.model<IOutboxEvent>('OutboxEvent', OutboxEventSchema);
