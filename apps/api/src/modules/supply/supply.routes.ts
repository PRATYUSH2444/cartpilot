import { Router } from 'express';
import { requireAuth, requireRole } from '../../common/middleware/auth.js';
import { SupplyController } from './supply.controller.js';

export const supplyRouter = Router();

supplyRouter.use(requireAuth);

// Supplier Portal Routes (MERCHANT role = Supplier in Dark Store v2)
supplyRouter.get('/dark-stores', requireRole('MERCHANT', 'ADMIN'), SupplyController.listActiveDarkStores);
supplyRouter.get('/products', requireRole('MERCHANT'), SupplyController.listSupplierProducts);
supplyRouter.post('/products', requireRole('MERCHANT'), SupplyController.proposeProduct);
supplyRouter.patch('/products/:productId', requireRole('MERCHANT'), SupplyController.updateOrWithdrawProposal);

supplyRouter.get('/shipments', requireRole('MERCHANT'), SupplyController.listSupplierShipments);
supplyRouter.post('/shipments', requireRole('MERCHANT'), SupplyController.createShipment);
supplyRouter.patch('/shipments/:shipmentId', requireRole('MERCHANT'), SupplyController.updateOrSendShipment);

supplyRouter.get('/stock', requireRole('MERCHANT'), SupplyController.getSupplierStockSummary);
supplyRouter.get('/statement', requireRole('MERCHANT'), SupplyController.getConsignmentStatement);
supplyRouter.get('/alerts', requireRole('MERCHANT'), SupplyController.getSupplierAlerts);

// Admin Catalog Approval, GRN Receiving & Consignment Payout Routes
supplyRouter.get('/admin/catalog/proposals', requireRole('ADMIN'), SupplyController.listCatalogForAdmin);
supplyRouter.post('/admin/catalog/:productId/review', requireRole('ADMIN'), SupplyController.reviewProductProposal);

supplyRouter.get('/admin/shipments', requireRole('ADMIN', 'OMS_OPERATOR'), SupplyController.listAdminShipments);
supplyRouter.post('/admin/shipments/:shipmentId/start-receiving', requireRole('ADMIN', 'OMS_OPERATOR'), SupplyController.startReceiving);
supplyRouter.post('/admin/shipments/:shipmentId/receive', requireRole('ADMIN', 'OMS_OPERATOR'), SupplyController.receiveShipmentGrn);

supplyRouter.get('/admin/statements', requireRole('ADMIN'), SupplyController.listAdminStatements);
supplyRouter.post('/admin/payouts', requireRole('ADMIN'), SupplyController.recordSupplierPayout);
