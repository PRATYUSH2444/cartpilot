import mongoose, { Schema, Document, Model } from 'mongoose';

export interface IChatActiveState {
  lastDish?: string;
  lastDishKey?: string;
  servings?: number;
  lastItemIds?: string[];
  excludedIngredientKeys?: string[];
  clarificationPending?: 'servings' | 'dish' | null;
  clarificationPrompt?: string;
}

export interface IChatSession extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  title: string;
  isArchived: boolean;
  activeState?: IChatActiveState;
  lastMessageHash?: string;
  lastMessageAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const ChatActiveStateSchema = new Schema<IChatActiveState>(
  {
    lastDish: { type: String, trim: true },
    lastDishKey: { type: String, trim: true, lowercase: true },
    servings: { type: Number, min: 1, max: 50 },
    lastItemIds: { type: [String], default: undefined },
    excludedIngredientKeys: { type: [String], default: undefined },
    clarificationPending: { type: String, enum: ['servings', 'dish', null], default: null },
    clarificationPrompt: { type: String, trim: true },
  },
  { _id: false }
);

const ChatSessionSchema = new Schema<IChatSession>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      default: 'New Grocery Shopping Session',
    },
    isArchived: {
      type: Boolean,
      default: false,
      index: true,
    },
    activeState: {
      type: ChatActiveStateSchema,
      default: undefined,
    },
    lastMessageHash: {
      type: String,
      default: undefined,
    },
    lastMessageAt: {
      type: Date,
      default: undefined,
    },
  },
  {
    timestamps: true,
    versionKey: false,
    collection: 'chat_sessions',
  }
);

ChatSessionSchema.index({ userId: 1, createdAt: -1 });
ChatSessionSchema.index({ userId: 1, updatedAt: -1 });
ChatSessionSchema.index({ userId: 1, isArchived: 1 });

export const ChatSessionModel: Model<IChatSession> =
  mongoose.models.ChatSession || mongoose.model<IChatSession>('ChatSession', ChatSessionSchema);
