import { Router } from 'express';
import { z } from 'zod';
import { SUPPORTED_LANGUAGE_CODES } from '@cartpilot/shared/languages';
import { requireAuth } from '../../common/middleware/auth.js';
import { validate } from '../../common/middleware/validate.js';
import { UserController } from './user.controller.js';

export const userRouter = Router();
export const meRouter = Router();

const languageSchema = z.enum([...SUPPORTED_LANGUAGE_CODES] as [string, ...string[]]);

const updatePreferencesSchema = z
  .object({
    preferredLanguage: languageSchema.optional(),
    themePreference: z.enum(['LIGHT', 'DARK']).optional(),
    dietaryPreferences: z.array(z.string().trim().max(80)).max(50).optional(),
    notificationPreferences: z
      .object({
        email: z.boolean().optional(),
        sms: z.boolean().optional(),
        push: z.boolean().optional(),
        inApp: z.boolean().optional(),
      })
      .optional(),
  })
  .strict();

meRouter.get('/preferences', requireAuth, UserController.getPreferences);
meRouter.patch(
  '/preferences',
  requireAuth,
  validate(updatePreferencesSchema),
  UserController.updatePreferences
);

const updateProfileSchema = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    email: z.string().trim().email().or(z.literal('')).optional(),
    phone: z.string().trim().max(30).or(z.literal('')).optional(),
    avatarUrl: z.string().trim().max(2000).or(z.literal('')).optional(),
    dateOfBirth: z.string().trim().max(64).or(z.literal('')).optional(),
    gender: z.enum(['MALE', 'FEMALE', 'OTHER', 'PREFER_NOT_TO_SAY']).optional(),
    dietaryPreferences: z.array(z.string().trim().max(80)).max(50).optional(),
    notificationPreferences: z
      .object({
        email: z.boolean().optional(),
        sms: z.boolean().optional(),
        push: z.boolean().optional(),
        inApp: z.boolean().optional(),
      })
      .optional(),
    hasSeenTour: z.boolean().optional(),
    themePreference: z.enum(['LIGHT', 'DARK']).optional(),
    preferredLanguage: languageSchema.optional(),
    experienceRating: z.number().min(1).max(5).optional(),
  })
  .passthrough();

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: z.string().min(8, 'New password must be at least 8 characters').max(128),
});

userRouter.get('/profile', requireAuth, UserController.getProfile);
userRouter.put(
  '/profile',
  requireAuth,
  validate(updateProfileSchema),
  UserController.updateProfile
);
userRouter.post(
  '/change-password',
  requireAuth,
  validate(changePasswordSchema),
  UserController.changePassword
);
userRouter.get('/wallet', requireAuth, UserController.getWallet);
userRouter.put('/notifications/read', requireAuth, UserController.markNotificationsRead);
userRouter.post('/notifications/read', requireAuth, UserController.markNotificationsRead);
userRouter.put('/notifications/dismiss', requireAuth, UserController.dismissNotifications);
userRouter.post('/notifications/dismiss', requireAuth, UserController.dismissNotifications);
userRouter.get('/wishlist', requireAuth, UserController.getWishlist);
userRouter.post('/wishlist/toggle', requireAuth, UserController.toggleWishlist);
userRouter.put('/wishlist', requireAuth, UserController.syncWishlist);
