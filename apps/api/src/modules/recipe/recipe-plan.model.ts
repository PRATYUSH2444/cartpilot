import mongoose, { Schema, Document, Model } from 'mongoose';

export type IngredientRole = 'core' | 'optional' | 'pantry';
export type ScalingMode = 'linear' | 'gentle' | 'fixed';
export type RecipeStatus = 'auto' | 'approved' | 'disabled';
export type ServingBand = '9-20' | '21-50';

export interface IRecipeIngredient {
  key: string; // Canonical ingredientKey (e.g. 'paneer', 'basmati_rice', 'tomato')
  name: string; // Human readable name
  qtyPerServing: number; // Base quantity per 1 serving (kept in sync with qtyBase4 / 4)
  qtyBase4?: number; // Canonical base-4 serving quantity
  unit: 'g' | 'kg' | 'ml' | 'l' | 'tsp' | 'tbsp' | 'piece';
  role: IngredientRole; // 'core', 'optional', or 'pantry' (preselected off in UI)
  scaling?: ScalingMode; // Phase 2: 'linear' | 'gentle' | 'fixed'
  scale?: 'linear' | 'sub'; // Legacy compat alias ('sub' === 'gentle')
  dish?: string; // Optional source dish name in multi-dish plans
  alt?: string[]; // Alternative canonical keys
}

export interface IRecipeBandCheck {
  checkedAt: Date;
  source: 'rules' | 'llm' | 'admin';
  multipliers: Record<string, number>;
}

export interface IRecipeReport {
  userId?: string;
  reason: 'too_much' | 'too_little' | 'wrong_ingredient' | 'other';
  note?: string;
  reportedAt: Date;
}

export interface IRecipePlan extends Document {
  _id: mongoose.Types.ObjectId;
  dishKey: string; // Normalized lowercase slug (e.g. 'paneer_butter_masala')
  dishName: string; // Display title
  aliases: string[]; // EN/HI/Hinglish normalized search aliases
  cuisine: string;
  diet: 'ANY' | 'VEGETARIAN' | 'VEGAN' | 'JAIN' | 'NON_VEG' | 'MIXED';
  servingsBase: number; // Canonical base servings = 4
  ingredients: IRecipeIngredient[];
  sourceModel: string; // 'seed' | 'gemini-3.5-flash-lite' | 'admin' | ...
  status: RecipeStatus; // 'auto' | 'approved' | 'disabled'
  needsReview: boolean; // Flagged true for human admin verification on AI saves
  reviewedAt?: Date;
  reviewedBy?: string;
  hits: number;
  useCount: number;
  reportCount: number;
  reports?: IRecipeReport[];
  bandChecks?: Partial<Record<ServingBand, IRecipeBandCheck>>;
  createdAt: Date;
  updatedAt: Date;
}

export function resolveIngredientScalingMode(
  ing: Pick<IRecipeIngredient, 'scaling' | 'scale' | 'unit' | 'role'>
): ScalingMode {
  if (ing.scaling === 'linear' || ing.scaling === 'gentle' || ing.scaling === 'fixed') {
    return ing.scaling;
  }
  if (ing.scale === 'sub') return 'gentle';
  if (ing.unit === 'tsp' || ing.unit === 'tbsp' || ing.role === 'pantry') return 'gentle';
  return 'linear';
}

/**
 * Computes scaled ingredient quantity from base-4 servings using the canonical rules:
 * - linear: base4 * (n / 4)
 * - gentle: base4 * (n / 4) ^ 0.8
 * - fixed:  base4
 */
export function computeIngredientScaledQty(
  ing: Pick<
    IRecipeIngredient,
    'qtyBase4' | 'qtyPerServing' | 'scaling' | 'scale' | 'unit' | 'role'
  >,
  servings: number,
  bandMultiplier = 1
): number {
  const safeServings = Math.max(1, Math.min(50, Math.round(servings || 2)));
  const base4 =
    typeof ing.qtyBase4 === 'number' && ing.qtyBase4 > 0 ? ing.qtyBase4 : ing.qtyPerServing * 4;
  const mode = resolveIngredientScalingMode(ing);

  let raw = base4;
  if (mode === 'linear') {
    raw = base4 * (safeServings / 4);
  } else if (mode === 'gentle') {
    raw = base4 * Math.pow(safeServings / 4, 0.8);
  } else {
    raw = base4;
  }

  return Math.max(0.25, Number((raw * bandMultiplier).toFixed(2)));
}

const RecipeIngredientSchema = new Schema<IRecipeIngredient>(
  {
    key: { type: String, required: true, lowercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    qtyPerServing: { type: Number, required: true, min: 0.1 },
    qtyBase4: { type: Number, min: 0.25 },
    unit: {
      type: String,
      enum: ['g', 'kg', 'ml', 'l', 'tsp', 'tbsp', 'piece'],
      required: true,
      lowercase: true,
    },
    role: {
      type: String,
      enum: ['core', 'optional', 'pantry'],
      default: 'core',
    },
    scaling: {
      type: String,
      enum: ['linear', 'gentle', 'fixed'],
      default: 'linear',
    },
    scale: {
      type: String,
      enum: ['linear', 'sub'],
      default: 'linear',
    },
    dish: { type: String, trim: true },
    alt: { type: [String], default: [] },
  },
  { _id: false }
);

const RecipePlanSchema = new Schema<IRecipePlan>(
  {
    dishKey: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    dishName: { type: String, required: true, trim: true },
    aliases: { type: [String], default: [], index: true },
    cuisine: { type: String, default: 'Indian', trim: true },
    diet: {
      type: String,
      default: 'ANY',
      enum: ['ANY', 'VEGETARIAN', 'VEGAN', 'JAIN', 'NON_VEG', 'MIXED'],
    },
    servingsBase: { type: Number, required: true, default: 4, min: 1 },
    ingredients: { type: [RecipeIngredientSchema], required: true },
    sourceModel: { type: String, default: 'seed' },
    status: {
      type: String,
      enum: ['auto', 'approved', 'disabled'],
      default: 'auto',
      index: true,
    },
    needsReview: { type: Boolean, default: true, index: true },
    reviewedAt: { type: Date, default: undefined },
    reviewedBy: { type: String, default: undefined },
    hits: { type: Number, default: 1, min: 0 },
    useCount: { type: Number, default: 1, min: 0 },
    reportCount: { type: Number, default: 0, min: 0 },
    reports: {
      type: [
        {
          userId: { type: String },
          reason: {
            type: String,
            enum: ['too_much', 'too_little', 'wrong_ingredient', 'other'],
            default: 'other',
          },
          note: { type: String, trim: true },
          reportedAt: { type: Date, default: Date.now },
        },
      ],
      default: [],
    },
    bandChecks: { type: Schema.Types.Mixed, default: {} },
  },
  {
    timestamps: true,
    collection: 'recipes',
  }
);

RecipePlanSchema.index({ hits: -1 });
RecipePlanSchema.index({ dishName: 'text', aliases: 'text' });

export const RecipePlanModel: Model<IRecipePlan> =
  mongoose.models.RecipePlan || mongoose.model<IRecipePlan>('RecipePlan', RecipePlanSchema);

export const RecipeModel = RecipePlanModel;
