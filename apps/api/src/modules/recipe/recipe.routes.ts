import { Router } from 'express';
import { authenticate, requireRole } from '../../common/middleware/auth.js';
import { createRateLimiter } from '../../common/middleware/rate-limiter.js';
import { validate, validateRequest } from '../../common/middleware/validate.js';
import { recipeController } from './recipe.controller.js';
import { PublicRecipePreviewQuerySchema, ResolveRecipeSchema } from './recipe.schema.js';

export const recipeRouter = Router();

const publicPreviewRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 45,
  keyGenerator: (req) => `recipe-preview:${req.ip || 'anon'}`,
  message: 'Too many recipe preview requests. Please wait a moment.',
  errorCode: 'RECIPE_PREVIEW_RATE_LIMITED',
});

recipeRouter.get(
  '/public-preview',
  publicPreviewRateLimiter,
  validate({ query: PublicRecipePreviewQuerySchema }),
  (req, res, next) => recipeController.publicPreview(req, res).catch(next)
);

recipeRouter.post(
  '/resolve',
  authenticate,
  requireRole('CUSTOMER', 'ADMIN'),
  validateRequest(ResolveRecipeSchema),
  (req, res, next) => recipeController.resolve(req, res).catch(next)
);
