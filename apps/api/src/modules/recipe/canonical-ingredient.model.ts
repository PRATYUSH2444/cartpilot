import mongoose, { Schema, Document, Model } from 'mongoose';
import { ProductCategory } from '../catalog/product.model.js';

export type DietTag = 'veg' | 'vegan' | 'jain' | 'non_veg';
export type BaseMeasurementUnit = 'g' | 'ml' | 'piece';
export type KitchenDisplayUnit = 'tsp' | 'tbsp' | 'cup' | 'piece' | 'g' | 'ml';

export interface IUnitConversions {
  tspGrams?: number;
  tbspGrams?: number;
  cupGrams?: number;
  pieceGrams?: number;
  preferredKitchenUnit?: KitchenDisplayUnit;
}

export interface IPerPersonRange {
  minPerServing: number;
  maxPerServing: number;
  baseUnit: BaseMeasurementUnit;
}

export interface ICanonicalIngredient extends Document {
  _id: mongoose.Types.ObjectId;
  ingredientId: string; // e.g. 'ing_paneer', 'ing_toor_dal', 'ing_jeera'
  ingredientKey: string; // Backward-compatible slug e.g. 'paneer', 'toor_dal'
  displayName: string;
  aliases: string[]; // EN/HI/Hinglish normalized search terms
  category: ProductCategory;
  baseUnit: BaseMeasurementUnit;
  defaultUnit: 'g' | 'kg' | 'ml' | 'l' | 'tsp' | 'tbsp' | 'piece';
  isPantryBasic: boolean; // Salt, cooking oils, dry spices — unticked under "Check your kitchen"
  dietTags: DietTag[];
  unitConversions: IUnitConversions;
  perPersonRange: IPerPersonRange;
  productSlugs: string[]; // Ordered matching catalog slugs (primary -> alternates)
  productIds: mongoose.Types.ObjectId[]; // Linked catalog Product ObjectIds
  substituteKeys: string[]; // Same-category canonical substitutes
  createdAt: Date;
  updatedAt: Date;
}

const UnitConversionsSchema = new Schema<IUnitConversions>(
  {
    tspGrams: { type: Number, min: 0.1 },
    tbspGrams: { type: Number, min: 0.1 },
    cupGrams: { type: Number, min: 1 },
    pieceGrams: { type: Number, min: 1 },
    preferredKitchenUnit: {
      type: String,
      enum: ['tsp', 'tbsp', 'cup', 'piece', 'g', 'ml'],
      default: 'g',
    },
  },
  { _id: false }
);

const PerPersonRangeSchema = new Schema<IPerPersonRange>(
  {
    minPerServing: { type: Number, required: true, min: 0.1, default: 1 },
    maxPerServing: { type: Number, required: true, min: 1, default: 500 },
    baseUnit: { type: String, enum: ['g', 'ml', 'piece'], default: 'g' },
  },
  { _id: false }
);

const CanonicalIngredientSchema = new Schema<ICanonicalIngredient>(
  {
    ingredientId: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    ingredientKey: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    displayName: { type: String, required: true, trim: true },
    aliases: { type: [String], default: [], index: true },
    category: { type: String, required: true, index: true },
    baseUnit: { type: String, enum: ['g', 'ml', 'piece'], default: 'g' },
    defaultUnit: {
      type: String,
      enum: ['g', 'kg', 'ml', 'l', 'tsp', 'tbsp', 'piece'],
      default: 'g',
    },
    isPantryBasic: { type: Boolean, default: false, index: true },
    dietTags: {
      type: [String],
      enum: ['veg', 'vegan', 'jain', 'non_veg'],
      default: ['veg'],
      index: true,
    },
    unitConversions: {
      type: UnitConversionsSchema,
      default: () => ({ preferredKitchenUnit: 'g' }),
    },
    perPersonRange: {
      type: PerPersonRangeSchema,
      default: () => ({ minPerServing: 1, maxPerServing: 500, baseUnit: 'g' }),
    },
    productSlugs: { type: [String], default: [] },
    productIds: { type: [Schema.Types.ObjectId], ref: 'Product', default: [], index: true },
    substituteKeys: { type: [String], default: [] },
  },
  {
    timestamps: true,
    collection: 'canonical_ingredients',
  }
);

CanonicalIngredientSchema.index({ displayName: 'text', aliases: 'text' });

export const CanonicalIngredientModel: Model<ICanonicalIngredient> =
  mongoose.models.CanonicalIngredient ||
  mongoose.model<ICanonicalIngredient>('CanonicalIngredient', CanonicalIngredientSchema);
