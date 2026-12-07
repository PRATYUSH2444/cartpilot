import { Router } from 'express';
import { requireAuth } from '../../common/middleware/auth.js';
import { UserController } from './user.controller.js';

export const userRouter = Router();

userRouter.get('/profile', requireAuth, UserController.getProfile);
userRouter.put('/profile', requireAuth, UserController.updateProfile);
userRouter.post('/change-password', requireAuth, UserController.changePassword);
userRouter.get('/wallet', requireAuth, UserController.getWallet);
userRouter.post('/wallet/top-up', requireAuth, UserController.topUpWallet);
userRouter.put('/notifications/read', requireAuth, UserController.markNotificationsRead);
userRouter.post('/notifications/read', requireAuth, UserController.markNotificationsRead);
userRouter.put('/notifications/dismiss', requireAuth, UserController.dismissNotifications);
userRouter.post('/notifications/dismiss', requireAuth, UserController.dismissNotifications);
userRouter.get('/wishlist', requireAuth, UserController.getWishlist);
userRouter.post('/wishlist/toggle', requireAuth, UserController.toggleWishlist);
userRouter.put('/wishlist', requireAuth, UserController.syncWishlist);
