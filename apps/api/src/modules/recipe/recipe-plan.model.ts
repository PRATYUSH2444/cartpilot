import mongoose, { Schema, Document, Model } from 'mongoose';

export type IngredientRole = 'core' | 'optional' | 'pantry';

export interface IRecipeIngredient {
  key: string; // Canonical ingredientKey (e.g. 'paneer', 'basmati_rice', 'tomato')
  name: string; // Human readable name
  qtyPerServing: number; // Base quantity per 1 serving
  unit: 'g' | 'kg' | 'ml' | 'l' | 'tsp' | 'tbsp' | 'piece';
  role: IngredientRole; // 'core', 'optional', or 'pantry' (preselected off in UI)
  scale?: 'linear' | 'sub'; // 'linear' for staples/veg/dairy, 'sub' for spices/oils
  alt?: string[]; // Alternative canonical keys
}

export interface IRecipePlan extends Document {
  _id: mongoose.Types.ObjectId;
  dishKey: string; // Normalized lowercase slug (e.g. 'paneer_butter_masala')
  dishName: string; // Display title
  aliases: string[]; // EN/HI/Hinglish normalized search aliases
  cuisine: string;
  diet: 'VEGETARIAN' | 'MIXED';
  servingsBase: number;
  ingredients: IRecipeIngredient[];
  sourceModel: string; // 'seed' | 'gemini-3.5-flash-lite' | 'admin' | ...
  needsReview: boolean; // Flagged true for human admin verification on seeds/AI saves
  reviewedAt?: Date;
  reviewedBy?: string;
  hits: number;
  createdAt: Date;
  updatedAt: Date;
}

const RecipeIngredientSchema = new Schema<IRecipeIngredient>(
  {
    key: { type: String, required: true, lowercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    qtyPerServing: { type: Number, required: true, min: 0.1 },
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
    scale: {
      type: String,
      enum: ['linear', 'sub'],
      default: 'linear',
    },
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
    diet: { type: String, default: 'VEGETARIAN', enum: ['VEGETARIAN', 'MIXED'] },
    servingsBase: { type: Number, required: true, default: 4, min: 1 },
    ingredients: { type: [RecipeIngredientSchema], required: true },
    sourceModel: { type: String, default: 'seed' },
    needsReview: { type: Boolean, default: true, index: true },
    reviewedAt: { type: Date, default: undefined },
    reviewedBy: { type: String, default: undefined },
    hits: { type: Number, default: 1, min: 0 },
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
