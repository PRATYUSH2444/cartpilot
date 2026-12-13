import { Response, NextFunction } from 'express';
import { AuthenticatedRequest } from '../../common/middleware/auth.js';
import { OmsService } from './oms.service.js';

export class OmsController {
  public static async getSummary(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const storeId = typeof req.query.storeId === 'string' ? req.query.storeId : undefined;
      const summary = await OmsService.getSummary(storeId);
      res.status(200).json({ success: true, data: summary });
    } catch (err) {
      next(err);
    }
  }

  public static async getOrderById(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const order = await OmsService.getOmsOrderById(req.params.id as string);
      res.status(200).json({ success: true, data: order });
    } catch (err) {
      next(err);
    }
  }

  public static async listOrders(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const result = await OmsService.listOmsOrdersPaginated({
        tab: typeof req.query.tab === 'string' ? req.query.tab : undefined,
        status: typeof req.query.status === 'string' ? req.query.status : undefined,
        storeId: typeof req.query.storeId === 'string' ? req.query.storeId : undefined,
        slot: typeof req.query.slot === 'string' ? req.query.slot : undefined,
        paymentMethod:
          typeof req.query.paymentMethod === 'string' ? req.query.paymentMethod : undefined,
        paymentStatus:
          typeof req.query.paymentStatus === 'string' ? req.query.paymentStatus : undefined,
        pincode: typeof req.query.pincode === 'string' ? req.query.pincode : undefined,
        rider: typeof req.query.rider === 'string' ? req.query.rider : undefined,
        lateOnly: req.query.lateOnly === 'true',
        dateFrom: typeof req.query.dateFrom === 'string' ? req.query.dateFrom : undefined,
        dateTo: typeof req.query.dateTo === 'string' ? req.query.dateTo : undefined,
        q: typeof req.query.q === 'string' ? req.query.q : undefined,
        sort: req.query.sort === 'newest' ? 'newest' : 'sla',
        page: req.query.page ? Number(req.query.page) : 1,
        limit: req.query.limit ? Number(req.query.limit) : 100,
      });
      res.status(200).json({
        success: true,
        data: result.orders,
        meta: {
          total: result.total,
          page: result.page,
          limit: result.limit,
          totalPages: result.totalPages,
        },
      });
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
      const actorRole = req.user!.role === 'OMS_OPERATOR' ? 'OMS_OPERATOR' : 'ADMIN';
      const order = await OmsService.transitionOrder(
        req.params.id as string,
        req.user!.id,
        req.body,
        actorRole,
        req.user?.email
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
      const actorRole = req.user!.role === 'OMS_OPERATOR' ? 'OMS_OPERATOR' : 'ADMIN';
      const result = await OmsService.createManualOrder(req.user!.id, req.body, actorRole);
      res.status(201).json({
        success: true,
        message: `Manual order ${result.order.orderNumber} created cleanly.`,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }

  public static async updateOrderDetails(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const actorRole = req.user!.role === 'OMS_OPERATOR' ? 'OMS_OPERATOR' : 'ADMIN';
      const updated = await OmsService.updateOrderDetails(
        req.params.id as string,
        req.user!.id,
        actorRole,
        req.body
      );
      res.status(200).json({
        success: true,
        message: `Order ${updated.orderNumber} updated (v${updated.version}).`,
        data: updated,
      });
    } catch (err) {
      next(err);
    }
  }

  public static async cancelOrder(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const actorRole = req.user!.role === 'OMS_OPERATOR' ? 'OMS_OPERATOR' : 'ADMIN';
      const reason = typeof req.body?.reason === 'string' ? req.body.reason : undefined;
      const order = await OmsService.cancelOrDeleteOrder(
        req.params.id as string,
        req.user!.id,
        actorRole,
        reason
      );
      res.status(200).json({
        success: true,
        message: `Order ${order.orderNumber} cancelled and stock restored.`,
        data: order,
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
        req.body.decision,
        req.user!.role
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

  public static async pickOrderItems(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const actorRole = req.user!.role === 'OMS_OPERATOR' ? 'OMS_OPERATOR' : 'ADMIN';
      const actorName = req.body?.pickerName || req.user?.email || actorRole;
      const pickList = req.body?.items || req.body?.picks || [];
      if (!Array.isArray(pickList) || pickList.length === 0) {
        res.status(400).json({
          success: false,
          error: { code: 'VALIDATION_ERROR', message: 'At least one picked item is required' },
        });
        return;
      }
      const updated = await OmsService.pickOrderItems(
        req.params.id as string,
        req.user!.id,
        actorRole,
        actorName,
        pickList
      );
      res.status(200).json({
        success: true,
        message: 'Picking checks saved cleanly.',
        data: updated,
      });
    } catch (err) {
      next(err);
    }
  }

  public static async handleShortPick(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const actorRole = req.user!.role === 'OMS_OPERATOR' ? 'OMS_OPERATOR' : 'ADMIN';
      const data = await OmsService.handleShortPick(
        req.params.id as string,
        req.user!.id,
        actorRole,
        req.body
      );
      res.status(200).json({
        success: true,
        message: 'Short-pick resolution recorded.',
        data,
      });
    } catch (err) {
      next(err);
    }
  }

  public static async resendOtp(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const actorRole = req.user!.role === 'OMS_OPERATOR' ? 'OMS_OPERATOR' : 'ADMIN';
      const data = await OmsService.resendOtp(req.params.id as string, req.user!.id, actorRole);
      res.status(200).json({
        success: true,
        message: 'New customer handover OTP generated & dispatched.',
        data,
      });
    } catch (err) {
      next(err);
    }
  }

  public static async bulkAction(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const actorRole = req.user!.role === 'OMS_OPERATOR' ? 'OMS_OPERATOR' : 'ADMIN';
      const result = await OmsService.bulkAction(
        req.user!.id,
        actorRole,
        req.user?.email || actorRole,
        req.body
      );
      res.status(200).json({
        success: true,
        message: `Processed ${result.succeeded}/${result.total} orders cleanly.`,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }

  public static async reassignStore(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const actorRole = req.user!.role === 'OMS_OPERATOR' ? 'OMS_OPERATOR' : 'ADMIN';
      const updated = await OmsService.reassignStore(
        req.params.id as string,
        req.body?.storeId,
        req.user!.id,
        actorRole,
        req.user?.email || actorRole
      );
      res.status(200).json({
        success: true,
        message: `Order reassigned to Dark Store ${updated.storeId}.`,
        data: updated,
      });
    } catch (err) {
      next(err);
    }
  }

  public static async listExceptions(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const storeId = typeof req.query.storeId === 'string' ? req.query.storeId : undefined;
      const data = await OmsService.listExceptions(storeId);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  public static async getReports(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const storeId = typeof req.query.storeId === 'string' ? req.query.storeId : undefined;
      const days = req.query.days ? Number(req.query.days) : 7;
      const data = await OmsService.getReports(storeId, days);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  public static async searchCustomers(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const q = typeof req.query.q === 'string' ? req.query.q : undefined;
      const data = await OmsService.searchCustomers(q);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  public static async verifyPassword(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      await OmsService.verifyOperatorPassword(req.user!.id, req.body?.password);
      res.status(200).json({ success: true, message: 'Identity verified.' });
    } catch (err) {
      next(err);
    }
  }

  public static async getOrderTimeline(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const events = await OmsService.getOrderTimeline(req.params.id as string);
      res.status(200).json({ success: true, data: events });
    } catch (err) {
      next(err);
    }
  }

  public static async getManualOrderQuote(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const quote = await OmsService.getManualOrderQuote(req.body);
      res.status(200).json({ success: true, data: quote });
    } catch (err) {
      next(err);
    }
  }
}
