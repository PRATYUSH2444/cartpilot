import { Router } from 'express';
import { requireAuth, requireRole } from '../../common/middleware/auth.js';
import { OmsController } from './oms.controller.js';

export const omsRouter = Router();

omsRouter.use(requireAuth);

// Shopper Substitution Approval Endpoints
omsRouter.get('/substitutions/pending', requireRole('CUSTOMER', 'ADMIN'), OmsController.listPendingSubstitutions);
omsRouter.post('/substitutions/:reqId/respond', requireRole('CUSTOMER', 'ADMIN'), OmsController.respondToSubstitution);

// Company OMS Operator Endpoints (Strictly ADMIN / OMS only; Suppliers blocked with 403)
omsRouter.get('/orders', requireRole('ADMIN'), OmsController.listOrders);
omsRouter.post('/orders/manual', requireRole('ADMIN'), OmsController.createManualOrder);
omsRouter.get('/orders/:id/picking-list', requireRole('ADMIN'), OmsController.getPickingList);
omsRouter.post('/orders/:id/transition', requireRole('ADMIN'), OmsController.transitionOrder);
omsRouter.post('/orders/:id/substitute', requireRole('ADMIN'), OmsController.proposeSubstitution);
