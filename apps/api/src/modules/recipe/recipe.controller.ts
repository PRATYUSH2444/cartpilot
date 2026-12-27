import { Request, Response } from 'express';
import { AuthenticatedRequest } from '../../common/middleware/auth.js';
import { RecipeService } from './recipe.service.js';
import { RecipePlannerService } from './recipe-planner.service.js';
import { CatalogMatcherService } from './catalog-matcher.service.js';
import { InventoryService } from '../inventory/inventory.service.js';
import { StoreModel } from '../location/models.js';
import { PublicRecipePreviewQuery, ResolveRecipeInput } from './recipe.schema.js';

interface CachedPreviewEntry {
  expiresAt: number;
  payload: unknown;
}

const PUBLIC_PREVIEW_TTL_MS = 30_000;
const PUBLIC_PREVIEW_CACHE_MAX = 100;
const publicPreviewCache = new Map<string, CachedPreviewEntry>();

function setPreviewCache(key: string, payload: unknown): void {
  if (publicPreviewCache.size >= PUBLIC_PREVIEW_CACHE_MAX) {
    const oldestKey = publicPreviewCache.keys().next().value;
    if (oldestKey) {
      publicPreviewCache.delete(oldestKey);
    }
  }
  publicPreviewCache.set(key, {
    expiresAt: Date.now() + PUBLIC_PREVIEW_TTL_MS,
    payload,
  });
}

export class RecipeController {
  public async resolve(req: AuthenticatedRequest, res: Response): Promise<void> {
    const { dishName, servings, ingredients } = req.body as ResolveRecipeInput;

    const result = await RecipeService.resolveRecipe(dishName, servings, ingredients);

    res.status(200).json({
      success: true,
      data: result,
    });
  }

  /**
   * Read-only, cached, deterministic recipe-to-SKU preview for public landing hero.
   * Never calls LLMs (Gemini) — strictly resolves from curated library + live hub stock.
   */
  public async publicPreview(req: Request, res: Response): Promise<void> {
    const { dish, servings, pincode, storeId } = req.query as unknown as PublicRecipePreviewQuery;

    const effectiveStoreId =
      storeId?.trim() || (await InventoryService.getOrResolveDefaultStoreId(pincode));

    const normDishKey = RecipePlannerService.normalizeDishQuery(dish) || dish.toLowerCase().trim();
    const cacheKey = `${normDishKey}:${servings}:${effectiveStoreId}`;

    const cached = publicPreviewCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      res.setHeader('Cache-Control', 'public, max-age=30, stale-while-revalidate=60');
      res.status(200).json({
        success: true,
        data: cached.payload,
      });
      return;
    }

    const storeDoc = await StoreModel.findOne({ storeId: effectiveStoreId, status: 'active' })
      .select('storeId name city')
      .lean();

    const plan = await RecipePlannerService.findInLibrary(dish, { llmFirstOnly: false });

    if (!plan) {
      const notFoundPayload = {
        found: false,
        dishQuery: dish,
        servings,
        storeId: effectiveStoreId,
        storeName: storeDoc?.name ?? null,
        storeCity: storeDoc?.city ?? null,
        suggestions: ['Paneer bhurji', 'Dal makhani', 'Poha'],
      };
      setPreviewCache(cacheKey, notFoundPayload);
      res.setHeader('Cache-Control', 'public, max-age=30, stale-while-revalidate=60');
      res.status(200).json({
        success: true,
        data: notFoundPayload,
      });
      return;
    }

    const matched = await CatalogMatcherService.matchRecipeToCatalog(
      plan.dishKey,
      plan.dishName,
      plan.ingredients,
      servings,
      {
        servingsBase: plan.servingsBase,
        storeId: effectiveStoreId,
      }
    );

    const payload = {
      found: true,
      dishKey: matched.dishKey,
      dishName: matched.dishName,
      servings: matched.servings,
      storeId: effectiveStoreId,
      storeName: storeDoc?.name ?? null,
      storeCity: storeDoc?.city ?? null,
      availableCount: matched.availableCount,
      missingCount: matched.missingCount,
      defaultSelectedTotalPaise: matched.defaultSelectedTotalPaise,
      totalAvailablePaise: matched.totalAvailablePaise,
      lines: matched.lines.map((line) => ({
        ingredientKey: line.ingredientKey,
        ingredientName: line.ingredientName,
        section: line.section || (line.isPantry ? 'check_kitchen' : 'to_buy'),
        isPantry: line.isPantry,
        requiredAmount: line.requiredAmount,
        requiredUnit: line.requiredUnit,
        kitchenDisplay: line.kitchenDisplay,
        packDisplay: line.packDisplay,
        status: line.status,
        statusLabel: line.statusLabel,
        packCount: line.packCount,
        subtotalPaise: line.subtotalPaise,
        product: line.product
          ? {
              id: line.product.id,
              name: line.product.name,
              packageSize: line.product.packageSize,
              packageUnit: line.product.packageUnit,
              unitPricePaise: line.product.unitPricePaise,
              availableStock: line.product.availableStock,
            }
          : undefined,
      })),
    };

    setPreviewCache(cacheKey, payload);
    res.setHeader('Cache-Control', 'public, max-age=30, stale-while-revalidate=60');
    res.status(200).json({
      success: true,
      data: payload,
    });
  }
}

export const recipeController = new RecipeController();
