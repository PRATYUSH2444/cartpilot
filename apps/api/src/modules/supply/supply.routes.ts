import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireRole } from '../../common/middleware/auth.js';
import { validateBody, validateParams } from '../../common/middleware/validate.js';
import { SupplyController } from './supply.controller.js';

const objectIdRegex = /^[0-9a-fA-F]{24}$/;
const ProductIdParamSchema = z.object({
  productId: z.string().regex(objectIdRegex, 'Invalid productId'),
});
const ShipmentIdParamSchema = z.object({
  shipmentId: z.string().regex(objectIdRegex, 'Invalid shipmentId'),
});

const ReceiveShipmentGrnBodySchema = z.object({
  notes: z.string().trim().max(500).optional(),
  lines: z
    .array(
      z.object({
        productId: z.string().regex(objectIdRegex, 'Invalid line productId'),
        receivedQty: z.number().int().min(0),
        acceptedQty: z.number().int().min(0),
        rejectedQty: z.number().int().min(0).optional(),
        rejectionReason: z.string().trim().max(300).optional(),
        binLocation: z.string().trim().max(64).optional(),
        batchNumber: z.string().trim().max(64).optional(),
        expiryDate: z.string().trim().optional(),
      })
    )
    .min(1, 'GRN confirmation requires at least one receiving line'),
});

const ReviewProposalBodySchema = z.object({
  action: z.enum(['APPROVE', 'REJECT']),
  pricePaise: z.number().int().positive().optional(),
  mrpPaise: z.number().int().positive().optional(),
  rejectionReason: z.string().trim().max(500).optional(),
});

const TranslationEntrySchema = z.object({
  name: z.string().trim().min(1).max(160).optional(),
  description: z.string().trim().max(2000).optional(),
  unit: z.string().trim().max(32).optional(),
  needsApproval: z.boolean().optional(),
  source: z.enum(['SEED', 'HUMAN', 'AI_DRAFT']).optional(),
});

const TranslationsMapSchema = z
  .object({
    en: TranslationEntrySchema.optional(),
    hi: TranslationEntrySchema.optional(),
    gu: TranslationEntrySchema.optional(),
  })
  .optional();

const DraftTranslationsBodySchema = z.object({
  name: z.string().trim().min(2).max(160),
  description: z.string().trim().max(2000).optional(),
  packageUnit: z.string().trim().max(32).optional(),
  aliases: z.array(z.string().trim().max(80)).max(30).optional(),
});

const UpdateProductTranslationsBodySchema = z.object({
  translations: TranslationsMapSchema,
  searchAliases: z.array(z.string().trim().max(80)).max(40).optional(),
  approveDrafts: z.boolean().optional(),
});

const UpdateCategoryTranslationsBodySchema = z.object({
  en: z.string().trim().min(1).max(80).optional(),
  hi: z.string().trim().min(1).max(80).optional(),
  gu: z.string().trim().min(1).max(80).optional(),
  needsApproval: z.boolean().optional(),
});

const ProposeProductBodySchema = z.object({
  name: z.string().trim().min(2).max(160),
  brand: z.string().trim().max(100).optional(),
  description: z.string().trim().min(1).max(2000).optional(),
  category: z.string().trim().min(2).max(80),
  supplyPricePaise: z.number().int().positive().optional(),
  pricePaise: z.number().int().positive().optional(),
  packageSize: z.number().positive().optional(),
  packageUnit: z.string().trim().max(32).optional(),
  shelfLifeDays: z.number().int().positive().max(3650).optional(),
  aliases: z.array(z.string().trim().max(80)).max(30).optional(),
  searchAliases: z.array(z.string().trim().max(80)).max(40).optional(),
  translations: TranslationsMapSchema,
  imageUrl: z.string().trim().max(1000).optional(),
});

export const supplyRouter = Router();

supplyRouter.use(requireAuth);

// Supplier Portal Routes (MERCHANT role = Supplier in Dark Store v2)
supplyRouter.get(
  '/dark-stores',
  requireRole('MERCHANT', 'ADMIN'),
  SupplyController.listActiveDarkStores
);
supplyRouter.get('/products', requireRole('MERCHANT'), SupplyController.listSupplierProducts);
supplyRouter.post(
  '/products/draft-translations',
  requireRole('MERCHANT', 'ADMIN'),
  validateBody(DraftTranslationsBodySchema),
  SupplyController.draftProductTranslations
);
supplyRouter.post(
  '/products',
  requireRole('MERCHANT'),
  validateBody(ProposeProductBodySchema),
  SupplyController.proposeProduct
);
supplyRouter.patch(
  '/products/:productId',
  requireRole('MERCHANT'),
  validateParams(ProductIdParamSchema),
  SupplyController.updateOrWithdrawProposal
);

supplyRouter.get('/shipments', requireRole('MERCHANT'), SupplyController.listSupplierShipments);
supplyRouter.post('/shipments', requireRole('MERCHANT'), SupplyController.createShipment);
supplyRouter.patch(
  '/shipments/:shipmentId',
  requireRole('MERCHANT'),
  validateParams(ShipmentIdParamSchema),
  SupplyController.updateOrSendShipment
);

supplyRouter.get('/stock', requireRole('MERCHANT'), SupplyController.getSupplierStockSummary);
supplyRouter.get('/statement', requireRole('MERCHANT'), SupplyController.getConsignmentStatement);
supplyRouter.get('/alerts', requireRole('MERCHANT'), SupplyController.getSupplierAlerts);

// Admin Catalog Approval, GRN Receiving & Consignment Payout Routes
supplyRouter.get(
  '/admin/catalog/proposals',
  requireRole('ADMIN'),
  SupplyController.listCatalogForAdmin
);
supplyRouter.post(
  '/admin/catalog/:productId/review',
  requireRole('ADMIN'),
  validateParams(ProductIdParamSchema),
  validateBody(ReviewProposalBodySchema),
  SupplyController.reviewProductProposal
);
supplyRouter.patch(
  '/admin/catalog/:productId/translations',
  requireRole('ADMIN'),
  validateParams(ProductIdParamSchema),
  validateBody(UpdateProductTranslationsBodySchema),
  SupplyController.updateProductTranslations
);
supplyRouter.patch(
  '/admin/categories/:code',
  requireRole('ADMIN'),
  validateBody(UpdateCategoryTranslationsBodySchema),
  SupplyController.updateCategoryTranslations
);

supplyRouter.get(
  '/admin/shipments',
  requireRole('ADMIN', 'OMS_OPERATOR'),
  SupplyController.listAdminShipments
);
supplyRouter.post(
  '/admin/shipments/:shipmentId/start-receiving',
  requireRole('ADMIN', 'OMS_OPERATOR'),
  validateParams(ShipmentIdParamSchema),
  SupplyController.startReceiving
);
supplyRouter.post(
  '/admin/shipments/:shipmentId/receive',
  requireRole('ADMIN', 'OMS_OPERATOR'),
  validateParams(ShipmentIdParamSchema),
  validateBody(ReceiveShipmentGrnBodySchema),
  SupplyController.receiveShipmentGrn
);

supplyRouter.get('/admin/statements', requireRole('ADMIN'), SupplyController.listAdminStatements);
supplyRouter.post('/admin/payouts', requireRole('ADMIN'), SupplyController.recordSupplierPayout);
