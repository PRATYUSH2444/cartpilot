import mongoose, { Schema, Document, Model } from 'mongoose';
import crypto from 'crypto';
import type { ScalingMode } from './recipe-plan.model.js';

export type PlanStage =
  'PLANNING' | 'CART' | 'ADDRESS' | 'REVIEW' | 'PAYMENT' | 'TRACKING' | 'SUPPORT';

export type PlanSection = 'to_buy' | 'check_kitchen';

export interface IPlanConstraint {
  diet?: 'any' | 'veg' | 'vegan' | 'jain' | 'non_veg';
  exclude?: string[];
  budgetPaise?: number;
}

export interface IPlanItem {
  ingredientId?: string;
  key: string;
  name: string;
  dish?: string;
  scaledQty: number;
  unit: string;
  scaling: ScalingMode;
  role: 'core' | 'optional' | 'pantry';
  section: PlanSection;
  checked: boolean;
  outlierFlag?: 'too_low' | 'too_high';
  outlierNote?: string;
  productId?: string;
  packCount?: number;
  packLabel?: string;
  unitPricePaise?: number;
}

export interface IPlan extends Document {
  _id: mongoose.Types.ObjectId;
  planId: string;
  sessionId?: mongoose.Types.ObjectId;
  userId?: mongoose.Types.ObjectId;
  guestToken?: string;
  version: number;
  stage: PlanStage;
  intent: string;
  dishes: string[];
  servings: number;
  constraints: IPlanConstraint;
  items: IPlanItem[];
  assumptions: string[];
  outlierWarnings: string[];
  allergenNotice?: string;
  supersededByVersion?: number;
  promptVersion: string;
  createdAt: Date;
  updatedAt: Date;
}

const PlanItemSchema = new Schema<IPlanItem>(
  {
    ingredientId: { type: String, trim: true, lowercase: true },
    key: { type: String, required: true, trim: true, lowercase: true },
    name: { type: String, required: true, trim: true },
    dish: { type: String, trim: true },
    scaledQty: { type: Number, required: true, min: 0 },
    unit: { type: String, required: true, trim: true, lowercase: true },
    scaling: { type: String, enum: ['linear', 'gentle', 'fixed'], default: 'linear' },
    role: { type: String, enum: ['core', 'optional', 'pantry'], default: 'core' },
    section: { type: String, enum: ['to_buy', 'check_kitchen'], default: 'to_buy' },
    checked: { type: Boolean, default: true },
    outlierFlag: { type: String, enum: ['too_low', 'too_high'] },
    outlierNote: { type: String, trim: true },
    productId: { type: String, trim: true },
    packCount: { type: Number, min: 0 },
    packLabel: { type: String, trim: true },
    unitPricePaise: { type: Number, min: 0 },
  },
  { _id: false }
);

const PlanSchema = new Schema<IPlan>(
  {
    planId: {
      type: String,
      required: true,
      index: true,
      default: () => `plan_${crypto.randomBytes(6).toString('hex')}`,
    },
    sessionId: { type: Schema.Types.ObjectId, ref: 'ChatSession', index: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', index: true },
    guestToken: { type: String, trim: true, index: true },
    version: { type: Number, required: true, min: 1, default: 1 },
    stage: {
      type: String,
      enum: ['PLANNING', 'CART', 'ADDRESS', 'REVIEW', 'PAYMENT', 'TRACKING', 'SUPPORT'],
      default: 'PLANNING',
      index: true,
    },
    intent: { type: String, default: 'plan', trim: true },
    dishes: { type: [String], default: [] },
    servings: { type: Number, required: true, min: 1, max: 50, default: 2 },
    constraints: {
      type: {
        diet: { type: String, enum: ['any', 'veg', 'vegan', 'jain', 'non_veg'] },
        exclude: { type: [String], default: [] },
        budgetPaise: { type: Number, min: 0 },
      },
      default: {},
    },
    items: { type: [PlanItemSchema], default: [] },
    assumptions: { type: [String], default: [] },
    outlierWarnings: { type: [String], default: [] },
    allergenNotice: { type: String, trim: true },
    supersededByVersion: { type: Number, min: 2 },
    promptVersion: { type: String, default: 'v2.0-s5', trim: true },
  },
  {
    timestamps: true,
    collection: 'plans',
  }
);

PlanSchema.index({ planId: 1, version: 1 }, { unique: true });
PlanSchema.index({ sessionId: 1, version: -1 });
PlanSchema.index({ userId: 1, updatedAt: -1 });

export const PlanModel: Model<IPlan> =
  mongoose.models.Plan || mongoose.model<IPlan>('Plan', PlanSchema);
