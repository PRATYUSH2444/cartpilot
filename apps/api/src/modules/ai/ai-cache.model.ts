import mongoose, { Schema, Document, Model } from 'mongoose';

export type AiIntentType =
  | 'plan'
  | 'modify'
  | 'list'
  | 'clarify'
  | 'support'
  | 'dish'
  | 'product_list'
  | 'cart_action'
  | 'order_help'
  | 'out_of_scope'
  | 'unclear';

export interface ParsedAiItem {
  id?: string | null;
  key?: string | null;
  canonicalName: string;
  quantity: number | null;
  unit: string | null;
  scaling?: 'linear' | 'gentle' | 'fixed' | null;
  role?: 'core' | 'optional' | 'pantry' | null;
  dish?: string | null;
  optional: boolean;
}

export interface ParsedAiEdit {
  action: 'add' | 'remove' | 'set_qty' | 'set_servings' | 'replace' | 'exclude';
  target?: string | null;
  replacement?: string | null;
  quantity?: number | null;
  unit?: string | null;
  servings?: number | null;
}

export interface ParsedAiConstraints {
  diet?: 'any' | 'veg' | 'vegan' | 'jain' | 'non_veg' | null;
  exclude?: string[];
  budgetRupees?: number | null;
}

export interface ParsedAiIntent {
  intent: AiIntentType;
  dish: string | null;
  dishes?: string[];
  servings: number | null;
  items: ParsedAiItem[];
  edits?: ParsedAiEdit[];
  constraints?: ParsedAiConstraints;
  assumptions?: string[];
  question?: string | null;
  clarification: 'servings' | 'dish' | null;
}

export interface IAiCache extends Document {
  _id: mongoose.Types.ObjectId;
  cacheKey: string;
  schemaVersion: number;
  normalizedMessage: string;
  parsedIntent: ParsedAiIntent;
  modelUsed: string;
  hits: number;
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const AiCacheSchema = new Schema<IAiCache>(
  {
    cacheKey: { type: String, required: true, unique: true, trim: true },
    schemaVersion: { type: Number, required: true, default: 1 },
    normalizedMessage: { type: String, required: true, trim: true },
    parsedIntent: { type: Schema.Types.Mixed, required: true },
    modelUsed: { type: String, required: true },
    hits: { type: Number, default: 1, min: 0 },
    expiresAt: { type: Date, required: true },
  },
  {
    timestamps: true,
    versionKey: false,
    collection: 'ai_cache',
  }
);

AiCacheSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const AiCacheModel: Model<IAiCache> =
  mongoose.models.AiCache || mongoose.model<IAiCache>('AiCache', AiCacheSchema);
