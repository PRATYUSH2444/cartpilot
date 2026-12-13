import { Router } from 'express';
import {
  requireAuth,
  requireRole,
  requireOrderFulfillmentPermission,
} from '../../common/middleware/auth.js';
import { validateParams } from '../../common/middleware/validate.js';
import { createRateLimiter } from '../../common/middleware/rate-limiter.js';
import { FieldRunTokenParamSchema, LotIdParamSchema, OrderIdParamSchema } from './order.schema.js';
import { OrderController } from './order.controller.js';

export const orderRouter = Router();

const fieldRunLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 40,
  errorCode: 'FIELD_RUN_RATE_LIMIT',
  message: 'Too many field run requests. Please wait a few minutes.',
});

// ==========================================
// 1. PUBLIC TOKEN-GATED FIELD RUN SHEET
// (Rate-limited, format-validated, expiry-checked, single-use collection)
// ==========================================
orderRouter.get(
  '/public/field-run/:token',
  fieldRunLimiter,
  validateParams(FieldRunTokenParamSchema),
  OrderController.getFieldRun
);
orderRouter.post(
  '/public/field-run/:token/collect',
  fieldRunLimiter,
  validateParams(FieldRunTokenParamSchema),
  OrderController.collectFieldRun
);

// ==========================================
// 2. AUTHENTICATED ENDPOINTS
// ==========================================
orderRouter.use(requireAuth);

// ------------------------------------------
// Dark-Store Admin & OMS Operator Fulfilment Console Endpoints
// ------------------------------------------
orderRouter.get(
  '/admin/today-board',
  requireRole('ADMIN', 'OMS_OPERATOR'),
  OrderController.getTodayBoard
);
orderRouter.get(
  '/admin/procurement',
  requireRole('ADMIN', 'OMS_OPERATOR'),
  OrderController.getProcurement
);
orderRouter.get(
  '/admin/packing',
  requireRole('ADMIN', 'OMS_OPERATOR'),
  OrderController.getPackingChecklist
);
orderRouter.get(
  '/admin/delivery',
  requireRole('ADMIN', 'OMS_OPERATOR'),
  OrderController.getDeliveryManifest
);
orderRouter.post(
  '/admin/generate-lots',
  requireRole('ADMIN', 'OMS_OPERATOR'),
  OrderController.generateLots
);
orderRouter.post(
  '/:id/fulfilment-stage',
  requireRole('ADMIN', 'OMS_OPERATOR'),
  validateParams(OrderIdParamSchema),
  OrderController.advanceFulfilmentStage
);

// ------------------------------------------
// Legacy Merchant Lots (Admin/OMS Only under Dark Store v2 — Suppliers get 403)
// ------------------------------------------
orderRouter.get(
  '/merchant/lots',
  requireRole('ADMIN', 'OMS_OPERATOR'),
  OrderController.getMerchantLots
);
orderRouter.patch(
  '/merchant/lots/:lotId',
  requireOrderFulfillmentPermission,
  validateParams(LotIdParamSchema),
  OrderController.updateLotStatus
);

// ------------------------------------------
// Standard Order CRUD & Proof (Customer own orders + Admin/OMS only; Suppliers strictly blocked)
// ------------------------------------------
// GET /api/v1/orders
orderRouter.get('/', requireRole('CUSTOMER', 'ADMIN', 'OMS_OPERATOR'), OrderController.listOrders);

// GET /api/v1/orders/:id
orderRouter.get(
  '/:id',
  requireRole('CUSTOMER', 'ADMIN', 'OMS_OPERATOR'),
  validateParams(OrderIdParamSchema),
  OrderController.getOrderById
);

// GET /api/v1/orders/:id/invoice (Official Retail Tax Invoice)
orderRouter.get(
  '/:id/invoice',
  requireRole('CUSTOMER', 'ADMIN', 'OMS_OPERATOR'),
  validateParams(OrderIdParamSchema),
  OrderController.getOrderInvoice
);

// POST /api/v1/orders/:id/invoice/email (Email Official Tax Invoice)
orderRouter.post(
  '/:id/invoice/email',
  requireRole('CUSTOMER', 'ADMIN', 'OMS_OPERATOR'),
  validateParams(OrderIdParamSchema),
  OrderController.emailOrderInvoice
);

// GET /api/v1/orders/:id/proof (Cryptographic Proof Bundle)
orderRouter.get(
  '/:id/proof',
  requireRole('CUSTOMER', 'ADMIN', 'OMS_OPERATOR'),
  validateParams(OrderIdParamSchema),
  OrderController.getOrderProof
);

// POST /api/v1/orders/:id/proof/verify (Tamper-Evident Verification)
orderRouter.post(
  '/:id/proof/verify',
  requireRole('CUSTOMER', 'ADMIN', 'OMS_OPERATOR'),
  validateParams(OrderIdParamSchema),
  OrderController.verifyOrderProof
);

// POST /api/v1/orders/:id/cancel (Customer / Admin / OMS self-serve pre-dispatch cancellation & refund)
orderRouter.post(
  '/:id/cancel',
  requireRole('CUSTOMER', 'ADMIN', 'OMS_OPERATOR'),
  validateParams(OrderIdParamSchema),
  OrderController.cancelOrder
);

// POST /api/v1/orders/:id/review (Customer post-delivery rating & feedback)
orderRouter.post(
  '/:id/review',
  requireRole('CUSTOMER'),
  validateParams(OrderIdParamSchema),
  OrderController.submitReview
);

// PATCH /api/v1/orders/:id/notes (Company OMS / Admin internal fulfillment notes)
orderRouter.patch(
  '/:id/notes',
  requireOrderFulfillmentPermission,
  validateParams(OrderIdParamSchema),
  OrderController.updateInternalNotes
);

// ------------------------------------------
// Order Lifecycle & Acceptance Endpoints
// ------------------------------------------
orderRouter.post(
  '/:id/accept',
  requireOrderFulfillmentPermission,
  validateParams(OrderIdParamSchema),
  OrderController.acceptOrder
);

orderRouter.post(
  '/:id/reject',
  requireOrderFulfillmentPermission,
  validateParams(OrderIdParamSchema),
  OrderController.rejectOrder
);

// Fulfillment Progression
orderRouter.post(
  '/:id/advance-status',
  requireOrderFulfillmentPermission,
  validateParams(OrderIdParamSchema),
  OrderController.simulateStep
);

orderRouter.post(
  '/:id/simulate-step',
  requireOrderFulfillmentPermission,
  validateParams(OrderIdParamSchema),
  OrderController.simulateStep
);

orderRouter.patch(
  '/:id/status',
  requireOrderFulfillmentPermission,
  validateParams(OrderIdParamSchema),
  OrderController.updateStatus
);

orderRouter.post(
  '/:id/return-inspect',
  requireOrderFulfillmentPermission,
  validateParams(OrderIdParamSchema),
  OrderController.inspectReturn
);
