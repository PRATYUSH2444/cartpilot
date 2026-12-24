import { Response } from 'express';
import { z } from 'zod';
import { AuthenticatedRequest } from '../../common/middleware/auth.js';
import { AiUsageService } from './ai-usage.service.js';
import { AiModelHealthModel } from './ai-usage.model.js';
import { GeminiNluService, getConfiguredGeminiModels } from './gemini-nlu.service.js';
import { RecipePlanModel } from '../recipe/recipe-plan.model.js';
import { CanonicalIngredientModel } from '../recipe/canonical-ingredient.model.js';
import { AiCacheModel } from './ai-cache.model.js';
import { BadRequestError, NotFoundError } from '../../common/errors/app-error.js';

const UpdateRecipeSchema = z.object({
  dishName: z.string().trim().min(2).max(100).optional(),
  cuisine: z.string().trim().min(2).max(60).optional(),
  servingsBase: z.coerce.number().int().min(1).max(20).optional(),
  aliases: z.array(z.string().trim().min(1).max(80)).max(30).optional(),
  status: z.enum(['auto', 'approved', 'disabled']).optional(),
  needsReview: z.boolean().optional(),
  ingredients: z
    .array(
      z.object({
        key: z.string().trim().min(1).max(60),
        name: z.string().trim().min(1).max(80),
        qtyPerServing: z.coerce.number().positive(),
        qtyBase4: z.coerce.number().positive().optional(),
        unit: z.enum(['g', 'kg', 'ml', 'l', 'tsp', 'tbsp', 'piece']),
        role: z.enum(['core', 'optional', 'pantry']).default('core'),
        scaling: z.enum(['linear', 'gentle', 'fixed']).optional(),
        scale: z.enum(['linear', 'sub']).default('linear'),
      })
    )
    .min(1)
    .max(20)
    .optional(),
});

export class AiAdminController {
  public async getOverview(_req: AuthenticatedRequest, res: Response): Promise<void> {
    const [usageSummary, totalRecipes, needsReviewCount, canonicalCount, cacheCount] =
      await Promise.all([
        AiUsageService.getAdminUsageSummary(14),
        RecipePlanModel.countDocuments({ sourceModel: { $ne: 'deterministic_fallback' } }),
        RecipePlanModel.countDocuments({
          sourceModel: { $ne: 'deterministic_fallback' },
          needsReview: true,
        }),
        CanonicalIngredientModel.countDocuments(),
        AiCacheModel.countDocuments({ expiresAt: { $gt: new Date() } }),
      ]);

    const today = usageSummary.today as any;
    const totalCalls = today?.callsTotal || 0;
    const cacheHitRate =
      totalCalls > 0 ? Math.round(((today?.cacheHits || 0) / totalCalls) * 1000) / 10 : 0;
    const libraryHitRate =
      totalCalls > 0
        ? Math.round((((today?.libraryHits || 0) + (today?.routerHits || 0)) / totalCalls) * 1000) /
          10
        : 0;

    res.status(200).json({
      success: true,
      data: {
        ...usageSummary,
        configuredModels: getConfiguredGeminiModels(),
        geminiConfigured: Boolean(GeminiNluService.getActiveApiKey()),
        rates: {
          cacheHitRatePct: cacheHitRate,
          zeroTokenRatePct: libraryHitRate,
        },
        catalogStats: {
          totalRecipes,
          needsReviewCount,
          reviewedCount: Math.max(0, totalRecipes - needsReviewCount),
          canonicalCount,
          activeCacheEntries: cacheCount,
        },
      },
    });
  }

  public async listRecipes(req: AuthenticatedRequest, res: Response): Promise<void> {
    const needsReviewParam = req.query.needsReview;
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const limit = Math.min(100, Math.max(10, Number(req.query.limit) || 40));

    const filter: Record<string, any> = {
      sourceModel: { $ne: 'deterministic_fallback' },
    };
    if (needsReviewParam === 'true') filter.needsReview = true;
    if (needsReviewParam === 'false') filter.needsReview = false;
    if (search) {
      const re = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ dishName: re }, { dishKey: re }, { aliases: re }];
    }

    const recipes = await RecipePlanModel.find(filter)
      .sort({ needsReview: -1, hits: -1, updatedAt: -1 })
      .limit(limit)
      .lean();

    res.status(200).json({
      success: true,
      data: { recipes },
    });
  }

  public async updateRecipe(req: AuthenticatedRequest, res: Response): Promise<void> {
    const recipeId = req.params.id as string;
    const parsed = UpdateRecipeSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new BadRequestError(parsed.error.issues[0]?.message || 'Invalid recipe update payload');
    }

    const update: Record<string, any> = { ...parsed.data };
    if (parsed.data.status === 'approved') {
      update.needsReview = false;
      update.reviewedAt = new Date();
      update.reviewedBy = req.user!.email || req.user!.id;
    } else if (parsed.data.status === 'auto') {
      update.needsReview = true;
    } else if (parsed.data.needsReview === false) {
      update.status = 'approved';
      update.reviewedAt = new Date();
      update.reviewedBy = req.user!.email || req.user!.id;
    }

    const updated = await RecipePlanModel.findByIdAndUpdate(
      recipeId,
      { $set: update },
      { returnDocument: 'after' }
    ).lean();

    if (!updated) {
      throw new NotFoundError('Recipe not found');
    }

    res.status(200).json({
      success: true,
      data: { recipe: updated },
    });
  }

  public async resetModelHealth(_req: AuthenticatedRequest, res: Response): Promise<void> {
    GeminiNluService.resetHealthForTests();
    await AiModelHealthModel.deleteMany({});
    res.status(200).json({
      success: true,
      message: 'AI model circuit breakers and quota flags cleared',
    });
  }
}

export const aiAdminController = new AiAdminController();
