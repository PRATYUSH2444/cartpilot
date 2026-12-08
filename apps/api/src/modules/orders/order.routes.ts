import { Router } from 'express';
import { requireAuth, requireRole, requireOrderFulfillmentPermission } from '../../common/middleware/auth.js';
import { OrderController } from './order.controller.js';

export const orderRouter = Router();

// ==========================================
// 1. PUBLIC TOKEN-GATED FIELD RUN SHEET
// (No login required for on-the-road runners)
// ==========================================
orderRouter.get('/public/field-run/:token', OrderController.getFieldRun);
orderRouter.post('/public/field-run/:token/collect', OrderController.collectFieldRun);

// ==========================================
// 2. AUTHENTICATED ENDPOINTS
// ==========================================
orderRouter.use(requireAuth);

// ------------------------------------------
// Dark-Store Admin & OMS Operator Fulfilment Console Endpoints
// ------------------------------------------
orderRouter.get('/admin/today-board', requireRole('ADMIN', 'OMS_OPERATOR'), OrderController.getTodayBoard);
orderRouter.get('/admin/procurement', requireRole('ADMIN', 'OMS_OPERATOR'), OrderController.getProcurement);
orderRouter.get('/admin/packing', requireRole('ADMIN', 'OMS_OPERATOR'), OrderController.getPackingChecklist);
orderRouter.get('/admin/delivery', requireRole('ADMIN', 'OMS_OPERATOR'), OrderController.getDeliveryManifest);
orderRouter.post('/admin/generate-lots', requireRole('ADMIN', 'OMS_OPERATOR'), OrderController.generateLots);
orderRouter.post('/:id/fulfilment-stage', requireRole('ADMIN', 'OMS_OPERATOR'), OrderController.advanceFulfilmentStage);

// ------------------------------------------
// Legacy Merchant Lots (Admin/OMS Only under Dark Store v2 — Suppliers get 403)
// ------------------------------------------
orderRouter.get('/merchant/lots', requireRole('ADMIN', 'OMS_OPERATOR'), OrderController.getMerchantLots);
orderRouter.patch('/merchant/lots/:lotId', requireOrderFulfillmentPermission, OrderController.updateLotStatus);

// ------------------------------------------
// Standard Order CRUD & Proof (Customer own orders + Admin/OMS only; Suppliers strictly blocked)
// ------------------------------------------
// GET /api/v1/orders
orderRouter.get('/', requireRole('CUSTOMER', 'ADMIN', 'OMS_OPERATOR'), OrderController.listOrders);

// GET /api/v1/orders/:id
orderRouter.get('/:id', requireRole('CUSTOMER', 'ADMIN', 'OMS_OPERATOR'), OrderController.getOrderById);

// GET /api/v1/orders/:id/invoice (Official Retail Tax Invoice)
orderRouter.get('/:id/invoice', requireRole('CUSTOMER', 'ADMIN', 'OMS_OPERATOR'), OrderController.getOrderInvoice);

// POST /api/v1/orders/:id/invoice/email (Email Official Tax Invoice)
orderRouter.post('/:id/invoice/email', requireRole('CUSTOMER', 'ADMIN', 'OMS_OPERATOR'), OrderController.emailOrderInvoice);

// GET /api/v1/orders/:id/proof (Cryptographic Proof Bundle)
orderRouter.get('/:id/proof', requireRole('CUSTOMER', 'ADMIN', 'OMS_OPERATOR'), OrderController.getOrderProof);

// POST /api/v1/orders/:id/proof/verify (Tamper-Evident Verification)
orderRouter.post('/:id/proof/verify', requireRole('CUSTOMER', 'ADMIN', 'OMS_OPERATOR'), OrderController.verifyOrderProof);

// POST /api/v1/orders/:id/cancel (Customer / Admin / OMS self-serve pre-dispatch cancellation & refund)
orderRouter.post('/:id/cancel', requireRole('CUSTOMER', 'ADMIN', 'OMS_OPERATOR'), OrderController.cancelOrder);

// POST /api/v1/orders/:id/review (Customer post-delivery rating & feedback)
orderRouter.post('/:id/review', requireRole('CUSTOMER'), OrderController.submitReview);

// PATCH /api/v1/orders/:id/notes (Company OMS / Admin internal fulfillment notes)
orderRouter.patch('/:id/notes', requireOrderFulfillmentPermission, OrderController.updateInternalNotes);

// ------------------------------------------
// Order Lifecycle & Acceptance Endpoints
// ------------------------------------------
orderRouter.post(
  '/:id/accept',
  requireOrderFulfillmentPermission,
  OrderController.acceptOrder
);

orderRouter.post(
  '/:id/reject',
  requireOrderFulfillmentPermission,
  OrderController.rejectOrder
);

// Fulfillment Progression
orderRouter.post(
  '/:id/advance-status',
  requireOrderFulfillmentPermission,
  OrderController.simulateStep
);

orderRouter.post(
  '/:id/simulate-step',
  requireOrderFulfillmentPermission,
  OrderController.simulateStep
);

orderRouter.patch(
  '/:id/status',
  requireOrderFulfillmentPermission,
  OrderController.updateStatus
);

orderRouter.post(
  '/:id/return-inspect',
  requireOrderFulfillmentPermission,
  OrderController.inspectReturn
);
