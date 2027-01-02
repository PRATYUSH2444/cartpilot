import mongoose from 'mongoose';
import {
  CATEGORY_TRANSLATIONS,
  localizeCategory,
  resolveProductLocalizedCopy,
} from '@cartpilot/shared/catalog';
import {
  normalizeLanguageCode,
  DEFAULT_LANGUAGE,
  SupportedLanguageCode,
} from '@cartpilot/shared/languages';
import { ProductModel, IProduct } from './product.model.js';
import { CategoryModel } from './category.model.js';
import { ProductSearchQuery } from './catalog.schema.js';
import { NotFoundError, BadRequestError } from '../../common/errors/app-error.js';
import { InventoryService } from '../inventory/inventory.service.js';

export type LocalizedProductDTO = IProduct & {
  localizedName: string;
  localizedDescription: string;
  localizedUnit: string;
  localizedCategory: string;
};

export interface CatalogSearchResult {
  products: LocalizedProductDTO[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  language: SupportedLanguageCode;
}

export class CatalogService {
  static resolveLanguage(input?: string | null): SupportedLanguageCode {
    if (!input) return DEFAULT_LANGUAGE;
    const firstTag = input.split(',')[0]?.split(';')[0]?.trim();
    return normalizeLanguageCode(firstTag, DEFAULT_LANGUAGE);
  }

  static attachLocalizedFields<T extends Record<string, any>>(
    product: T,
    lang: SupportedLanguageCode
  ): T & {
    localizedName: string;
    localizedDescription: string;
    localizedUnit: string;
    localizedCategory: string;
  } {
    const localized = resolveProductLocalizedCopy(product, lang);
    return {
      ...product,
      localizedName: localized.name,
      localizedDescription: localized.description,
      localizedUnit: localized.unit,
      localizedCategory: localizeCategory(product.category, lang),
    };
  }

  static async searchCatalog(params: ProductSearchQuery): Promise<CatalogSearchResult> {
    const lang = this.resolveLanguage(params.lang);
    const filter: Record<string, any> = {
      isActive: true,
      approvalStatus: { $nin: ['PENDING', 'REJECTED'] },
    };

    // Apply diet preference ONLY when shopper selects veg, vegan, or jain
    if (params.diet && params.diet !== 'any') {
      if (params.diet === 'veg') {
        filter.$and = [
          ...(filter.$and || []),
          { $or: [{ isVegetarian: true }, { dietTags: 'veg' }] },
        ];
      } else {
        filter.dietTags = params.diet;
      }
    }

    if (params.ingredientId) {
      filter.ingredientId = params.ingredientId.trim().toLowerCase();
    }

    if (params.category) {
      filter.category = params.category;
    }

    if (params.merchantId) {
      if (!mongoose.Types.ObjectId.isValid(params.merchantId)) {
        throw new BadRequestError('Invalid merchantId filter format');
      }
      filter.merchantId = new mongoose.Types.ObjectId(params.merchantId);
    }

    if (params.minPricePaise !== undefined || params.maxPricePaise !== undefined) {
      filter.pricePaise = {};
      if (params.minPricePaise !== undefined) {
        filter.pricePaise.$gte = params.minPricePaise;
      }
      if (params.maxPricePaise !== undefined) {
        filter.pricePaise.$lte = params.maxPricePaise;
      }
    }

    if (params.inStockOnly && !params.storeId) {
      filter.availableStock = { $gt: 0 };
    }

    if (params.query && params.query.trim().length > 0) {
      const cleanTerm = params.query.trim().toLowerCase();
      // Regex pattern escaping special characters for safe search
      const escapedTerm = cleanTerm.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, '\\$&');
      const searchRegex = new RegExp(escapedTerm, 'i');

      filter.$or = [
        { aliases: searchRegex },
        { searchAliases: searchRegex },
        { name: searchRegex },
        { description: searchRegex },
        { 'translations.en.name': searchRegex },
        {
          $and: [
            { 'translations.hi.name': searchRegex },
            { 'translations.hi.needsApproval': { $ne: true } },
          ],
        },
        {
          $and: [
            { 'translations.gu.name': searchRegex },
            { 'translations.gu.needsApproval': { $ne: true } },
          ],
        },
      ];
    }

