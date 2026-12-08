import { Router } from 'express';
import { requireAuth, requireRole } from '../../common/middleware/auth.js';
import { OmsController } from './oms.controller.js';

export const omsRouter = Router();

omsRouter.use(requireAuth);

// Shopper Substitution Approval Endpoints
omsRouter.get('/substitutions/pending', requireRole('CUSTOMER', 'ADMIN', 'OMS_OPERATOR'), OmsController.listPendingSubstitutions);
omsRouter.post('/substitutions/:reqId/respond', requireRole('CUSTOMER', 'ADMIN'), OmsController.respondToSubstitution);

// Company Dark Store OMS Operator Endpoints (ADMIN + OMS_OPERATOR only; Suppliers & Shoppers blocked with 403)
omsRouter.get('/summary', requireRole('ADMIN', 'OMS_OPERATOR'), OmsController.getSummary);
omsRouter.get('/orders', requireRole('ADMIN', 'OMS_OPERATOR'), OmsController.listOrders);
omsRouter.post('/orders/manual', requireRole('ADMIN', 'OMS_OPERATOR'), OmsController.createManualOrder);
omsRouter.get('/orders/:id', requireRole('ADMIN', 'OMS_OPERATOR'), OmsController.getOrderById);
omsRouter.patch('/orders/:id', requireRole('ADMIN', 'OMS_OPERATOR'), OmsController.updateOrderDetails);
omsRouter.delete('/orders/:id', requireRole('ADMIN', 'OMS_OPERATOR'), OmsController.cancelOrder);
omsRouter.get('/orders/:id/picking-list', requireRole('ADMIN', 'OMS_OPERATOR'), OmsController.getPickingList);
omsRouter.post('/orders/:id/transition', requireRole('ADMIN', 'OMS_OPERATOR'), OmsController.transitionOrder);
omsRouter.post('/orders/:id/substitute', requireRole('ADMIN', 'OMS_OPERATOR'), OmsController.proposeSubstitution);
