import { ProductModel } from '../catalog/product.model.js';
import { CanonicalIngredientModel } from '../recipe/canonical-ingredient.model.js';
import { RecipePlanModel } from '../recipe/recipe-plan.model.js';
import { ChatRouterService } from '../chat/chat-router.service.js';
import { CatalogMatchResult } from '../recipe/catalog-matcher.service.js';
import { AiUsageService } from './ai-usage.service.js';

const STOP_WORDS = new Set([
  'i',
  'want',
  'to',
  'cook',
  'make',
  'lets',
  'let',
  'me',
  'need',
  'buy',
  'order',
  'some',
  'for',
  'people',
  'please',
  'can',
  'you',
  'give',
  'get',
  'the',
  'a',
  'an',
  'with',
  'and',
  'kya',
  'hai',
  'chahiye',
  'banao',
  'banana',
  'daal',
  'do',
]);

export class DegradedSearchService {
  /**
   * Layer 6 Fallback: Pure catalog keyword search + clear degraded notice.
   * NEVER invents products and NEVER falls back to an unrelated paneer recipe template.
   */
  public static async search(rawText: string): Promise<{
    content: string;
    cardType?: 'items' | 'degraded';
    cardData?: Record<string, any>;
  }> {
    await AiUsageService.recordEvent('degraded_fallback');

    const tokens = Array.from(
      new Set(
        rawText
          .toLowerCase()
          .replace(/[^\w\s]/g, ' ')
          .split(/\s+/)
          .filter((t) => t.length >= 3 && !STOP_WORDS.has(t))
      )
    ).slice(0, 5);

    if (tokens.length === 0) {
      return {
        content:
          'Smart suggestions are busy right now. Try searching in Browse or ask for a dish like Paneer Bhurji or Dal Makhani.',
        cardType: 'degraded',
        cardData: {
          notice: 'Smart suggestions are busy',
          suggestions: ['Paneer Bhurji', 'Dal Makhani', 'Aloo Matar', 'Show cart'],
        },
      };
    }

    const regexes = tokens.map((t) => new RegExp(t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'));

    const [canons, recipeHits, directProducts] = await Promise.all([
      CanonicalIngredientModel.find({
        $or: [{ aliases: { $in: tokens } }, { ingredientKey: { $in: tokens } }],
      })
        .select('productIds')
        .lean(),
      RecipePlanModel.find({
        $or: regexes.map((re) => ({ dishName: { $regex: re } })),
        sourceModel: { $ne: 'deterministic_fallback' },
      })
        .select('dishName dishKey')
        .limit(3)
        .lean(),
      ProductModel.find({
        isActive: true,
        approvalStatus: { $nin: ['PENDING', 'REJECTED'] },
        $or: [
          ...regexes.map((re) => ({ name: { $regex: re } })),
          { aliases: { $in: tokens } },
          { ingredientKeys: { $in: tokens } },
        ],
      })
        .sort({ availableStock: -1, pricePaise: 1 })
        .limit(8)
        .lean(),
    ]);

    const canonIds = canons.flatMap((c) => c.productIds || []);
    const seen = new Set(directProducts.map((p) => p._id.toString()));
    let mergedProducts = [...directProducts];

    if (canonIds.length > 0 && mergedProducts.length < 8) {
      const linked = await ProductModel.find({
        _id: { $in: canonIds },
        isActive: true,
        approvalStatus: { $nin: ['PENDING', 'REJECTED'] },
      })
        .sort({ availableStock: -1, pricePaise: 1 })
        .limit(6)
        .lean();
      for (const lp of linked) {
        if (!seen.has(lp._id.toString())) {
          seen.add(lp._id.toString());
          mergedProducts.push(lp);
        }
      }
    }

    mergedProducts = mergedProducts.slice(0, 6);

    if (mergedProducts.length === 0) {
      const suggestionText =
        recipeHits.length > 0
          ? ` Did you mean: ${recipeHits.map((r) => r.dishName).join(', ')}?`
          : ' Try searching directly in Browse or naming a specific item.';
      return {
        content: `Smart suggestions are busy right now, and no exact catalog items matched "${tokens.join(' ')}".${suggestionText}`,
        cardType: 'degraded',
        cardData: {
          notice: 'Smart suggestions are busy',
          suggestions: recipeHits.map((r) => r.dishName),
        },
      };
    }

    const matchResult: CatalogMatchResult = {
      dishKey: 'degraded_catalog_search',
      dishName: `Catalog matches (${tokens.join(', ')})`,
      servings: 1,
      servingsBase: 1,
      totalIngredientsCount: mergedProducts.length,
      availableCount: mergedProducts.filter((p) => p.availableStock > 0).length,
      missingCount: mergedProducts.filter((p) => p.availableStock <= 0).length,
      unmatchedKeys: [],
      totalAvailablePaise: mergedProducts
        .filter((p) => p.availableStock > 0)
        .reduce((s, p) => s + p.pricePaise, 0),
      coreTotalPaise: 0,
      defaultSelectedTotalPaise: mergedProducts
        .filter((p) => p.availableStock > 0)
        .reduce((s, p) => s + p.pricePaise, 0),
      lines: mergedProducts.map((p) => ({
        ingredientKey: p.slug,
        ingredientName: p.name,
        role: 'core',
        isPantry: false,
        defaultSelected: p.availableStock > 0,
        requiredAmount: p.packageSize,
        requiredUnit: p.packageUnit,
        status:
          p.availableStock <= 0 ? 'OUT_OF_STOCK' : p.availableStock <= 5 ? 'LOW_STOCK' : 'IN_STOCK',
        statusLabel:
          p.availableStock <= 0
            ? 'Out of stock'
            : p.availableStock <= 5
              ? `Only ${p.availableStock} left`
              : 'In stock',
        matchMethod: 'text_fuzzy',
        packCount: 1,
        subtotalPaise: p.pricePaise,
        product: {
          id: p._id.toString(),
          name: p.name,
          slug: p.slug,
          category: p.category,
          packageSize: p.packageSize,
          packageUnit: p.packageUnit,
          unitPricePaise: p.pricePaise,
          availableStock: p.availableStock,
          imageUrl: p.imageUrl,
        },
      })),
    };

    return {
      content: 'Smart suggestions are busy right now — here are matching items from our catalog:',
      cardType: 'items',
      cardData: ChatRouterService.formatMatchCardData(matchResult, {
        status: 'DEGRADED_CATALOG_MATCH',
      }),
    };
  }
}
