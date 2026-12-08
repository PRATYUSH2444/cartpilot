import { Response, NextFunction } from 'express';
import { AuthenticatedRequest } from '../../common/middleware/auth.js';
import { OmsService } from './oms.service.js';

export class OmsController {
  public static async listOrders(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const orders = await OmsService.listOmsOrders({
        status: typeof req.query.status === 'string' ? req.query.status : undefined,
        storeId: typeof req.query.storeId === 'string' ? req.query.storeId : undefined,
        slot: typeof req.query.slot === 'string' ? req.query.slot : undefined,
      });
      res.status(200).json({ success: true, data: orders });
    } catch (err) {
      next(err);
    }
  }

  public static async getPickingList(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const data = await OmsService.getPickingList(req.params.id as string);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  public static async transitionOrder(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const order = await OmsService.transitionOrder(
        req.params.id as string,
        req.user!.id,
        req.body
      );
      res.status(200).json({
        success: true,
        message: `Order ${order.orderNumber} transitioned to ${order.status} (v${order.version})`,
        data: order,
      });
    } catch (err) {
      next(err);
    }
  }

  public static async createManualOrder(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const result = await OmsService.createManualOrder(req.user!.id, req.body);
      res.status(201).json({
        success: true,
        message: `Manual order ${result.order.orderNumber} created cleanly.`,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }

  public static async proposeSubstitution(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const sub = await OmsService.proposeSubstitution(
        req.params.id as string,
        req.user!.id,
        req.body
      );
      res.status(201).json({
        success: true,
        message: `Substitution proposed for ${sub.originalName} -> ${sub.substituteName}`,
        data: sub,
      });
    } catch (err) {
      next(err);
    }
  }

  public static async listPendingSubstitutions(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const list = await OmsService.listPendingSubstitutions(req.user!.userId);
      res.status(200).json({ success: true, data: list });
    } catch (err) {
      next(err);
    }
  }

  public static async respondToSubstitution(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const result = await OmsService.respondToSubstitution(
        req.params.reqId as string,
        req.user!.userId,
        req.body.decision
      );
      res.status(200).json({
        success: true,
        message: `Substitution ${result.substitution.status.toLowerCase()}.`,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }
}
