import { Router } from 'express';
import { requireAuth, requireRole } from '../../common/middleware/auth.js';
import { InventoryController } from './inventory.controller.js';

export const inventoryRouter = Router();

inventoryRouter.use(requireAuth);

// Dark Store Hub CRUD (OMS operators can read dark stores; Admins manage config & stock adjustments)
inventoryRouter.get('/dark-stores', requireRole('ADMIN', 'OMS_OPERATOR'), InventoryController.listDarkStores);
inventoryRouter.use(requireRole('ADMIN'));
inventoryRouter.post('/dark-stores', InventoryController.createDarkStore);
inventoryRouter.patch('/dark-stores/:storeId', InventoryController.updateDarkStore);

// Central Inventory, Batches (FEFO), Intelligence & Immutable Ledger
inventoryRouter.get('/stock', InventoryController.getStoreInventory);
inventoryRouter.get('/intelligence', InventoryController.getOpsIntelligence);
inventoryRouter.post('/adjust', InventoryController.adjustStock);
inventoryRouter.get('/ledger', InventoryController.getLedger);
inventoryRouter.post('/batches/sweep-expired', InventoryController.sweepExpiredBatches);
