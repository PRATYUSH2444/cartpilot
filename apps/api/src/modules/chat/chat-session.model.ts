import mongoose, { Schema, Document, Model } from 'mongoose';
import type { PlanStage } from '../recipe/plan.model.js';

export interface IChatPreferences {
  diet?: 'any' | 'veg' | 'vegan' | 'jain' | 'non_veg';
  exclude?: string[];
  budgetPaise?: number;
  servings?: number;
}

export interface IChatActiveState {
  lastDish?: string;
  lastDishKey?: string;
  servings?: number;
  activePlanId?: string;
  activePlanVersion?: number;
  stage?: PlanStage;
  selectedAddressId?: string;
  selectedDeliverySlot?: string;
  activeOrderId?: string;
  activePaymentOrderId?: string;
  lastItemIds?: string[];
  excludedIngredientKeys?: string[];
  clarificationPending?: 'servings' | 'dish' | null;
  clarificationPrompt?: string;
}

export interface IChatSession extends Document {
  _id: mongoose.Types.ObjectId;
  userId?: mongoose.Types.ObjectId;
  guestToken?: string;
  title: string;
  isArchived: boolean;
  activePlanId?: string;
  activePlanVersion?: number;
  preferences?: IChatPreferences;
  activeState?: IChatActiveState;
  lastMessageHash?: string;
  lastMessageAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const ChatPreferencesSchema = new Schema<IChatPreferences>(
  {
    diet: { type: String, enum: ['any', 'veg', 'vegan', 'jain', 'non_veg'] },
    exclude: { type: [String], default: undefined },
    budgetPaise: { type: Number, min: 0 },
    servings: { type: Number, min: 1, max: 50 },
  },
  { _id: false }
);

const ChatActiveStateSchema = new Schema<IChatActiveState>(
  {
    lastDish: { type: String, trim: true },
    lastDishKey: { type: String, trim: true, lowercase: true },
    servings: { type: Number, min: 1, max: 50 },
    activePlanId: { type: String, trim: true },
    activePlanVersion: { type: Number, min: 1 },
    stage: {
      type: String,
      enum: ['PLANNING', 'CART', 'ADDRESS', 'REVIEW', 'PAYMENT', 'TRACKING', 'SUPPORT'],
    },
    selectedAddressId: { type: String, trim: true },
    selectedDeliverySlot: { type: String, trim: true },
    activeOrderId: { type: String, trim: true },
    activePaymentOrderId: { type: String, trim: true },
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
      required: false,
      index: true,
    },
    guestToken: {
      type: String,
      required: false,
      trim: true,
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
    activePlanId: {
      type: String,
      trim: true,
      default: undefined,
    },
    activePlanVersion: {
      type: Number,
      min: 1,
      default: undefined,
    },
    preferences: {
      type: ChatPreferencesSchema,
      default: undefined,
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

ChatSessionSchema.pre('validate', function () {
  if (!this.userId && !this.guestToken) {
    throw new Error('ChatSession must belong to either userId or guestToken');
  }
});

ChatSessionSchema.index({ userId: 1, createdAt: -1 });
ChatSessionSchema.index({ userId: 1, updatedAt: -1 });
ChatSessionSchema.index({ userId: 1, isArchived: 1 });
ChatSessionSchema.index({ guestToken: 1, updatedAt: -1 });

export const ChatSessionModel: Model<IChatSession> =
  mongoose.models.ChatSession || mongoose.model<IChatSession>('ChatSession', ChatSessionSchema);
