import { RecipePlanModel, IRecipeIngredient } from './recipe-plan.model.js';
import { SEED_RECIPES, DISH_ALIAS_MAP } from './recipe-seed.data.js';
import { CanonicalIngredientModel } from './canonical-ingredient.model.js';
import { logger } from '../../common/logging/logger.js';

export interface ResolvedRecipePlan {
  dishKey: string;
  dishName: string;
  cuisine: string;
  servingsBase: number;
  ingredients: IRecipeIngredient[];
  source: 'library';
  sourceModel: string;
  needsReview: boolean;
}

export class RecipePlannerService {
  /**
   * Normalizes a dish query into a canonical slug/key and resolves known EN/HI/Hinglish aliases.
   */
  public static normalizeDishQuery(rawQuery: string): string {
    const clean = rawQuery
      .toLowerCase()
      .replace(/[^\w\s]/g, ' ')
      .replace(
        /\b(?:lets|let s|cook|make|prepare|recipe|for|ingredients|want to|how to|banana hai|banaye|kya banaye)\b/g,
        ' '
      )
      .replace(/\s+/g, ' ')
      .trim();

    if (!clean) return '';

    if (DISH_ALIAS_MAP[clean]) {
      return DISH_ALIAS_MAP[clean]!;
    }

    // Prefer longest matching multi-word alias to avoid partial collisions
    const sortedAliases = Object.keys(DISH_ALIAS_MAP).sort((a, b) => b.length - a.length);
    for (const alias of sortedAliases) {
      if (alias.length >= 4 && clean.includes(alias)) {
        return DISH_ALIAS_MAP[alias]!;
      }
    }

    return clean.replace(/\s+/g, '_');
  }

  /**
   * Layer 3 (0 tokens): Resolves a dish exclusively from MongoDB `recipes` (including Admin edits)
   * or the curated 100+ `SEED_RECIPES` library. Never returns a generic fixed paneer template.
   */
  public static async findInLibrary(dishQuery: string): Promise<ResolvedRecipePlan | null> {
    const dishKey = this.normalizeDishQuery(dishQuery);
    if (!dishKey) return null;

    // 1. Check MongoDB `recipes` first so admin edits take precedence over seeds
    try {
      const cleanAlias = dishQuery
        .toLowerCase()
        .replace(/[^\w\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      const dbRecipe = await RecipePlanModel.findOne({
        $or: [{ dishKey }, ...(cleanAlias ? [{ aliases: cleanAlias }] : [])],
        sourceModel: { $ne: 'deterministic_fallback' },
      });

      if (dbRecipe && dbRecipe.ingredients.length > 0) {
        dbRecipe.hits += 1;
        await dbRecipe.save().catch(() => {});
        return {
          dishKey: dbRecipe.dishKey,
          dishName: dbRecipe.dishName,
          cuisine: dbRecipe.cuisine,
          servingsBase: dbRecipe.servingsBase,
          ingredients: dbRecipe.ingredients,
          source: 'library',
          sourceModel: dbRecipe.sourceModel,
          needsReview: dbRecipe.needsReview,
        };
      }
    } catch (err) {
      logger.warn({ err, dishKey }, 'Recipe DB library lookup failed');
    }

    // 2. Fallback to curated in-memory 100+ seed library
    const seed = SEED_RECIPES.find((r) => r.dishKey === dishKey);
    if (seed) {
      return {
        dishKey: seed.dishKey,
        dishName: seed.dishName,
        cuisine: seed.cuisine,
        servingsBase: seed.servingsBase,
        ingredients: seed.ingredients,
        source: 'library',
        sourceModel: 'seed',
        needsReview: seed.needsReview,
      };
    }

    return null;
  }

  /**
   * Saves a Gemini-parsed & Zod-validated new dish into MongoDB `recipes` (flagged needsReview: true)
   * so future users asking for that dish resolve with 0 LLM tokens.
   */
  public static async saveValidatedDishPlan(input: {
    dishKey: string;
    dishName: string;
    servingsBase: number;
    items: Array<{
      canonicalName: string;
      quantity: number | null;
      unit: string | null;
      optional: boolean;
    }>;
    modelUsed: string;
  }): Promise<ResolvedRecipePlan> {
    const canonicals = await CanonicalIngredientModel.find().lean();
    const aliasToCanonical = new Map<string, string>();
    for (const c of canonicals) {
      aliasToCanonical.set(c.ingredientKey.toLowerCase(), c.ingredientKey);
      aliasToCanonical.set(c.displayName.toLowerCase(), c.ingredientKey);
      for (const a of c.aliases || []) {
        aliasToCanonical.set(a.toLowerCase().trim(), c.ingredientKey);
      }
    }

    const baseServings = Math.max(1, Math.min(20, Math.round(input.servingsBase || 4)));
    const ingredients: IRecipeIngredient[] = input.items.slice(0, 14).map((item) => {
      const cleanName = item.canonicalName.trim();
      const lower = cleanName.toLowerCase();
      const key =
        aliasToCanonical.get(lower) ||
        aliasToCanonical.get(lower.replace(/\s+/g, '_')) ||
        lower.replace(/[^\w\s]/g, '').replace(/\s+/g, '_');

      const rawQty = item.quantity && item.quantity > 0 ? item.quantity : 100;
      const qtyPerServing = Math.max(0.25, Number((rawQty / baseServings).toFixed(2)));
      const rawUnit = (item.unit || 'g').toLowerCase();
      const unit: IRecipeIngredient['unit'] = [
        'g',
        'kg',
        'ml',
        'l',
        'tsp',
        'tbsp',
        'piece',
      ].includes(rawUnit)
        ? (rawUnit as IRecipeIngredient['unit'])
        : 'g';

      const role: IRecipeIngredient['role'] = item.optional ? 'optional' : 'core';
      return {
        key,
        name: cleanName,
        qtyPerServing,
        unit,
        role,
        scale: unit === 'tsp' || unit === 'tbsp' ? 'sub' : 'linear',
      };
    });

    const dishKey = this.normalizeDishQuery(input.dishKey || input.dishName) || 'custom_dish';
    await RecipePlanModel.findOneAndUpdate(
      { dishKey },
      {
        $setOnInsert: {
          dishKey,
          dishName: input.dishName,
          aliases: [dishKey.replace(/_/g, ' '), input.dishName.toLowerCase()],
          cuisine: 'Custom',
          diet: 'VEGETARIAN',
          servingsBase: baseServings,
          ingredients,
          sourceModel: input.modelUsed,
          needsReview: true,
        },
        $inc: { hits: 1 },
      },
      { upsert: true, returnDocument: 'after' }
    ).catch((err) => logger.warn({ err, dishKey }, 'Failed persisting AI recipe to library'));

    return {
      dishKey,
      dishName: input.dishName,
      cuisine: 'Custom',
      servingsBase: baseServings,
      ingredients,
      source: 'library',
      sourceModel: input.modelUsed,
      needsReview: true,
    };
  }

  /**
   * Backward-compatible wrapper used by /api/v1/recipe/resolve and legacy call sites.
   */
  public static async getOrPlanRecipe(
    dishQuery: string,
    requestedServings = 4
  ): Promise<{
    dishKey: string;
    dishName: string;
    servingsBase: number;
    ingredients: IRecipeIngredient[];
    fromCache: boolean;
  } | null> {
    const found = await this.findInLibrary(dishQuery);
    if (!found) return null;
    return {
      dishKey: found.dishKey,
      dishName: found.dishName,
      servingsBase: requestedServings || found.servingsBase,
      ingredients: found.ingredients,
      fromCache: true,
    };
  }
}
