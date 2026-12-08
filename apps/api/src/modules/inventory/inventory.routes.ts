import { Router } from 'express';
import { requireAuth, requireRole } from '../../common/middleware/auth.js';
import { InventoryController } from './inventory.controller.js';

export const inventoryRouter = Router();

inventoryRouter.use(requireAuth);
inventoryRouter.use(requireRole('ADMIN'));

// Dark Store Hub CRUD
inventoryRouter.get('/dark-stores', InventoryController.listDarkStores);
inventoryRouter.post('/dark-stores', InventoryController.createDarkStore);
inventoryRouter.patch('/dark-stores/:storeId', InventoryController.updateDarkStore);

// Central Inventory, Batches (FEFO), Intelligence & Immutable Ledger
inventoryRouter.get('/stock', InventoryController.getStoreInventory);
inventoryRouter.get('/intelligence', InventoryController.getOpsIntelligence);
inventoryRouter.post('/adjust', InventoryController.adjustStock);
inventoryRouter.get('/ledger', InventoryController.getLedger);
inventoryRouter.post('/batches/sweep-expired', InventoryController.sweepExpiredBatches);
