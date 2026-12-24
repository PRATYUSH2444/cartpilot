import mongoose, { Schema, Document, Model } from 'mongoose';
import { ProductCategory } from '../catalog/product.model.js';

export interface ICanonicalIngredient extends Document {
  _id: mongoose.Types.ObjectId;
  ingredientKey: string; // e.g. 'paneer', 'toor_dal', 'tomato', 'coriander_leaves'
  displayName: string;
  aliases: string[]; // EN/HI/Hinglish normalized search terms
  category: ProductCategory;
  defaultUnit: 'g' | 'kg' | 'ml' | 'l' | 'tsp' | 'tbsp' | 'piece';
  isPantryBasic: boolean; // Salt, cooking oils, dry spices — preselected off in AI card
  productSlugs: string[]; // Ordered matching catalog slugs (primary -> alternates)
  productIds: mongoose.Types.ObjectId[]; // Linked catalog Product ObjectIds
  substituteKeys: string[]; // Same-category canonical substitutes (e.g. tofu for paneer)
  createdAt: Date;
  updatedAt: Date;
}

const CanonicalIngredientSchema = new Schema<ICanonicalIngredient>(
  {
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
    defaultUnit: {
      type: String,
      enum: ['g', 'kg', 'ml', 'l', 'tsp', 'tbsp', 'piece'],
      default: 'g',
    },
    isPantryBasic: { type: Boolean, default: false, index: true },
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
