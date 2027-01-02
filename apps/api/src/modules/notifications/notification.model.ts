import mongoose, { Schema, Document, Model } from 'mongoose';

export interface INotification extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  notificationId: string;
  code?: string;
  params?: Record<string, string | number>;
  title: string;
  message: string;
  category: 'ORDER' | 'WALLET' | 'SECURITY' | 'STORE' | 'ADMIN' | 'MERCHANT';
  tag: string;
  read: boolean;
  dismissed: boolean;
  metadata?: Record<string, any>;
  createdAt: Date;
  updatedAt: Date;
}

const NotificationSchema = new Schema<INotification>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    notificationId: {
      type: String,
      required: true,
      trim: true,
    },
    code: {
      type: String,
      trim: true,
    },
    params: {
      type: Schema.Types.Mixed,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    message: {
      type: String,
      required: true,
      trim: true,
    },
    category: {
      type: String,
      enum: ['ORDER', 'WALLET', 'SECURITY', 'STORE', 'ADMIN', 'MERCHANT'],
      default: 'ORDER',
    },
    tag: {
      type: String,
      default: 'INFO',
    },
    read: {
      type: Boolean,
      default: false,
      index: true,
    },
    dismissed: {
      type: Boolean,
      default: false,
      index: true,
    },
    metadata: {
      type: Schema.Types.Mixed,
      default: undefined,
    },
  },
  { timestamps: true }
);

NotificationSchema.index({ userId: 1, notificationId: 1 }, { unique: true });
NotificationSchema.index({ userId: 1, dismissed: 1, createdAt: -1 });

export const NotificationModel: Model<INotification> =
  mongoose.models.Notification || mongoose.model<INotification>('Notification', NotificationSchema);
