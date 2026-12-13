import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireRole } from '../../common/middleware/auth.js';
import { validateBody, validateParams } from '../../common/middleware/validate.js';
import { approvalController } from './approval.controller.js';

export const approvalRouter = Router();

const ApprovalIdParamSchema = z.object({
  id: z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid approval ID format'),
});

const RejectApprovalBodySchema = z.object({
  reason: z.string().trim().max(500).optional(),
});

approvalRouter.get('/pending', authenticate, requireRole('CUSTOMER', 'ADMIN'), (req, res, next) =>
  approvalController.getPendingApproval(req, res).catch(next)
);

approvalRouter.post(
  '/:id/approve',
  authenticate,
  requireRole('CUSTOMER', 'ADMIN'),
  validateParams(ApprovalIdParamSchema),
  (req, res, next) => approvalController.approve(req, res).catch(next)
);

approvalRouter.post(
  '/:id/reject',
  authenticate,
  requireRole('CUSTOMER', 'ADMIN'),
  validateParams(ApprovalIdParamSchema),
  validateBody(RejectApprovalBodySchema),
  (req, res, next) => approvalController.reject(req, res).catch(next)
);
