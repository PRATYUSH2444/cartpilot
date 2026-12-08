import { Response, NextFunction } from 'express';
import { AuthenticatedRequest } from '../../common/middleware/auth.js';
import { InventoryService } from './inventory.service.js';
import { OpsIntelligenceService } from './ops-intelligence.service.js';

export class InventoryController {
  public static async listDarkStores(
    _req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const stores = await InventoryService.listDarkStores();
      res.status(200).json({ success: true, data: stores });
    } catch (err) {
      next(err);
    }
  }

  public static async createDarkStore(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const store = await InventoryService.createDarkStore(req.body);
      res.status(201).json({
        success: true,
        message: `Dark Store "${store.name}" created cleanly.`,
        data: store,
      });
    } catch (err) {
      next(err);
    }
  }

  public static async updateDarkStore(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const storeId = req.params.storeId as string;
      const store = await InventoryService.updateDarkStore(storeId, req.body);
      res.status(200).json({
        success: true,
        message: `Dark Store "${store.name}" updated cleanly.`,
        data: store,
      });
    } catch (err) {
      next(err);
    }
  }

  public static async getStoreInventory(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const storeId = typeof req.query.storeId === 'string' ? req.query.storeId : undefined;
      const items = await InventoryService.getStoreInventory(storeId);
      res.status(200).json({ success: true, data: items });
    } catch (err) {
      next(err);
    }
  }

  public static async adjustStock(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const { storeId, productId, type, quantityDelta, reason, batchId, binLocation } = req.body;
      const targetStoreId = storeId || (await InventoryService.getOrResolveDefaultStoreId());
      const result = await InventoryService.adjustStock({
        storeId: targetStoreId,
        productId,
        type: type || 'ADJUSTED',
        quantityDelta: Number(quantityDelta),
        reason,
        actorId: req.user!.id,
        actorRole: req.user!.role === 'OMS_OPERATOR' ? 'OMS_OPERATOR' : 'ADMIN',
        batchId,
        binLocation,
      });

      res.status(200).json({
        success: true,
        message: `Inventory ${type || 'ADJUSTED'} recorded in immutable ledger`,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }

  public static async getLedger(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const entries = await InventoryService.getLedgerHistory({
        storeId: typeof req.query.storeId === 'string' ? req.query.storeId : undefined,
        productId: typeof req.query.productId === 'string' ? req.query.productId : undefined,
        type: typeof req.query.type === 'string' ? req.query.type : undefined,
        limit: req.query.limit ? Number(req.query.limit) : undefined,
      });
      res.status(200).json({ success: true, data: entries });
    } catch (err) {
      next(err);
    }
  }

  public static async sweepExpiredBatches(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const storeId = typeof req.body?.storeId === 'string' ? req.body.storeId : undefined;
      const count = await InventoryService.sweepExpiredBatches(storeId);
      res.status(200).json({
        success: true,
        message: `Swept ${count} expired batch(es) out of sellable stock`,
        data: { expiredBatchCount: count },
      });
    } catch (err) {
      next(err);
    }
  }

  public static async getOpsIntelligence(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const storeId = typeof req.query.storeId === 'string' ? req.query.storeId : undefined;
      const report = await OpsIntelligenceService.generateReport(storeId, true);
      res.status(200).json({ success: true, data: report });
    } catch (err) {
      next(err);
    }
  }
}
