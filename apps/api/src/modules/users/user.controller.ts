import { Response, NextFunction } from 'express';
import { AuthenticatedRequest } from '../../common/middleware/auth.js';
import { UserService } from './user.service.js';

export class UserController {
  public static async getProfile(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const profile = await UserService.getProfile(req.user!.userId);
      res.status(200).json({
        success: true,
        data: profile,
      });
    } catch (err) {
      next(err);
    }
  }

  public static async updateProfile(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const updated = await UserService.updateProfile(req.user!.userId, req.body);
      res.status(200).json({
        success: true,
        data: updated,
      });
    } catch (err) {
      next(err);
    }
  }

  public static async changePassword(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const { currentPassword, newPassword } = req.body;
      await UserService.changePassword(req.user!.userId, currentPassword, newPassword);
      res.status(200).json({
        success: true,
        message: 'Password changed successfully. All other sessions invalidated.',
      });
    } catch (err) {
      next(err);
    }
  }

  public static async getWallet(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const wallet = await UserService.getWallet(req.user!.userId);
      res.status(200).json({
        success: true,
        data: wallet,
      });
    } catch (err) {
      next(err);
    }
  }

  public static async markNotificationsRead(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const incoming = req.body.readIds || req.body.notificationIds || [];
      const readList = Array.isArray(incoming) ? incoming : [incoming];
      const updatedIds = await UserService.markNotificationsRead(req.user!.userId, readList);

      // Instantaneous real-time broadcast to all active sessions & devices of this user
      const { realtimeService } = await import('../realtime/websocket.service.js');
      realtimeService.emitNotificationsRead(req.user!.userId, updatedIds);

      res.status(200).json({
        success: true,
        data: {
          readNotificationIds: updatedIds,
        },
      });
    } catch (err) {
      next(err);
    }
  }

  public static async dismissNotifications(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const incoming = req.body.dismissedIds || req.body.notificationIds || [];
      const dismissList = Array.isArray(incoming) ? incoming : [incoming];
      const updatedIds = await UserService.dismissNotifications(req.user!.userId, dismissList);

      // Instantaneous real-time broadcast to all active sessions & devices of this user
      const { realtimeService } = await import('../realtime/websocket.service.js');
      realtimeService.emitNotificationsDismissed(req.user!.userId, updatedIds);

      res.status(200).json({
        success: true,
        data: {
          dismissedNotificationIds: updatedIds,
        },
      });
    } catch (err) {
      next(err);
    }
  }

  public static async getWishlist(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const wishlistProductIds = await UserService.getWishlist(req.user!.userId);
      res.status(200).json({ success: true, data: { wishlistProductIds } });
    } catch (err) {
      next(err);
    }
  }

  public static async toggleWishlist(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const productId = String(req.body?.productId || '');
      const result = await UserService.toggleWishlistProduct(req.user!.userId, productId);
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }

  public static async syncWishlist(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const ids = Array.isArray(req.body?.productIds) ? req.body.productIds : [];
      const wishlistProductIds = await UserService.syncWishlist(req.user!.userId, ids);
      res.status(200).json({ success: true, data: { wishlistProductIds } });
    } catch (err) {
      next(err);
    }
  }

  public static async getPreferences(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const prefs = await UserService.getPreferences(req.user!.userId);
      res.status(200).json({ success: true, data: prefs });
    } catch (err) {
      next(err);
    }
  }

  public static async updatePreferences(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const prefs = await UserService.updatePreferences(req.user!.userId, req.body);
      res.status(200).json({ success: true, data: prefs });
    } catch (err) {
      next(err);
    }
  }
}
