import { Response, NextFunction } from 'express';
import { AuthenticatedRequest } from '../../common/middleware/auth.js';
import { OrderService, sanitizeOrderForRole } from './order.service.js';

export class OrderController {
  public static async listOrders(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const userId = req.user!.userId;
      const role = req.user!.role;
      if (role === 'MERCHANT') {
        res.status(403).json({
          success: false,
          error: {
            code: 'FORBIDDEN',
            message: 'Suppliers cannot access customer orders under the Dark Store model.',
          },
        });
        return;
      }
      const orders =
        role === 'ADMIN' || role === 'OMS_OPERATOR'
          ? await OrderService.listAllOrders()
          : await OrderService.listUserOrders(userId);

      res.status(200).json({
        success: true,
        data: orders,
        meta: {
          total: orders.length,
        },
      });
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
      const userId = req.user!.userId;
      const role = req.user!.role;
      const merchantId = req.user!.merchantId;
      const id = req.params.id as string;

      const order = await OrderService.getOrderById(id, userId, role, merchantId);

      res.status(200).json({
        success: true,
        data: sanitizeOrderForRole(order as any, role),
      });
    } catch (err) {
      next(err);
    }
  }

  public static async getOrderInvoice(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const userId = req.user!.userId;
      const role = req.user!.role;
      const merchantId = req.user!.merchantId;
      const id = req.params.id as string;
      const langOverride = typeof req.query.lang === 'string' ? req.query.lang : undefined;

      const invoice = await OrderService.getOrderInvoice(
        id,
        userId,
        role,
        merchantId,
        langOverride
      );

      res.status(200).json({
        success: true,
        data: invoice,
      });
    } catch (err) {
      next(err);
    }
  }

  public static async emailOrderInvoice(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const userId = req.user!.userId;
      const role = req.user!.role;
      const merchantId = req.user!.merchantId;
      const id = req.params.id as string;
      const overrideEmail = typeof req.body?.email === 'string' ? req.body.email : undefined;
      const langOverride =
        typeof req.body?.lang === 'string'
          ? req.body.lang
          : typeof req.query.lang === 'string'
            ? req.query.lang
            : undefined;

      const result = await OrderService.emailOrderInvoice(
        id,
        userId,
        role,
        merchantId,
        overrideEmail,
        langOverride
      );

      res.status(200).json({
        success: true,
        message: `Tax Invoice ${result.invoiceNumber} dispatched to ${result.recipient}`,
        data: result,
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
      const userId = req.user!.userId;
      const role = req.user!.role;
      const id = req.params.id as string;
      const reason = typeof req.body?.reason === 'string' ? req.body.reason : undefined;

      const order = await OrderService.cancelOrder(id, userId, role, reason);

      res.status(200).json({
        success: true,
        message: 'Order cancelled and refund processed',
        data: sanitizeOrderForRole(order as any, role),
      });
    } catch (err) {
      next(err);
    }
  }

  public static async updateInternalNotes(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const userId = req.user!.userId;
      const role = req.user!.role;
      const merchantId = req.user!.merchantId;
      const id = req.params.id as string;
      const internalNotes = String(req.body?.internalNotes ?? req.body?.notes ?? '');

      const order = await OrderService.updateInternalNotes(
        id,
        userId,
        role,
        merchantId,
        internalNotes
      );

      res.status(200).json({
        success: true,
        message: 'Internal notes saved',
        data: sanitizeOrderForRole(order as any, role),
      });
    } catch (err) {
      next(err);
    }
  }

  public static async submitReview(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const userId = req.user!.userId;
      const id = req.params.id as string;
      const rating = Number(req.body?.rating || 5);
      const comment = typeof req.body?.comment === 'string' ? req.body.comment : undefined;

      const order = await OrderService.submitOrderReview(id, userId, rating, comment);

      res.status(200).json({
        success: true,
        message: 'Thank you for rating your order!',
        data: sanitizeOrderForRole(order as any, req.user!.role),
      });
    } catch (err) {
      next(err);
    }
  }

  public static async acceptOrder(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const userId = req.user!.userId;
      const role = req.user!.role;
      const merchantId = req.user!.merchantId;
      const id = req.params.id as string;

      const order = await OrderService.acceptOrder(id, userId, role, merchantId);

      res.status(200).json({
        success: true,
        message: `Order accepted and moved to ${order.status}`,
        data: sanitizeOrderForRole(order as any, role),
      });
    } catch (err) {
      next(err);
    }
  }

  public static async rejectOrder(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const userId = req.user!.userId;
      const role = req.user!.role;
      const merchantId = req.user!.merchantId;
      const id = req.params.id as string;
      const { reason } = req.body || {};

      const order = await OrderService.rejectOrder(id, userId, role, merchantId, reason);

      res.status(200).json({
        success: true,
        message: 'Order rejected',
        data: sanitizeOrderForRole(order as any, role),
      });
    } catch (err) {
      next(err);
    }
  }

  public static async updateStatus(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const userId = req.user!.userId;
      const role = req.user!.role;
      const merchantId = req.user!.merchantId;
      const id = req.params.id as string;
      const { status, reason, handoverOtp, codCollectedPaise } = req.body || {};

      if (!status) {
        const order = await OrderService.simulateStep(id, userId, role, merchantId, handoverOtp);
        res.status(200).json({
          success: true,
          message: `Order status advanced to ${order.status}`,
          data: sanitizeOrderForRole(order as any, role),
        });
        return;
      }

      const order = await OrderService.updateOrderStatus(
        id,
        status,
        userId,
        role,
        merchantId,
        reason,
        { handoverOtp, codCollectedPaise }
      );
      res.status(200).json({
        success: true,
        message: `Order status updated to ${order.status}`,
        data: sanitizeOrderForRole(order as any, role),
      });
    } catch (err) {
      next(err);
    }
  }

  public static async simulateStep(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const userId = req.user!.userId;
      const role = req.user!.role;
      const merchantId = req.user!.merchantId;
      const id = req.params.id as string;
      const handoverOtp = req.body?.handoverOtp;

      const order = await OrderService.simulateStep(id, userId, role, merchantId, handoverOtp);

      res.status(200).json({
        success: true,
        message: `Order status advanced to ${order.status}`,
        data: sanitizeOrderForRole(order as any, role),
      });
    } catch (err) {
      next(err);
    }
  }

  public static async getOrderProof(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const userId = req.user!.userId;
      const role = req.user!.role;
      const id = req.params.id as string;

      const proof = await OrderService.getOrderProof(id, userId, role);

      res.status(200).json({
        success: true,
        data: proof,
      });
    } catch (err) {
      next(err);
    }
  }

  public static async verifyOrderProof(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const userId = req.user!.userId;
      const role = req.user!.role;
      const id = req.params.id as string;

      const verification = await OrderService.verifyOrderProof(id, userId, role);

      res.status(200).json({
        success: true,
        data: verification,
      });
    } catch (err) {
      next(err);
    }
  }

  public static async getTodayBoard(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const storeId = typeof req.query.storeId === 'string' ? req.query.storeId : undefined;
      const board = await OrderService.getAdminTodayBoard(storeId);
      res.status(200).json({ success: true, data: board });
    } catch (err) {
      next(err);
    }
  }

  public static async getProcurement(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const targetDate = req.query.targetDate as string | undefined;
      const slot = req.query.slot as string | undefined;
      const list = await OrderService.getProcurementList(targetDate, slot);
      res.status(200).json({ success: true, data: list });
    } catch (err) {
      next(err);
    }
  }

  public static async getPackingChecklist(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const targetDate = req.query.targetDate as string | undefined;
      const slot = req.query.slot as string | undefined;
      const list = await OrderService.getPackingChecklist(targetDate, slot);
      res.status(200).json({ success: true, data: list });
    } catch (err) {
      next(err);
    }
  }

  public static async getDeliveryManifest(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const targetDate = req.query.targetDate as string | undefined;
      const slot = req.query.slot as string | undefined;
      const manifest = await OrderService.getDeliveryManifest(targetDate, slot);
      res.status(200).json({ success: true, data: manifest });
    } catch (err) {
      next(err);
    }
  }

  public static async advanceFulfilmentStage(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const id = req.params.id as string;
      const { stage, handoverOtp, codCollectedPaise, riderName, riderPhone } = req.body || {};
      const actorId = req.user!.userId;
      const actorRole = req.user!.role;

      const order = await OrderService.advanceFulfilmentStage(id, stage, actorId, actorRole, {
        handoverOtp,
        codCollectedPaise,
        riderName,
        riderPhone,
      });
      res.status(200).json({
        success: true,
        message: `Order advanced to stage ${stage}`,
        data: sanitizeOrderForRole(order as any, actorRole),
      });
    } catch (err) {
      next(err);
    }
  }

  public static async generateLots(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const { targetDate, slot } = req.body || {};
      const lots = await OrderService.generateMerchantLots(targetDate, slot);
      res.status(200).json({
        success: true,
        message: `Generated ${lots.length} merchant pickup lots`,
        data: lots,
      });
    } catch (err) {
      next(err);
    }
  }

  public static async getMerchantLots(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const merchantId = req.user!.merchantId;
      if (!merchantId) {
        res.status(200).json({ success: true, data: [] });
        return;
      }
      const lots = await OrderService.getMerchantLots(merchantId);
      res.status(200).json({ success: true, data: lots });
    } catch (err) {
      next(err);
    }
  }

  public static async updateLotStatus(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const lotId = req.params.lotId as string;
      const { status, notes } = req.body || {};
      const lot = await OrderService.updateLotStatus(lotId, status, notes);
      res.status(200).json({ success: true, data: lot });
    } catch (err) {
      next(err);
    }
  }

  public static async getFieldRun(req: any, res: Response, next: NextFunction): Promise<void> {
    try {
      const token = req.params.token as string;
      const lot = await OrderService.getFieldRunByToken(token);
      res.status(200).json({ success: true, data: lot });
    } catch (err) {
      next(err);
    }
  }

  public static async collectFieldRun(req: any, res: Response, next: NextFunction): Promise<void> {
    try {
      const token = req.params.token as string;
      const lot = await OrderService.markLotCollectedByRunner(token);
      res.status(200).json({
        success: true,
        message: 'Merchant lot marked as collected by runner',
        data: lot,
      });
    } catch (err) {
      next(err);
    }
  }

  public static async inspectReturn(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const id = req.params.id as string;
      const order = await OrderService.inspectReturn(id, req.user!.id, req.body);
      res.status(200).json({
        success: true,
        message: `Return inspected (${order.returnInspectionStatus}) for order ${order.orderNumber}`,
        data: sanitizeOrderForRole(order as any, req.user!.role),
      });
    } catch (err) {
      next(err);
    }
  }
}
