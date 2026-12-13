import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireRole } from '../../common/middleware/auth.js';
import { validateBody } from '../../common/middleware/validate.js';
import { InventoryController } from './inventory.controller.js';

const objectIdRegex = /^[0-9a-fA-F]{24}$/;

const CreateDarkStoreBodySchema = z.object({
  storeId: z.string().trim().min(2).max(64).optional(),
  code: z.string().trim().min(2).max(32),
  name: z.string().trim().min(2).max(120),
  address: z.string().trim().min(5).max(300),
  city: z.string().trim().min(2).max(80),
  state: z.string().trim().min(2).max(80).optional(),
  lat: z.number().finite().min(-90).max(90),
  lng: z.number().finite().min(-180).max(180),
  serviceRadiusKm: z.number().finite().positive().max(100).optional(),
  isDefault: z.boolean().optional(),
  serviceablePincodes: z
    .array(
      z
        .string()
        .trim()
        .regex(/^\d{6}$/)
    )
    .optional(),
});

const UpdateDarkStoreBodySchema = CreateDarkStoreBodySchema.partial().extend({
  status: z.enum(['active', 'paused', 'closed']).optional(),
  deliveryFeePaise: z.number().int().min(0).optional(),
  freeDeliveryThresholdPaise: z.number().int().min(0).optional(),
});

const AdjustStockBodySchema = z.object({
  storeId: z.string().trim().min(1).max(64).optional(),
  productId: z.string().regex(objectIdRegex, 'Invalid productId'),
  type: z
    .enum(['RECEIVED', 'RETURNED', 'DAMAGED', 'EXPIRED', 'ADJUSTED', 'SENT_BACK'])
    .default('ADJUSTED'),
  quantityDelta: z
    .number()
    .int('quantityDelta must be an integer')
    .refine((n) => n !== 0, 'quantityDelta must be a non-zero integer'),
  reason: z.string().trim().min(2, 'Adjustment reason is required').max(500),
  batchId: z.string().regex(objectIdRegex).optional(),
  binLocation: z.string().trim().max(64).optional(),
});

const SweepExpiredBodySchema = z.object({
  storeId: z.string().trim().min(1).max(64).optional(),
});

export const inventoryRouter = Router();

inventoryRouter.use(requireAuth);

// Dark Store Hub CRUD + Store Inventory & Ledger (OMS operators & Admins manage Dark Store stock; Merchants/Customers blocked 403)
inventoryRouter.get(
  '/dark-stores',
  requireRole('ADMIN', 'OMS_OPERATOR'),
  InventoryController.listDarkStores
);
inventoryRouter.post(
  '/dark-stores',
  requireRole('ADMIN'),
  validateBody(CreateDarkStoreBodySchema),
  InventoryController.createDarkStore
);
inventoryRouter.patch(
  '/dark-stores/:storeId',
  requireRole('ADMIN'),
  validateBody(UpdateDarkStoreBodySchema),
  InventoryController.updateDarkStore
);

// Central Inventory, Batches (FEFO), Intelligence & Immutable Ledger
inventoryRouter.get(
  '/stock',
  requireRole('ADMIN', 'OMS_OPERATOR'),
  InventoryController.getStoreInventory
);
inventoryRouter.get(
  '/intelligence',
  requireRole('ADMIN', 'OMS_OPERATOR'),
  InventoryController.getOpsIntelligence
);
inventoryRouter.post(
  '/adjust',
  requireRole('ADMIN', 'OMS_OPERATOR'),
  validateBody(AdjustStockBodySchema),
  InventoryController.adjustStock
);
inventoryRouter.get('/ledger', requireRole('ADMIN', 'OMS_OPERATOR'), InventoryController.getLedger);
inventoryRouter.post(
  '/batches/sweep-expired',
  requireRole('ADMIN', 'OMS_OPERATOR'),
  validateBody(SweepExpiredBodySchema),
  InventoryController.sweepExpiredBatches
);
