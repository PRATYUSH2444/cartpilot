import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireRole } from '../../common/middleware/auth.js';
import { validate } from '../../common/middleware/validate.js';
import { WalletController } from './wallet.controller.js';

export const walletRouter = Router();

const topupIntentSchema = z
  .object({
    amountRupees: z.coerce.number().positive().optional(),
    amount: z.coerce.number().positive().optional(),
    amountPaise: z.coerce.number().positive().optional(),
    idempotencyKey: z.string().trim().max(128).optional(),
  })
  .passthrough();

const topupVerifySchema = z.object({}).passthrough();

const adminAdjustSchema = z
  .object({
    userId: z.string().trim().min(1),
    amountRupees: z.coerce.number().optional(),
    amountPaise: z.coerce.number().int().optional(),
    reason: z.string().trim().max(500).optional(),
  })
  .passthrough();

const adminFreezeSchema = z
  .object({
    userId: z.string().trim().min(1),
    freeze: z.boolean().optional(),
    isFrozen: z.boolean().optional(),
  })
  .passthrough();

// Shopper routes
walletRouter.get('/', requireAuth, WalletController.getWallet);
walletRouter.get('/transactions', requireAuth, WalletController.getTransactions);
walletRouter.post(
  '/topup/intent',
  requireAuth,
  validate(topupIntentSchema),
  WalletController.createTopupIntent
);
walletRouter.post(
  '/topup/verify',
  requireAuth,
  validate(topupVerifySchema),
  WalletController.verifyTopup
);
walletRouter.get('/reconcile', requireAuth, WalletController.reconcile);

// Razorpay Webhook (unauthenticated, signature-verified inside controller)
walletRouter.post('/webhook/razorpay', WalletController.handleRazorpayWebhook);

// Admin routes
walletRouter.get(
  '/admin/metrics',
  requireAuth,
  requireRole('ADMIN'),
  WalletController.adminGetMetrics
);
walletRouter.get(
  '/admin/settings',
  requireAuth,
  requireRole('ADMIN'),
  WalletController.adminGetSettings
);
walletRouter.put(
  '/admin/settings',
  requireAuth,
  requireRole('ADMIN'),
  validate(z.object({}).passthrough()),
  WalletController.adminUpdateSettings
);
walletRouter.post(
  '/admin/adjust',
  requireAuth,
  requireRole('ADMIN'),
  validate(adminAdjustSchema),
  WalletController.adminAdjustWallet
);
walletRouter.post(
  '/admin/freeze',
  requireAuth,
  requireRole('ADMIN'),
  validate(adminFreezeSchema),
  WalletController.adminToggleFreeze
);
