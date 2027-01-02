import mongoose, { Schema, Document, Model } from 'mongoose';

export type ProductCategory =
  | 'GRAINS'
  | 'PULSES'
  | 'DAIRY'
  | 'VEGETABLES'
  | 'SPICES'
  | 'OILS'
  | 'CONDIMENTS'
  | 'FRUITS_VEGETABLES'
  | 'DAIRY_BREAKFAST'
  | 'ATTA_RICE_DAL'
  | 'SNACKS_MUNCHIES'
  | 'COLD_DRINKS_JUICES'
  | 'BAKERY'
  | 'INSTANT_FROZEN_FOOD'
  | 'MASALA_DRY_FRUITS'
  | 'PERSONAL_CARE'
  | 'HOUSEHOLD_ESSENTIALS'
  | 'BABY_CARE'
  | 'PET_CARE';

export type PackageUnit = 'G' | 'KG' | 'ML' | 'L' | 'PIECE';
export type ProductDietTag = 'veg' | 'vegan' | 'jain' | 'non_veg';

export interface IProductTranslation {
  name: string;
  description?: string;
  unit?: string;
  needsApproval?: boolean;
  source?: 'SEED' | 'HUMAN' | 'AI_DRAFT';
  approvedBy?: string;
  approvedAt?: Date;
}

export interface IProduct extends Document {
  _id: mongoose.Types.ObjectId;
  merchantId: mongoose.Types.ObjectId;
  name: string;
  slug: string;
  description: string;
  category: ProductCategory;
  pricePaise: number; // Integer paise (e.g. ₹45.00 -> 4500)
  packageSize: number; // e.g. 500
  packageUnit: PackageUnit; // e.g. 'G'
  availableStock: number;
  reservedStock: number;
  aliases: string[]; // Normalized aliases: ["pyaz", "kanda", "onion"]
  searchAliases: string[]; // Multilingual native-script + phonetic search aliases
  translations?: {
    en?: IProductTranslation;
    hi?: IProductTranslation;
    gu?: IProductTranslation;
    [key: string]: IProductTranslation | undefined;
  };
  ingredientId?: string; // Canonical ID e.g. "ing_paneer"
  ingredientKeys: string[]; // Canonical lowercase ingredient keys: ["onion", "paneer"]
  dietTags: ProductDietTag[];
  isVegetarian: boolean; // Informational diet indicator (diet filtering is shopper preference)
  isActive: boolean;
  imageUrl?: string;
  brand?: string;
  subCategory?: string;
  mrpPaise?: number;
  supplyPricePaise?: number;
  shelfLifeDays?: number;
  approvalStatus?: 'PENDING' | 'APPROVED' | 'REJECTED';
  rejectionReason?: string;
  approvedBy?: string;
  approvedAt?: Date;
  lowStockThreshold?: number;
  rating?: number;
  reviewCount?: number;
  createdAt: Date;
  updatedAt: Date;
}

const ProductSchema = new Schema<IProduct>(
  {
    merchantId: {
      type: Schema.Types.ObjectId,
      ref: 'Merchant',
      required: true,
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    slug: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    description: {
      type: String,
      required: true,
      trim: true,
    },
    category: {
      type: String,
      enum: [
        'GRAINS',
        'PULSES',
        'DAIRY',
        'VEGETABLES',
        'SPICES',
        'OILS',
        'CONDIMENTS',
        'FRUITS_VEGETABLES',
        'DAIRY_BREAKFAST',
        'ATTA_RICE_DAL',
        'SNACKS_MUNCHIES',
        'COLD_DRINKS_JUICES',
        'BAKERY',
        'INSTANT_FROZEN_FOOD',
        'MASALA_DRY_FRUITS',
        'PERSONAL_CARE',
        'HOUSEHOLD_ESSENTIALS',
        'BABY_CARE',
        'PET_CARE',
      ],
      required: true,
      index: true,
    },
    pricePaise: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: 'pricePaise must be an integer representing currency in paise',
      },
    },
    packageSize: {
      type: Number,
      required: true,
      min: 1,
    },
    packageUnit: {
      type: String,
      enum: ['G', 'KG', 'ML', 'L', 'PIECE'],
      required: true,
    },
    availableStock: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: 'availableStock must be a non-negative integer',
      },
    },
    reservedStock: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: 'reservedStock must be a non-negative integer',
      },
    },
    aliases: {
      type: [String],
      default: [],
      index: true,
    },
    searchAliases: {
      type: [String],
      default: [],
      index: true,
    },
    translations: {
      type: Schema.Types.Mixed,
      default: {},
    },
    ingredientId: {
      type: String,
      trim: true,
      lowercase: true,
      index: true,
    },
    ingredientKeys: {
      type: [String],
      default: [],
      index: true,
    },
    dietTags: {
      type: [String],
      enum: ['veg', 'vegan', 'jain', 'non_veg'],
      default: ['veg'],
      index: true,
    },
    isVegetarian: {
      type: Boolean,
      default: true,
      required: true,
    },
    isActive: {
      type: Boolean,
      default: true,
      required: true,
      index: true,
    },
    imageUrl: {
      type: String,
      trim: true,
    },
    brand: {
      type: String,
      trim: true,
    },
    subCategory: {
      type: String,
      trim: true,
      index: true,
    },
    mrpPaise: {
      type: Number,
      min: 0,
    },
    supplyPricePaise: {
      type: Number,
      min: 0,
    },
    shelfLifeDays: {
      type: Number,
      min: 1,
      default: 7,
    },
    approvalStatus: {
      type: String,
      enum: ['PENDING', 'APPROVED', 'REJECTED'],
      default: 'APPROVED',
      index: true,
    },
    rejectionReason: {
      type: String,
      trim: true,
    },
    approvedBy: {
      type: String,
      trim: true,
    },
    approvedAt: {
      type: Date,
    },
    lowStockThreshold: {
      type: Number,
      min: 0,
      default: 10,
    },
    rating: {
      type: Number,
      min: 0,
      max: 5,
      default: 4.8,
    },
    reviewCount: {
      type: Number,
      min: 0,
      default: 140,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

// Compound Indexes: Merchant SKU listing, slug lookup & storefront browse sorting
ProductSchema.index({ merchantId: 1, isActive: 1, category: 1 });
ProductSchema.index(
  { slug: 1 },
  { unique: true, partialFilterExpression: { slug: { $type: 'string' } } }
);
ProductSchema.index({
  isActive: 1,
  approvalStatus: 1,
  isVegetarian: 1,
  category: 1,
  availableStock: -1,
});

// Full text search index
ProductSchema.index(
  {
    name: 'text',
    description: 'text',
    aliases: 'text',
    searchAliases: 'text',
    'translations.en.name': 'text',
    'translations.hi.name': 'text',
    'translations.gu.name': 'text',
  },
  {
    weights: {
      name: 10,
      'translations.hi.name': 10,
      'translations.gu.name': 10,
      'translations.en.name': 9,
      searchAliases: 8,
      aliases: 8,
      description: 2,
    },
  }
);

export const ProductModel: Model<IProduct> =
  mongoose.models.Product || mongoose.model<IProduct>('Product', ProductSchema);
