import { Router } from 'express';
import { requireAuth, requireRole } from '../../common/middleware/auth.js';
import { validateBody, validateParams } from '../../common/middleware/validate.js';
import { createRateLimiter } from '../../common/middleware/rate-limiter.js';
import {
  OmsOrderIdParamSchema,
  PickOrderItemsBodySchema,
  ProposeSubstitutionBodySchema,
  RespondSubstitutionBodySchema,
  ShortPickBodySchema,
  SubstitutionReqIdParamSchema,
} from './oms.schema.js';
import { OmsController } from './oms.controller.js';

export const omsRouter = Router();

const otpResendLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 6,
  message: 'Too many OTP resend requests. Please wait before trying again.',
  errorCode: 'OTP_RATE_LIMIT',
});

const verifyPassLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 15,
  message: 'Too many unlock attempts. Please wait 15 minutes.',
  errorCode: 'UNLOCK_RATE_LIMIT',
});

omsRouter.use(requireAuth);

// Shopper Substitution Approval Endpoints
omsRouter.get(
  '/substitutions/pending',
  requireRole('CUSTOMER', 'ADMIN', 'OMS_OPERATOR'),
  OmsController.listPendingSubstitutions
);
omsRouter.post(
  '/substitutions/:reqId/respond',
  requireRole('CUSTOMER', 'ADMIN'),
  validateParams(SubstitutionReqIdParamSchema),
  validateBody(RespondSubstitutionBodySchema),
  OmsController.respondToSubstitution
);

// Company Dark Store OMS Operator Endpoints (ADMIN + OMS_OPERATOR only; Suppliers & Shoppers blocked with 403)
omsRouter.get('/summary', requireRole('ADMIN', 'OMS_OPERATOR'), OmsController.getSummary);
omsRouter.get('/exceptions', requireRole('ADMIN', 'OMS_OPERATOR'), OmsController.listExceptions);
omsRouter.get('/reports', requireRole('ADMIN', 'OMS_OPERATOR'), OmsController.getReports);
omsRouter.get('/customers', requireRole('ADMIN', 'OMS_OPERATOR'), OmsController.searchCustomers);
omsRouter.post(
  '/verify-password',
  requireRole('ADMIN', 'OMS_OPERATOR'),
  verifyPassLimiter,
  OmsController.verifyPassword
);

omsRouter.get('/orders', requireRole('ADMIN', 'OMS_OPERATOR'), OmsController.listOrders);
omsRouter.post('/orders/bulk', requireRole('ADMIN', 'OMS_OPERATOR'), OmsController.bulkAction);
omsRouter.post(
  '/orders/manual/quote',
  requireRole('ADMIN', 'OMS_OPERATOR'),
  OmsController.getManualOrderQuote
);
omsRouter.post(
  '/orders/manual',
  requireRole('ADMIN', 'OMS_OPERATOR'),
  OmsController.createManualOrder
);
omsRouter.get(
  '/orders/:id',
  requireRole('ADMIN', 'OMS_OPERATOR'),
  validateParams(OmsOrderIdParamSchema),
  OmsController.getOrderById
);
omsRouter.get(
  '/orders/:id/timeline',
  requireRole('ADMIN', 'OMS_OPERATOR'),
  validateParams(OmsOrderIdParamSchema),
  OmsController.getOrderTimeline
);
omsRouter.patch(
  '/orders/:id',
  requireRole('ADMIN', 'OMS_OPERATOR'),
  validateParams(OmsOrderIdParamSchema),
  OmsController.updateOrderDetails
);
omsRouter.patch(
  '/orders/:id/reassign-store',
  requireRole('ADMIN', 'OMS_OPERATOR'),
  validateParams(OmsOrderIdParamSchema),
  OmsController.reassignStore
);
omsRouter.delete(
  '/orders/:id',
  requireRole('ADMIN', 'OMS_OPERATOR'),
  validateParams(OmsOrderIdParamSchema),
  OmsController.cancelOrder
);
omsRouter.get(
  '/orders/:id/picking-list',
  requireRole('ADMIN', 'OMS_OPERATOR'),
  validateParams(OmsOrderIdParamSchema),
  OmsController.getPickingList
);
omsRouter.post(
  '/orders/:id/pick-items',
  requireRole('ADMIN', 'OMS_OPERATOR'),
  validateParams(OmsOrderIdParamSchema),
  validateBody(PickOrderItemsBodySchema),
  OmsController.pickOrderItems
);
omsRouter.post(
  '/orders/:id/short-pick',
  requireRole('ADMIN', 'OMS_OPERATOR'),
  validateParams(OmsOrderIdParamSchema),
  validateBody(ShortPickBodySchema),
  OmsController.handleShortPick
);
omsRouter.post(
  '/orders/:id/otp/resend',
  requireRole('ADMIN', 'OMS_OPERATOR'),
  validateParams(OmsOrderIdParamSchema),
  otpResendLimiter,
  OmsController.resendOtp
);
omsRouter.post(
  '/orders/:id/transition',
  requireRole('ADMIN', 'OMS_OPERATOR'),
  validateParams(OmsOrderIdParamSchema),
  OmsController.transitionOrder
);
omsRouter.post(
  '/orders/:id/substitute',
  requireRole('ADMIN', 'OMS_OPERATOR'),
  validateParams(OmsOrderIdParamSchema),
  validateBody(ProposeSubstitutionBodySchema),
  OmsController.proposeSubstitution
);
