import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { normalizeIndianPhone, tryNormalizeIndianPhone } from '@cartpilot/shared/phone';
import {
  DEFAULT_LANGUAGE,
  SUPPORTED_LANGUAGE_CODES,
  SupportedLanguageCode,
} from '@cartpilot/shared/languages';
import { UserModel, UserGender, INotificationPreferences } from './user.model.js';
import { realtimeService } from '../realtime/websocket.service.js';
import { SessionModel } from '../auth/session.model.js';
import { AddressModel } from './address.model.js';
import { WalletService } from '../wallet/wallet.service.js';
import {
  NotFoundError,
  BadRequestError,
  UnauthorizedError,
} from '../../common/errors/app-error.js';

export interface UpdateProfileDTO {
  name?: string;
  email?: string;
  phone?: string;
  avatarUrl?: string;
  dateOfBirth?: string | Date;
  gender?: UserGender;
  dietaryPreferences?: string[];
  notificationPreferences?: Partial<INotificationPreferences>;
  themePreference?: 'LIGHT' | 'DARK';
  preferredLanguage?: SupportedLanguageCode;
  hasSeenTour?: boolean;
  experienceRating?: number;
}

export interface UpdatePreferencesDTO {
  preferredLanguage?: SupportedLanguageCode;
  themePreference?: 'LIGHT' | 'DARK';
  dietaryPreferences?: string[];
  notificationPreferences?: Partial<INotificationPreferences>;
}

export class UserService {
  public static async getProfile(userId: string): Promise<any> {
    const userObjectId = new mongoose.Types.ObjectId(userId);
    const user = await UserModel.findById(userObjectId);
    if (!user || !user.isActive || user.isSuspended) {
      throw new NotFoundError('User profile not found');
    }

    let defaultAddress: any = null;
    if (user.defaultAddressId) {
      defaultAddress = await AddressModel.findById(user.defaultAddressId);
    } else {
      defaultAddress = await AddressModel.findOne({ userId: user._id, isDefault: true });
    }

    const emailStr = user.email || '';

    return {
      id: user._id.toString(),
      email: emailStr,
      displayEmail: emailStr,
      hasRealEmail: Boolean(emailStr),
      name: user.name,
      role: user.role,
      phone: user.phone || '',
      hasPhone: Boolean(user.phone && user.phone.trim()),
      avatarUrl: user.avatarUrl || '',
      dateOfBirth: user.dateOfBirth,
      gender: user.gender,
      dietaryPreferences: user.dietaryPreferences || [],
      notificationPreferences: user.notificationPreferences || {
        email: true,
        sms: true,
        push: true,
        inApp: true,
      },
      isEmailVerified: Boolean(user.isEmailVerified && emailStr),
      isPhoneVerified: Boolean(user.isPhoneVerified && user.phone),
      preferredLanguage: user.preferredLanguage ?? null,
      themePreference: user.themePreference || 'LIGHT',
      hasSeenTour: Boolean(user.hasSeenTour),
      experienceRating: user.experienceRating ?? null,
      readNotificationIds: user.readNotificationIds || [],
      dismissedNotificationIds: user.dismissedNotificationIds || [],
      wishlistProductIds: (user.wishlistProductIds || []).map((id) => id.toString()),
      defaultAddress,
      createdAt: user.createdAt,
    };
  }

  public static async updateProfile(userId: string, input: UpdateProfileDTO): Promise<any> {
    const userObjectId = new mongoose.Types.ObjectId(userId);
    const user = await UserModel.findById(userObjectId);
    if (!user || !user.isActive || user.isSuspended) {
      throw new NotFoundError('User profile not found');
    }

    if (input.email !== undefined) {
      const cleanEmail = input.email.trim().toLowerCase();
      if (cleanEmail && !cleanEmail.endsWith('.local')) {
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(cleanEmail)) {
          throw new BadRequestError('Please enter a valid email address');
        }
        if (cleanEmail !== (user.email || '').toLowerCase()) {
          const conflict = await UserModel.findOne({ email: cleanEmail, _id: { $ne: user._id } });
          if (conflict) {
            throw new BadRequestError('This email is already associated with another account');
          }
          user.email = cleanEmail;
          user.isEmailVerified = false;
        }
      }
    }

    if (input.name !== undefined) {
      const trimmed = input.name.trim();
      if (!trimmed) throw new BadRequestError('Name cannot be empty');
      user.name = trimmed;
    }

