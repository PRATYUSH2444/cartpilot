import { resolveProductLocalizedCopy } from '@cartpilot/shared/catalog';
import { ProductModel } from '../catalog/product.model.js';
import { InventoryItemModel } from '../inventory/inventory-item.model.js';
import { CanonicalIngredientModel } from '../recipe/canonical-ingredient.model.js';
import { RecipePlanModel } from '../recipe/recipe-plan.model.js';
import { ChatRouterService } from '../chat/chat-router.service.js';
import { CatalogMatchResult } from '../recipe/catalog-matcher.service.js';
import { getAiChatCopy, resolveServerLang } from '../../common/i18n/server-messages.js';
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
  'मुझे',
  'बनाना',
  'चाहिए',
  'के',
  'लिए',
  'और',
  'डाल',
  'दो',
  'મારે',
  'બનાવવું',
  'જોઈએ',
  'માટે',
  'અને',
  'ઉમેરો',
]);

export class DegradedSearchService {
  /**
   * Layer 6 Fallback: Multilingual pure catalog keyword search + clear degraded notice.
   * NEVER invents products and NEVER falls back to an unrelated paneer recipe template.
   */
  public static async search(
    rawText: string,
    langInput?: string | null,
    storeId?: string
  ): Promise<{
    content: string;
    cardType?: 'items' | 'degraded';
    cardData?: Record<string, any>;
  }> {
    await AiUsageService.recordEvent('degraded_fallback');
    const lang = resolveServerLang(langInput);
    const copy = getAiChatCopy(lang);

    const tokens = Array.from(
      new Set(
        rawText
          .toLowerCase()
          .replace(/[^\p{L}\p{N}\p{M}\s]/gu, ' ')
          .split(/\s+/)
          .filter((t) => t.length >= 2 && !STOP_WORDS.has(t))
      )
    ).slice(0, 6);

    if (tokens.length === 0) {
      return {
        content: copy.degradedBusyPrompt,
        cardType: 'degraded',
        cardData: {
          notice: copy.degradedShort,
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
          ...regexes.map((re) => ({ 'translations.hi.name': { $regex: re } })),
          ...regexes.map((re) => ({ 'translations.gu.name': { $regex: re } })),
          ...regexes.map((re) => ({ searchAliases: { $regex: re } })),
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

    if (storeId && mergedProducts.length > 0) {
      const invRows = await InventoryItemModel.find({
        storeId,
        productId: { $in: mergedProducts.map((p) => p._id) },
      })
        .select('productId onHand reserved')
        .lean();
      const invMap = new Map(
        invRows.map((i) => [
          i.productId.toString(),
          Math.max(0, (i.onHand || 0) - (i.reserved || 0)),
        ])
      );
      mergedProducts = mergedProducts.map((p) => {
        const s = invMap.get(p._id.toString());
        return s !== undefined ? ({ ...p, availableStock: s } as typeof p) : p;
      });
    }

    if (mergedProducts.length === 0) {
      const suggestionText =
        recipeHits.length > 0 ? ` (${recipeHits.map((r) => r.dishName).join(', ')})` : '';
      return {
        content: copy.degradedNoMatch(tokens.join(' '), suggestionText),
        cardType: 'degraded',
        cardData: {
          notice: copy.degradedShort,
          suggestions: recipeHits.map((r) => r.dishName),
        },
      };
    }

    const matchResult: CatalogMatchResult = {
      dishKey: 'degraded_catalog_search',
      dishName: tokens.join(', '),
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
      lines: mergedProducts.map((p) => {
        const localized = resolveProductLocalizedCopy(p, lang);
        const displayName = localized.name || p.name;
        return {
          ingredientKey: p.slug,
          ingredientName: displayName,
          role: 'core',
          isPantry: false,
          defaultSelected: p.availableStock > 0,
          requiredAmount: p.packageSize,
          requiredUnit: p.packageUnit,
          status:
            p.availableStock <= 0
              ? 'OUT_OF_STOCK'
              : p.availableStock <= 5
                ? 'LOW_STOCK'
                : 'IN_STOCK',
          statusLabel:
            p.availableStock <= 0
              ? copy.outOfStock
              : p.availableStock <= 5
                ? copy.lowStock(p.availableStock)
                : copy.inStock,
          matchMethod: 'text_fuzzy',
          packCount: 1,
          subtotalPaise: p.pricePaise,
          product: {
            id: p._id.toString(),
            name: displayName,
            slug: p.slug,
            category: p.category,
            packageSize: p.packageSize,
            packageUnit: p.packageUnit,
            unitPricePaise: p.pricePaise,
            availableStock: p.availableStock,
            imageUrl: p.imageUrl,
          },
        };
      }),
    };

    return {
      content: copy.degradedMatched,
      cardType: 'items',
      cardData: ChatRouterService.formatMatchCardData(matchResult, {
        status: 'DEGRADED_CATALOG_MATCH',
      }),
    };
  }
}
