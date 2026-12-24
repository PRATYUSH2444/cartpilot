import { Router } from 'express';
import { authenticate, authorize } from '../../common/middleware/auth.js';
import { aiAdminController } from './ai-admin.controller.js';

export const aiAdminRouter = Router();

aiAdminRouter.use(authenticate);
aiAdminRouter.use(authorize('ADMIN'));

aiAdminRouter.get('/overview', (req, res, next) =>
  aiAdminController.getOverview(req, res).catch(next)
);
aiAdminRouter.get('/recipes', (req, res, next) =>
  aiAdminController.listRecipes(req, res).catch(next)
);
aiAdminRouter.patch('/recipes/:id', (req, res, next) =>
  aiAdminController.updateRecipe(req, res).catch(next)
);
aiAdminRouter.post('/health/reset', (req, res, next) =>
  aiAdminController.resetModelHealth(req, res).catch(next)
);
