import { Router } from 'express';
import { requireAuth, requireRole } from '../../common/middleware/auth.js';
import { InventoryController } from './inventory.controller.js';

export const inventoryRouter = Router();

inventoryRouter.use(requireAuth);

// Dark Store Hub CRUD + Store Inventory & Ledger (OMS operators & Admins manage Dark Store stock; Merchants/Customers blocked 403)
inventoryRouter.get('/dark-stores', requireRole('ADMIN', 'OMS_OPERATOR'), InventoryController.listDarkStores);
inventoryRouter.post('/dark-stores', requireRole('ADMIN'), InventoryController.createDarkStore);
inventoryRouter.patch('/dark-stores/:storeId', requireRole('ADMIN'), InventoryController.updateDarkStore);

// Central Inventory, Batches (FEFO), Intelligence & Immutable Ledger
inventoryRouter.get('/stock', requireRole('ADMIN', 'OMS_OPERATOR'), InventoryController.getStoreInventory);
inventoryRouter.get('/intelligence', requireRole('ADMIN', 'OMS_OPERATOR'), InventoryController.getOpsIntelligence);
inventoryRouter.post('/adjust', requireRole('ADMIN', 'OMS_OPERATOR'), InventoryController.adjustStock);
inventoryRouter.get('/ledger', requireRole('ADMIN', 'OMS_OPERATOR'), InventoryController.getLedger);
inventoryRouter.post('/batches/sweep-expired', requireRole('ADMIN', 'OMS_OPERATOR'), InventoryController.sweepExpiredBatches);
