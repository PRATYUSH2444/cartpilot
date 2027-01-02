import mongoose, { Schema, Document, Model } from 'mongoose';
import { CATEGORY_TRANSLATIONS } from '@cartpilot/shared/catalog';

export interface ICategory extends Document {
  code: string;
  translations: {
    en: string;
    hi: string;
    gu: string;
    [key: string]: string;
  };
  sortOrder: number;
  isActive: boolean;
  needsApproval: boolean;
  approvedBy?: string;
  approvedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const CategorySchema = new Schema<ICategory>(
  {
    code: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
    },
    translations: {
      en: { type: String, required: true, trim: true },
      hi: { type: String, required: true, trim: true },
      gu: { type: String, required: true, trim: true },
    },
    sortOrder: { type: Number, default: 100 },
    isActive: { type: Boolean, default: true, index: true },
    needsApproval: { type: Boolean, default: false },
    approvedBy: { type: String, trim: true },
    approvedAt: { type: Date },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

export const CategoryModel: Model<ICategory> =
  mongoose.models.Category || mongoose.model<ICategory>('Category', CategorySchema);

export async function syncDefaultCategories(): Promise<number> {
  const entries = Object.entries(CATEGORY_TRANSLATIONS);
  let synced = 0;
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    if (!entry) continue;
    const [code, labels] = entry;
    await CategoryModel.findOneAndUpdate(
      { code },
      {
        $setOnInsert: {
          code,
          translations: {
            en: labels.en,
            hi: labels.hi,
            gu: labels.gu,
          },
          sortOrder: i + 1,
          isActive: true,
          needsApproval: false,
        },
      },
      { upsert: true }
    );
    synced++;
  }
  return synced;
}