    if (input.phone !== undefined) {
      const trimmedPhone = input.phone.trim();
      const prevPhone = (user.phone || '').trim();
      if (trimmedPhone) {
        let normalizedPhone: string;
        try {
          normalizedPhone = normalizeIndianPhone(trimmedPhone);
        } catch {
          if (user.role === 'CUSTOMER') {
            throw new BadRequestError('Please enter a valid 10-digit Indian mobile number (+91)');
          }
          normalizedPhone = tryNormalizeIndianPhone(trimmedPhone) || trimmedPhone;
        }
        if (normalizedPhone !== prevPhone) {
          const conflict = await UserModel.findOne(
            user.role === 'CUSTOMER'
              ? { role: 'CUSTOMER', phone: normalizedPhone, _id: { $ne: user._id } }
              : { phone: normalizedPhone, _id: { $ne: user._id } }
          );
          if (conflict) {
            throw new BadRequestError(
              'This phone number is already associated with another account'
            );
          }
          user.phone = normalizedPhone;
          user.isPhoneVerified = false;
        }
      } else {
        user.phone = undefined;
        user.isPhoneVerified = false;
      }
    }

    if (input.avatarUrl !== undefined) {
      user.avatarUrl = input.avatarUrl.trim();
    }

    if (input.dateOfBirth !== undefined) {
      user.dateOfBirth = input.dateOfBirth ? new Date(input.dateOfBirth) : undefined;
    }

    if (input.gender !== undefined) {
      user.gender = input.gender;
    }

    if (input.dietaryPreferences !== undefined) {
      user.dietaryPreferences = input.dietaryPreferences;
    }

    if (input.notificationPreferences !== undefined) {
      user.notificationPreferences = {
        ...user.notificationPreferences,
        ...input.notificationPreferences,
      };
    }

    if (input.hasSeenTour !== undefined) {
      user.hasSeenTour = Boolean(input.hasSeenTour);
    }

    if (input.themePreference !== undefined) {
      user.themePreference = input.themePreference;
    }

    if (input.preferredLanguage !== undefined) {
      user.preferredLanguage = input.preferredLanguage;
    }

    if (input.experienceRating !== undefined) {
      user.experienceRating = Math.max(1, Math.min(5, Math.round(Number(input.experienceRating))));
    }