    const page = params.page || 1;
    const limit = params.limit || 20;
    const skip = (page - 1) * limit;

    if (params.storeId) {
      const allMatched = await ProductModel.find(filter)
        .populate('merchantId', 'businessName slug rating')
        .sort({ name: 1 })
        .lean();

      const stockMap = await InventoryService.getStoreSellableStockMap(
        params.storeId,
        allMatched.map((p) => p._id)
      );

      let enriched = allMatched.map((p) => {
        const storeAvail = stockMap.get(p._id.toString());
        return storeAvail !== undefined ? { ...p, availableStock: storeAvail } : p;
      });

      if (params.inStockOnly) {
        enriched = enriched.filter((p) => (p.availableStock ?? 0) > 0);
      }

      const paged = enriched
        .slice(skip, skip + limit)
        .map((p) => this.attachLocalizedFields(p, lang));
      return {
        products: paged as unknown as LocalizedProductDTO[],
        total: enriched.length,
        page,
        limit,
        totalPages: Math.ceil(enriched.length / limit),
        language: lang,
      };
    }

    const [products, total] = await Promise.all([
      ProductModel.find(filter)
        .populate('merchantId', 'businessName slug rating')
        .sort({ name: 1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      ProductModel.countDocuments(filter),
    ]);

    return {
      products: products.map((p) =>
        this.attachLocalizedFields(p, lang)
      ) as unknown as LocalizedProductDTO[],
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
      language: lang,
    };
  }

  static async getProductById(
    id: string,
    storeId?: string,
    langInput?: string | null
  ): Promise<LocalizedProductDTO> {
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new BadRequestError('Invalid product ID format');
    }

    const lang = this.resolveLanguage(langInput);
    const product = await ProductModel.findOne({
      _id: id,
      isActive: true,
      approvalStatus: { $nin: ['PENDING', 'REJECTED'] },
    })
      .populate('merchantId', 'businessName slug rating contactEmail')
      .lean();

    if (!product) {
      throw new NotFoundError('Product not found or inactive');
    }

    if (storeId) {
      const avail = await InventoryService.getStoreProductAvailability(
        storeId,
        product._id,
        product.availableStock
      );
      product.availableStock = avail;
    }

    return this.attachLocalizedFields(product, lang) as unknown as LocalizedProductDTO;
  }

  static async getCategories(langInput?: string | null): Promise<
    Array<{
      category: string;
      count: number;
      displayName: string;
      translations: { en: string; hi: string; gu: string };
    }>
  > {
    const lang = this.resolveLanguage(langInput);
    const [aggregate, categoryDocs] = await Promise.all([
      ProductModel.aggregate([
        {
          $match: {
            isActive: true,
            approvalStatus: { $nin: ['PENDING', 'REJECTED'] },
          },
        },
        { $group: { _id: '$category', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
      ]),
      CategoryModel.find({ isActive: true })
        .lean()
        .catch(() => []),
    ]);

    const categoryMap = new Map(categoryDocs.map((c) => [c.code, c.translations]));

    return aggregate.map((item) => {
      const code = item._id as string;
      const dbTrans = categoryMap.get(code as any);
      const fallback = CATEGORY_TRANSLATIONS[code] || { en: code, hi: code, gu: code };
      const translations = {
        en: dbTrans?.en || fallback.en,
        hi: dbTrans?.hi || fallback.hi,
        gu: dbTrans?.gu || fallback.gu,
      };
      return {
        category: code,
        count: item.count as number,
        displayName: translations[lang] || translations.en || code,
        translations,
      };
    });
  }
}
