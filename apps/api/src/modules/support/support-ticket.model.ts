import mongoose, { Schema, Document, Model } from 'mongoose';

export type SupportTopic =
  | 'Order & Delivery'
  | 'Payment & Wallet'
  | 'Item Quality'
  | 'General Question'
  | 'Rating & Feedback';

export type SupportStatus =
  'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED' | 'EMAIL_SENT' | 'EMAIL_FAILED';

export type SupportPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
export type SupportSenderRole = 'CUSTOMER' | 'MERCHANT' | 'ADMIN' | 'GUEST';

export interface ISupportTicket extends Document {
  _id: mongoose.Types.ObjectId;
  ticketId: string;
  userId?: mongoose.Types.ObjectId;
  senderRole: SupportSenderRole;
  name: string;
  email?: string;
  phone?: string;
  orderNumber?: string;
  topic: SupportTopic;
  priority: SupportPriority;
  message: string;
  status: SupportStatus;
  adminReply?: string;
  resolvedBy?: string;
  resolvedAt?: Date;
  emailDelivered: boolean;
  emailProvider?: string;
  emailMessageId?: string;
  emailError?: string;
  createdAt: Date;
  updatedAt: Date;
}

const SupportTicketSchema = new Schema<ISupportTicket>(
  {
    ticketId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: false,
      index: true,
    },
    senderRole: {
      type: String,
      enum: ['CUSTOMER', 'MERCHANT', 'ADMIN', 'GUEST'],
      default: 'CUSTOMER',
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    email: {
      type: String,
      required: false,
      trim: true,
      lowercase: true,
      index: true,
    },
    phone: {
      type: String,
      trim: true,
      default: '',
    },
    orderNumber: {
      type: String,
      trim: true,
      maxlength: 40,
      default: '',
    },
    topic: {
      type: String,
      required: true,
      enum: [
        'Order & Delivery',
        'Payment & Wallet',
        'Item Quality',
        'General Question',
        'Rating & Feedback',
      ],
      index: true,
    },
    priority: {
      type: String,
      enum: ['LOW', 'MEDIUM', 'HIGH', 'URGENT'],
      default: 'MEDIUM',
      index: true,
    },
    message: {
      type: String,
      required: true,
      trim: true,
      maxlength: 1000,
    },
    status: {
      type: String,
      enum: ['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED', 'EMAIL_SENT', 'EMAIL_FAILED'],
      default: 'OPEN',
      index: true,
    },
    adminReply: {
      type: String,
      trim: true,
      default: '',
    },
    resolvedBy: {
      type: String,
      default: null,
    },
    resolvedAt: {
      type: Date,
      default: null,
    },
    emailDelivered: {
      type: Boolean,
      default: false,
    },
    emailProvider: {
      type: String,
      default: null,
    },
    emailMessageId: {
      type: String,
      default: null,
    },
    emailError: {
      type: String,
      default: null,
    },
  },
  {
    timestamps: true,
    collection: 'support_tickets',
  }
);

export const SupportTicketModel: Model<ISupportTicket> =
  mongoose.models.SupportTicket ||
  mongoose.model<ISupportTicket>('SupportTicket', SupportTicketSchema);
