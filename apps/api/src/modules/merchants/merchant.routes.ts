import { Router } from 'express';
import { z } from 'zod';
import {
  listMerchants,
  getMerchant,
  getMerchantProducts,
  applyMerchant,
  getMyStore,
  updateMyStore,
  getMyStoreAnalytics,
  getMyStoreFinance,
  inviteStaff,
  acceptStaffInvite,
  listStaff,
  revokeStaff,
  adminListMerchants,
  adminUpdateMerchantStatus,
  addMyProduct,
  updateMyProduct,
  adjustMyProductStock,
  archiveMyProduct,
  createMyStoreOrder,
} from './merchant.controller.js';
import { validate } from '../../common/middleware/validate.js';
import {
  authenticate,
  requireRole,
  requireMerchantPermission,
} from '../../common/middleware/auth.js';
import { authRateLimiter } from '../../common/middleware/rate-limiter.js';
import {
  applyMerchantSchema,
  inviteStaffSchema,
  acceptStaffInviteSchema,
  merchantStatusActionSchema,
} from '../auth/auth.schema.js';

export const merchantRouter = Router();

const updateMyStoreSchema = z
  .object({
    businessName: z.string().trim().min(2).max(120).optional(),
    description: z.string().trim().max(1000).optional(),
    contactEmail: z.string().email().optional(),
    contactPhone: z.string().trim().min(7).max(20).optional(),
    operatingHours: z.string().trim().max(200).optional(),
    logoUrl: z.string().trim().max(500).optional(),
    fssaiNumber: z.string().trim().max(32).optional(),
    gstin: z.string().trim().max(32).optional(),
    payoutUpiOrAccount: z.string().trim().max(100).optional(),
    isActive: z.boolean().optional(),
    serviceAreaPincodes: z.array(z.string().trim().min(3).max(12)).optional(),
    address: z
      .object({
        street: z.string().trim().max(200).optional(),
        city: z.string().trim().max(100).optional(),
        state: z.string().trim().max(100).optional(),
        postalCode: z.string().trim().max(20).optional(),
      })
      .optional(),
    deliverySettings: z
      .object({
        standardPrepMinutes: z.number().min(1).max(240).optional(),
        currentPrepMinutes: z.number().min(1).max(240).optional(),
        estimatedTravelMinutes: z.number().min(1).max(240).optional(),
        totalDeliveryMinutes: z.number().min(1).max(480).optional(),
        orderAcceptanceMode: z.enum(['OPEN', 'PAUSED', 'CLOSED']).optional(),
        workloadPreset: z.enum(['NOT_BUSY', 'NORMAL', 'BUSY', 'VERY_BUSY', 'CUSTOM']).optional(),
        maxActiveOrders: z.number().int().min(1).max(500).optional(),
        autoWorkloadCalculation: z.boolean().optional(),
        deliveryRadiusKm: z.number().min(0.5).max(100).optional(),
        minOrderPaise: z.number().int().min(0).max(1000000).optional(),
        deliveryFeePaise: z.number().int().min(0).max(100000).optional(),
        operatingHours: z
          .object({
            openTime: z.string().trim().max(20).optional(),
            closeTime: z.string().trim().max(20).optional(),
            lunchBreakStart: z.string().trim().max(20).optional(),
            lunchBreakEnd: z.string().trim().max(20).optional(),
          })
          .optional(),
      })
      .optional(),
  })
  .strict();

// Public Discovery & Application
merchantRouter.get('/', listMerchants);
merchantRouter.post('/apply', authRateLimiter, validate(applyMerchantSchema), applyMerchant);
merchantRouter.post(
  '/staff/accept-invite',
  authRateLimiter,
  validate(acceptStaffInviteSchema),
  acceptStaffInvite
);

// Merchant Store & Staff Operations
merchantRouter.get('/my-store', authenticate, requireRole('MERCHANT'), getMyStore);
merchantRouter.patch(
  '/my-store',
  authenticate,
  requireRole('MERCHANT'),
  requireMerchantPermission('settings.edit'),
  validate(updateMyStoreSchema),
  updateMyStore
);
merchantRouter.get(
  '/my-store/analytics',
  authenticate,
  requireRole('MERCHANT'),
  getMyStoreAnalytics
);
merchantRouter.get('/my-store/finance', authenticate, requireRole('MERCHANT'), getMyStoreFinance);
merchantRouter.get('/staff', authenticate, requireRole('MERCHANT'), listStaff);
merchantRouter.post(
  '/staff/invite',
  authenticate,
  requireRole('MERCHANT'),
  validate(inviteStaffSchema),
  inviteStaff
);
merchantRouter.delete('/staff/:staffUserId', authenticate, requireRole('MERCHANT'), revokeStaff);

// Merchant Product & Inventory Management (Tenant Isolated)

// Merchant Direct Order Creation (POS / Phone / Manual Intake)
merchantRouter.post('/my-store/orders', authenticate, requireRole('MERCHANT'), createMyStoreOrder);

merchantRouter.post(
  '/my-store/products',
  authenticate,
  requireRole('MERCHANT'),
  requireMerchantPermission('products.edit'),
  addMyProduct
);
merchantRouter.patch(
  '/my-store/products/:productId',
  authenticate,
  requireRole('MERCHANT'),
  requireMerchantPermission('products.edit'),
  updateMyProduct
);
merchantRouter.patch(
  '/my-store/products/:productId/stock',
  authenticate,
  requireRole('MERCHANT'),
  requireMerchantPermission('stock.adjust'),
  adjustMyProductStock
);
merchantRouter.delete(
  '/my-store/products/:productId',
  authenticate,
  requireRole('MERCHANT'),
  requireMerchantPermission('products.edit'),
  archiveMyProduct
);

// Public individual store & catalog inspection
merchantRouter.get('/:id', getMerchant);
merchantRouter.get('/:id/products', getMerchantProducts);

// Admin Governance over Merchants
merchantRouter.get('/admin/all', authenticate, requireRole('ADMIN'), adminListMerchants);
merchantRouter.post(
  '/admin/:id/status/:action',
  authenticate,
  requireRole('ADMIN'),
  validate(merchantStatusActionSchema),
  adminUpdateMerchantStatus
);
