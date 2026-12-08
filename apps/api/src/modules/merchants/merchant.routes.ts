import { Router } from 'express';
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
import { authenticate, requireRole, requireMerchantPermission } from '../../common/middleware/auth.js';
import { authRateLimiter } from '../../common/middleware/rate-limiter.js';
import {
  applyMerchantSchema,
  inviteStaffSchema,
  acceptStaffInviteSchema,
  merchantStatusActionSchema,
} from '../auth/auth.schema.js';

export const merchantRouter = Router();

// Public Discovery & Application
merchantRouter.get('/', listMerchants);
merchantRouter.post('/apply', authRateLimiter, validate(applyMerchantSchema), applyMerchant);
merchantRouter.post('/staff/accept-invite', authRateLimiter, validate(acceptStaffInviteSchema), acceptStaffInvite);

// Merchant Store & Staff Operations
merchantRouter.get('/my-store', authenticate, requireRole('MERCHANT'), getMyStore);
merchantRouter.patch('/my-store', authenticate, requireRole('MERCHANT'), updateMyStore);
merchantRouter.get('/my-store/analytics', authenticate, requireRole('MERCHANT'), getMyStoreAnalytics);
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

merchantRouter.post('/my-store/products', authenticate, requireRole('MERCHANT'), requireMerchantPermission('products.edit'), addMyProduct);
merchantRouter.patch('/my-store/products/:productId', authenticate, requireRole('MERCHANT'), requireMerchantPermission('products.edit'), updateMyProduct);
merchantRouter.patch('/my-store/products/:productId/stock', authenticate, requireRole('MERCHANT'), requireMerchantPermission('stock.adjust'), adjustMyProductStock);
merchantRouter.delete('/my-store/products/:productId', authenticate, requireRole('MERCHANT'), requireMerchantPermission('products.edit'), archiveMyProduct);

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
