import mongoose, { Schema, Document, Model } from 'mongoose';

export type AiIntentType =
  'dish' | 'product_list' | 'cart_action' | 'order_help' | 'out_of_scope' | 'unclear';

export interface ParsedAiItem {
  canonicalName: string;
  quantity: number | null;
  unit: string | null;
  optional: boolean;
}

export interface ParsedAiIntent {
  intent: AiIntentType;
  dish: string | null;
  servings: number | null;
  items: ParsedAiItem[];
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