    await user.save();
    return this.getProfile(userId);
  }

  public static async getPreferences(userId: string): Promise<{
    preferredLanguage: SupportedLanguageCode | null;
    effectiveLanguage: SupportedLanguageCode;
    themePreference: 'LIGHT' | 'DARK';
    notificationPreferences: INotificationPreferences;
    dietaryPreferences: string[];
    supportedLanguages: ReadonlyArray<SupportedLanguageCode>;
  }> {
    const user = await UserModel.findById(new mongoose.Types.ObjectId(userId));
    if (!user || !user.isActive || user.isSuspended) {
      throw new NotFoundError('User profile not found');
    }
    return {
      preferredLanguage: user.preferredLanguage ?? null,
      effectiveLanguage: user.preferredLanguage || DEFAULT_LANGUAGE,
      themePreference: user.themePreference || 'LIGHT',
      notificationPreferences: user.notificationPreferences || {
        email: true,
        sms: true,
        push: true,
        inApp: true,
      },
      dietaryPreferences: user.dietaryPreferences || [],
      supportedLanguages: SUPPORTED_LANGUAGE_CODES,
    };
  }

  public static async updatePreferences(
    userId: string,
    input: UpdatePreferencesDTO
  ): Promise<{
    preferredLanguage: SupportedLanguageCode | null;
    effectiveLanguage: SupportedLanguageCode;
    themePreference: 'LIGHT' | 'DARK';
    notificationPreferences: INotificationPreferences;
    dietaryPreferences: string[];
    supportedLanguages: ReadonlyArray<SupportedLanguageCode>;
  }> {
    const user = await UserModel.findById(new mongoose.Types.ObjectId(userId));
    if (!user || !user.isActive || user.isSuspended) {
      throw new NotFoundError('User profile not found');
    }

    let languageChanged = false;
    if (input.preferredLanguage !== undefined) {
      if (user.preferredLanguage !== input.preferredLanguage) {
        languageChanged = true;
      }
      user.preferredLanguage = input.preferredLanguage;
    }

    if (input.themePreference !== undefined) {
      user.themePreference = input.themePreference;
    }

    if (input.dietaryPreferences !== undefined) {
      user.dietaryPreferences = input.dietaryPreferences;
    }

    if (input.notificationPreferences !== undefined) {
      user.notificationPreferences = {
        ...user.notificationPreferences,
        ...input.notificationPreferences,
      };
    }

    await user.save();

    if (languageChanged && user.preferredLanguage) {
      realtimeService.emitPreferencesUpdated(userId, {
        preferredLanguage: user.preferredLanguage,
        effectiveLanguage: user.preferredLanguage,
      });
    }

    return this.getPreferences(userId);
  }

  public static async changePassword(
    userId: string,
    currentPass: string,
    newPass: string
  ): Promise<void> {
    const userObjectId = new mongoose.Types.ObjectId(userId);
    const user = await UserModel.findById(userObjectId);
    if (!user) {
      throw new NotFoundError('User not found');
    }

    if (!user.passwordHash) {
      throw new BadRequestError('This account does not have a local password configured.');
    }
    const matches = await bcrypt.compare(currentPass, user.passwordHash);
    if (!matches) {
      throw new UnauthorizedError('Current password does not match');
    }

    if (newPass.length < 8) {
      throw new BadRequestError('New password must be at least 8 characters long');
    }

    user.passwordHash = await bcrypt.hash(newPass, 10);
    user.tokenVersion += 1; // Invalidate previous sessions
    await user.save();
    await SessionModel.updateMany({ userId: user._id }, { $set: { isRevoked: true } });
  }

  public static async getWallet(
    userId: string
  ): Promise<{ balancePaise: number; balanceRupees: number; currency: string }> {
    const { wallet } = await WalletService.getOrCreateWallet(userId);
    return {
      balancePaise: wallet.balancePaise,
      balanceRupees: wallet.balancePaise / 100,
      currency: wallet.currency || 'INR',
    };
  }

  public static async markNotificationsRead(
    userId: string,
    notificationIds: string[]
  ): Promise<string[]> {
    const userObjectId = new mongoose.Types.ObjectId(userId);
    const user = await UserModel.findById(userObjectId);
    if (!user) {
      throw new NotFoundError('User profile not found');
    }

    const existing = new Set<string>(user.readNotificationIds || []);
    (notificationIds || []).forEach((id) => {
      if (typeof id === 'string' && id.trim()) {
        existing.add(id.trim());
      }
    });

    user.readNotificationIds = Array.from(existing);
    user.lastNotificationReadAt = new Date();
    await user.save();

    return user.readNotificationIds;
  }

  public static async dismissNotifications(
    userId: string,
    notificationIds: string[]
  ): Promise<string[]> {
    const userObjectId = new mongoose.Types.ObjectId(userId);
    const user = await UserModel.findById(userObjectId);
    if (!user) {
      throw new NotFoundError('User profile not found');
    }

    const existingDismissed = new Set<string>(user.dismissedNotificationIds || []);
    const existingRead = new Set<string>(user.readNotificationIds || []);
    (notificationIds || []).forEach((id) => {
      if (typeof id === 'string' && id.trim()) {
        existingDismissed.add(id.trim());
        existingRead.add(id.trim());
      }
    });

    user.dismissedNotificationIds = Array.from(existingDismissed);
    user.readNotificationIds = Array.from(existingRead);
    user.lastNotificationReadAt = new Date();
    await user.save();

    return user.dismissedNotificationIds;
  }

  public static async getWishlist(userId: string): Promise<string[]> {
    const user = await UserModel.findById(new mongoose.Types.ObjectId(userId))
      .select('wishlistProductIds')
      .lean();
    if (!user) throw new NotFoundError('User not found');
    return (user.wishlistProductIds || []).map((id) => id.toString());
  }

  public static async toggleWishlistProduct(
    userId: string,
    productId: string
  ): Promise<{ wishlistProductIds: string[]; added: boolean }> {
    if (!mongoose.Types.ObjectId.isValid(productId)) {
      throw new BadRequestError('Invalid product ID format');
    }
    const user = await UserModel.findById(new mongoose.Types.ObjectId(userId));
    if (!user) throw new NotFoundError('User not found');

    const current = (user.wishlistProductIds || []).map((id) => id.toString());
    const exists = current.includes(productId);
    const nextIds = exists ? current.filter((id) => id !== productId) : [...current, productId];
    user.wishlistProductIds = nextIds.map((id) => new mongoose.Types.ObjectId(id));
    await user.save();
    return { wishlistProductIds: nextIds, added: !exists };
  }

  public static async syncWishlist(userId: string, productIds: string[]): Promise<string[]> {
    const user = await UserModel.findById(new mongoose.Types.ObjectId(userId));
    if (!user) throw new NotFoundError('User not found');
    const uniqueValid = Array.from(
      new Set(
        (productIds || []).filter(
          (id) => typeof id === 'string' && mongoose.Types.ObjectId.isValid(id)
        )
      )
    );
    user.wishlistProductIds = uniqueValid.map((id) => new mongoose.Types.ObjectId(id));
    await user.save();
    return uniqueValid;
  }
}
