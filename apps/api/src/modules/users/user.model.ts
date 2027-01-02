import mongoose, { Schema, Document, Model } from 'mongoose';
import { tryNormalizeIndianPhone } from '@cartpilot/shared/phone';
import { SUPPORTED_LANGUAGE_CODES, SupportedLanguageCode } from '@cartpilot/shared/languages';

export type UserRole = 'CUSTOMER' | 'MERCHANT' | 'ADMIN' | 'OMS_OPERATOR';
export type UserGender = 'MALE' | 'FEMALE' | 'OTHER' | 'PREFER_NOT_TO_SAY';

export interface INotificationPreferences {
  email: boolean;
  sms: boolean;
  push: boolean;
  inApp: boolean;
}

export interface IUser extends Document {
  _id: mongoose.Types.ObjectId;
  email?: string;
  passwordHash?: string;
  name: string;
  role: UserRole;
  phone?: string;
  avatarUrl?: string;
  dateOfBirth?: Date;
  gender?: UserGender;
  dietaryPreferences: string[];
  pantryStaples: string[];
  notificationPreferences: INotificationPreferences;
  defaultAddressId?: mongoose.Types.ObjectId;
  isActive: boolean;
  refreshTokenHash?: string;
  resetPasswordTokenHash?: string;
  resetPasswordExpires?: Date;
  tokenVersion: number;
  failedLoginAttempts: number;
  lockoutUntil?: Date | null;
  isSuspended: boolean;
  suspensionReason?: string | null;
  isEmailVerified: boolean;
  emailVerificationTokenHash?: string | null;
  emailVerificationExpires?: Date | null;
  emailVerificationAttempts?: number;
  isPhoneVerified: boolean;
  mustChangePassword: boolean;
  isStaff: boolean;
  isMasterAdmin?: boolean;
  isMfaEnforced?: boolean;
  lastMfaVerifiedAt?: Date | null;
  walletBalancePaise: number;
  themePreference?: 'LIGHT' | 'DARK';
  preferredLanguage?: SupportedLanguageCode;
  hasSeenTour?: boolean;
  experienceRating?: number;
  readNotificationIds?: string[];
  dismissedNotificationIds?: string[];
  wishlistProductIds?: mongoose.Types.ObjectId[];
  lastNotificationReadAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const UserSchema = new Schema<IUser>(
  {
    email: {
      type: String,
      required: false,
      lowercase: true,
      trim: true,
    },
    passwordHash: {
      type: String,
      required: false,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    role: {
      type: String,
      enum: ['CUSTOMER', 'MERCHANT', 'ADMIN', 'OMS_OPERATOR'],
      default: 'CUSTOMER',
      required: true,
      index: true,
    },
    phone: {
      type: String,
      trim: true,
    },
    avatarUrl: {
      type: String,
      trim: true,
    },
    dateOfBirth: {
      type: Date,
    },
    gender: {
      type: String,
      enum: ['MALE', 'FEMALE', 'OTHER', 'PREFER_NOT_TO_SAY'],
    },
    dietaryPreferences: {
      type: [String],
      default: [],
    },
    pantryStaples: {
      type: [String],
      default: [],
    },
    notificationPreferences: {
      email: { type: Boolean, default: true },
      sms: { type: Boolean, default: true },
      push: { type: Boolean, default: true },
      inApp: { type: Boolean, default: true },
    },
    defaultAddressId: {
      type: Schema.Types.ObjectId,
      ref: 'Address',
    },
    isActive: {
      type: Boolean,
      default: true,
      required: true,
    },
    refreshTokenHash: {
      type: String,
    },
    resetPasswordTokenHash: {
      type: String,
      index: true,
    },
    resetPasswordExpires: {
      type: Date,
    },
    tokenVersion: {
      type: Number,
      default: 0,
      required: true,
    },
    failedLoginAttempts: {
      type: Number,
      default: 0,
      required: true,
    },
    lockoutUntil: {
      type: Date,
      default: null,
    },
    isSuspended: {
      type: Boolean,
      default: false,
      required: true,
      index: true,
    },
    suspensionReason: {
      type: String,
      default: null,
    },
    isEmailVerified: {
      type: Boolean,
      default: false,
      required: true,
    },
    emailVerificationTokenHash: {
      type: String,
      default: null,
      index: true,
    },
    emailVerificationExpires: {
      type: Date,
      default: null,
    },
    emailVerificationAttempts: {
      type: Number,
      default: 0,
      required: true,
    },
    isPhoneVerified: {
      type: Boolean,
      default: false,
      required: true,
    },
    mustChangePassword: {
      type: Boolean,
      default: false,
      required: true,
    },
    isStaff: {
      type: Boolean,
      default: false,
      required: true,
    },
    isMasterAdmin: {
      type: Boolean,
      default: false,
    },
    isMfaEnforced: {
      type: Boolean,
      default: true,
    },
    lastMfaVerifiedAt: {
      type: Date,
      default: null,
    },
    walletBalancePaise: {
      type: Number,
      default: 0,
      min: 0,
    },
    themePreference: {
      type: String,
      enum: ['LIGHT', 'DARK'],
      default: 'LIGHT',
    },
    preferredLanguage: {
      type: String,
      enum: [...SUPPORTED_LANGUAGE_CODES],
      default: undefined,
    },
    hasSeenTour: {
      type: Boolean,
      default: false,
    },
    experienceRating: {
      type: Number,
      min: 1,
      max: 5,
      default: undefined,
    },
    readNotificationIds: {
      type: [String],
      default: [],
    },
    dismissedNotificationIds: {
      type: [String],
      default: [],
    },
    wishlistProductIds: {
      type: [{ type: Schema.Types.ObjectId, ref: 'Product' }],
      default: [],
    },
    lastNotificationReadAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

// Normalize empty email/phone strings and enforce canonical +91XXXXXXXXXX Indian phone format
UserSchema.pre('validate', function () {
  if (typeof this.email === 'string' && this.email.trim() === '') {
    this.email = undefined;
  }
  if (typeof this.phone === 'string') {
    const trimmed = this.phone.trim();
    if (!trimmed) {
      this.phone = undefined;
    } else {
      const normalized = tryNormalizeIndianPhone(trimmed);
      if (normalized) {
        this.phone = normalized;
      } else if (this.role === 'CUSTOMER') {
        this.invalidate(
          'phone',
          'Please enter a valid 10-digit Indian mobile number (+91XXXXXXXXXX)'
        );
      } else {
        this.phone = trimmed;
      }
    }
  }
});

UserSchema.index(
  { email: 1 },
  {
    unique: true,
    partialFilterExpression: { email: { $type: 'string', $gt: '' } },
  }
);

UserSchema.index(
  { phone: 1 },
  {
    unique: true,
    partialFilterExpression: { role: 'CUSTOMER', phone: { $type: 'string', $gt: '' } },
  }
);

// Do not return passwordHash, refreshTokenHash, or resetPasswordTokenHash in JSON transformations
UserSchema.set('toJSON', {
  transform: (_doc, ret) => {
    delete (ret as unknown as Record<string, unknown>).passwordHash;
    delete (ret as unknown as Record<string, unknown>).refreshTokenHash;
    delete (ret as unknown as Record<string, unknown>).resetPasswordTokenHash;
    return ret;
  },
});

export const UserModel: Model<IUser> =
  mongoose.models.User || mongoose.model<IUser>('User', UserSchema);
