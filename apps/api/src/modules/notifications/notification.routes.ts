import { Router, Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import { requireAuth, AuthenticatedRequest } from '../../common/middleware/auth.js';
import { NotificationModel } from './notification.model.js';
import { realtimeService } from '../realtime/websocket.service.js';

export const notificationRouter = Router();

notificationRouter.use(requireAuth);

notificationRouter.get(
  '/',
  async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = new mongoose.Types.ObjectId(req.user!.userId);
      const list = await NotificationModel.find({ userId, dismissed: false })
        .sort({ createdAt: -1 })
        .limit(50)
        .lean();
      res.status(200).json({ success: true, data: list });
    } catch (err) {
      next(err);
    }
  }
);

notificationRouter.post(
  '/read-all',
  async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = new mongoose.Types.ObjectId(req.user!.userId);
      const unread = await NotificationModel.find({ userId, read: false, dismissed: false })
        .select('notificationId')
        .lean();
      await NotificationModel.updateMany({ userId, read: false }, { $set: { read: true } });
      realtimeService.emitNotificationsRead(
        req.user!.userId,
        unread.map((u) => u.notificationId)
      );
      res.status(200).json({ success: true, message: 'All notifications marked as read' });
    } catch (err) {
      next(err);
    }
  }
);

notificationRouter.post(
  '/:id/read',
  async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = new mongoose.Types.ObjectId(req.user!.userId);
      const id = req.params.id as string;
      const filter = mongoose.Types.ObjectId.isValid(id)
        ? { userId, $or: [{ _id: new mongoose.Types.ObjectId(id) }, { notificationId: id }] }
        : { userId, notificationId: id };

      const updated = await NotificationModel.findOneAndUpdate(
        filter,
        { $set: { read: true } },
        { returnDocument: 'after' }
      );
      if (updated) {
        realtimeService.emitNotificationsRead(req.user!.userId, [updated.notificationId]);
      }
      res.status(200).json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  }
);

notificationRouter.delete(
  '/:id',
  async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = new mongoose.Types.ObjectId(req.user!.userId);
      const id = req.params.id as string;
      const filter = mongoose.Types.ObjectId.isValid(id)
        ? { userId, $or: [{ _id: new mongoose.Types.ObjectId(id) }, { notificationId: id }] }
        : { userId, notificationId: id };

      const updated = await NotificationModel.findOneAndUpdate(
        filter,
        { $set: { dismissed: true, read: true } },
        { returnDocument: 'after' }
      );
      if (updated) {
        realtimeService.emitNotificationsDismissed(req.user!.userId, [updated.notificationId]);
      }
      res.status(200).json({ success: true, message: 'Notification dismissed' });
    } catch (err) {
      next(err);
    }
  }
);
