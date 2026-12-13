import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireRole } from '../../common/middleware/auth.js';
import { validateBody } from '../../common/middleware/validate.js';
import { policyController } from './policy.controller.js';

export const policyRouter = Router();

const PolicySimulateSchema = z.object({
  amountPaise: z.number().int().min(0).max(10000000).optional(),
  merchantId: z
    .string()
    .regex(/^[0-9a-fA-F]{24}$/)
    .optional(),
  cartId: z
    .string()
    .regex(/^[0-9a-fA-F]{24}$/)
    .optional(),
  draftRules: z
    .object({
      autoApproveUpToPaise: z.number().int().min(0).optional(),
      perOrderCapPaise: z.number().int().min(0).optional(),
      dailyCapPaise: z.number().int().min(0).optional(),
    })
    .optional(),
});

const PolicyRemedySchema = z.object({
  action: z.enum([
    'RAISE_CAP',
    'ENABLE_AGENT',
    'REMOVE_OPTIONAL_ITEMS',
    'ORDER_LATER',
    'REDUCE_QTY',
  ]),
  remedyId: z.string().trim().max(64).optional(),
  requiredCapPaise: z
    .number()
    .int()
    .positive('requiredCapPaise must be greater than zero')
    .max(10000000)
    .optional(),
  cartId: z
    .string()
    .regex(/^[0-9a-fA-F]{24}$/)
    .optional(),
});

policyRouter.get('/evaluate', authenticate, requireRole('CUSTOMER', 'ADMIN'), (req, res, next) =>
  policyController.evaluate(req, res).catch(next)
);

policyRouter.post(
  '/simulate',
  authenticate,
  requireRole('CUSTOMER', 'ADMIN'),
  validateBody(PolicySimulateSchema),
  (req, res, next) => policyController.simulate(req, res).catch(next)
);

policyRouter.post(
  '/apply-remedy',
  authenticate,
  requireRole('CUSTOMER', 'ADMIN'),
  validateBody(PolicyRemedySchema),
  (req, res, next) => policyController.applyRemedy(req, res).catch(next)
);
