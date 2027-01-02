import mongoose, { Schema, Document, Model } from 'mongoose';

export type MessageSender = 'USER' | 'AGENT' | 'SYSTEM';

export type MessageSource =
  'guard' | 'router' | 'library' | 'cache' | 'gemini' | 'degraded' | 'system';

export type ChatCardType =
  | 'rules'
  | 'items'
  | 'cart'
  | 'address'
  | 'review'
  | 'approval'
  | 'payment'
  | 'order'
  | 'proof'
  | 'clarification'
  | 'degraded';

export interface ICardRehydrateSpec {
  kind: 'dish' | 'products' | 'cart';
  dishKey?: string;
  dishName?: string;
  servings?: number;
  excludedKeys?: string[];
  includePantry?: boolean;
  overrides?: Record<string, string>;
  productIds?: string[];
  quantities?: Record<string, number>;
}

export interface IMessageFeedback {
  rating: 'up' | 'down';
  comment?: string;
  updatedAt: Date;
}

export interface IChatMessage extends Document {
  _id: mongoose.Types.ObjectId;
  sessionId: mongoose.Types.ObjectId;
  userId?: mongoose.Types.ObjectId;
  guestToken?: string;
  sender: MessageSender;
  content: string;
  source?: MessageSource;
  modelUsed?: string;
  resolvedLanguage?: 'en' | 'hi' | 'gu';
  toolCalls?: Array<{
    toolName: string;
    arguments: Record<string, any>;
    result?: Record<string, any>;
    error?: string;
    durationMs?: number;
  }>;
  cardType?: ChatCardType;
  resourceType?: 'order' | 'payment' | 'approval' | 'rules' | 'cart';
  resourceId?: mongoose.Types.ObjectId;
  resourceVersion?: number;
  rehydrateSpec?: ICardRehydrateSpec;
  cardData?: Record<string, any>;
  feedback?: IMessageFeedback;
  createdAt: Date;
  updatedAt: Date;
}

const ChatMessageSchema = new Schema<IChatMessage>(
  {
    sessionId: {
      type: Schema.Types.ObjectId,
      ref: 'ChatSession',
      required: true,
      index: true,
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: false,
      index: true,
    },
    guestToken: {
      type: String,
      required: false,
      trim: true,
      index: true,
    },
    sender: {
      type: String,
      enum: ['USER', 'AGENT', 'SYSTEM'],
      required: true,
    },
    content: {
      type: String,
      required: true,
      trim: true,
    },
    source: {
      type: String,
      enum: ['guard', 'router', 'library', 'cache', 'gemini', 'degraded', 'system'],
      default: undefined,
    },
    modelUsed: {
      type: String,
      default: undefined,
    },
    resolvedLanguage: {
      type: String,
      enum: ['en', 'hi', 'gu'],
      default: undefined,
    },
    toolCalls: {
      type: [Schema.Types.Mixed],
      default: undefined,
    },
    cardType: {
      type: String,
      enum: [
        'rules',
        'items',
        'cart',
        'address',
        'review',
        'approval',
        'payment',
        'order',
        'proof',
        'clarification',
        'degraded',
      ],
      default: undefined,
    },
    resourceType: {
      type: String,
      enum: ['order', 'payment', 'approval', 'rules', 'cart'],
      default: undefined,
    },
    resourceId: {
      type: mongoose.Types.ObjectId,
      default: undefined,
      index: true,
    },
    resourceVersion: {
      type: Number,
      default: undefined,
    },
    rehydrateSpec: {
      type: Schema.Types.Mixed,
      default: undefined,
    },
    cardData: {
      type: Schema.Types.Mixed,
      default: undefined,
    },
    feedback: {
      rating: { type: String, enum: ['up', 'down'] },
      comment: { type: String, trim: true, maxLength: 500 },
      updatedAt: { type: Date },
    },
  },
  {
    timestamps: true,
    versionKey: false,
    collection: 'chat_messages',
  }
);

ChatMessageSchema.index({ sessionId: 1, createdAt: 1 });
ChatMessageSchema.index({ userId: 1, createdAt: -1 });

export const ChatMessageModel: Model<IChatMessage> =
  mongoose.models.ChatMessage || mongoose.model<IChatMessage>('ChatMessage', ChatMessageSchema);
