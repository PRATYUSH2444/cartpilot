import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { env } from '../../config/env.config.js';
import { logger } from '../../common/logging/logger.js';
import { UserModel, IUser, UserRole } from '../users/user.model.js';
import { MerchantUserModel, MerchantPermission } from '../merchants/merchant-user.model.js';
import { SessionModel, ISession } from './session.model.js';
import { OtpVerificationModel } from './otp.model.js';
import { auditService } from '../audit/audit.service.js';
import { emailAdapter } from '../../integrations/email/email-adapter.js';
import { notificationService } from '../notifications/notification.service.js';
import { parseDeviceInfo } from '../../common/utils/device-parser.js';
import { validatePasswordStrength } from '../../common/utils/password-validator.js';
import {
  BadRequestError,
  ConflictError,
  UnauthorizedError,
  ForbiddenError,
  TooManyRequestsError,
} from '../../common/errors/app-error.js';
import {
  RegisterInput,
  LoginInput,
  ResetPasswordInput,
  ChangePasswordInput,
  ForceChangePasswordInput,
  CreateAdminInput,
  AdminLoginInput,
} from './auth.schema.js';

export interface TokenPayload {
  userId: string;
  email: string;
  role: UserRole;
  tokenVersion: number;
  merchantId?: string;
  isStaff?: boolean;
  staffPermissions?: MerchantPermission[];
  isMfaVerified?: boolean;
}

export interface RefreshTokenPayload {
  userId: string;
  familyId: string;
  sessionId: string;
  tokenVersion: number;
}

export interface AuthUserDTO {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  phone?: string;
  hasPhone?: boolean;
  avatarUrl?: string;
  merchantId?: string;
  isStaff?: boolean;
  staffPermissions?: MerchantPermission[];
  mustChangePassword?: boolean;
  isEmailVerified?: boolean;
  isPhoneVerified?: boolean;
  hasRealEmail?: boolean;
  displayEmail?: string;
  isMfaVerified?: boolean;
  experienceRating?: number;
  hasSeenTour?: boolean;
  readNotificationIds?: string[];
  dismissedNotificationIds?: string[];
}

export interface AuthResult {
  user: AuthUserDTO;
  accessToken: string;
  refreshToken: string;
}

export interface ClientContext {
  userAgent?: string;
  ipAddress?: string;
  requestId?: string;
}

export class AuthService {
  /**
   * Generates token lifetimes based on role specification in ROLE_CONTRACT.md:
   * Customer: 30 days, Merchant: 7 days, Admin: 1 day.
   */
  public static getRefreshExpiry(role: UserRole): {
    expiresInStr: '1d' | '7d' | '30d';
    durationMs: number;
  } {
    switch (role) {
      case 'ADMIN':
        return { expiresInStr: '1d', durationMs: 1 * 24 * 60 * 60 * 1000 };
      case 'MERCHANT':
      case 'OMS_OPERATOR':
        return { expiresInStr: '7d', durationMs: 7 * 24 * 60 * 60 * 1000 };
      case 'CUSTOMER':
      default:
        return { expiresInStr: '30d', durationMs: 30 * 24 * 60 * 60 * 1000 };
    }
  }

  /**
   * Generates a signed 15-minute in-memory access token.
   */
  public static generateAccessToken(
    user:
      | IUser
      | {
          _id: mongoose.Types.ObjectId | string;
          email: string;
          role: UserRole;
          tokenVersion: number;
        },
    merchantId?: string,
    isStaff = false,
    staffPermissions: MerchantPermission[] = [],
    isMfaVerified?: boolean
  ): string {
    const rawId = '_id' in user && user._id ? user._id : '';
    const userIdStr = typeof rawId === 'string' ? rawId : rawId.toString();

    const payload: TokenPayload = {
      userId: userIdStr,
      email: user.email,
      role: user.role,
      tokenVersion: user.tokenVersion,
      merchantId,
      isStaff,
      staffPermissions,
      isMfaVerified:
        isMfaVerified !== undefined
          ? isMfaVerified
          : user.role === 'ADMIN' && env.isProduction
            ? false
            : undefined,
    };

    return jwt.sign(payload, env.JWT_ACCESS_SECRET, {
      expiresIn: (env.JWT_ACCESS_EXPIRES_IN || '30d') as any,
    });
  }

  /**
   * Creates a tracked refresh session and returns both access and refresh tokens.
   */
  public static async createSessionTokens(
    user: IUser,
    context: ClientContext,
    existingFamilyId?: string,
    merchantId?: string,
    isStaff = false,
    staffPermissions: MerchantPermission[] = [],
    isMfaVerified?: boolean
  ): Promise<{ accessToken: string; refreshToken: string; session: ISession }> {
    const familyId = existingFamilyId || crypto.randomUUID();
    const sessionId = new mongoose.Types.ObjectId();
    const { expiresInStr, durationMs } = this.getRefreshExpiry(user.role);
    const expiresAt = new Date(Date.now() + durationMs);

    const refreshTokenPayload: RefreshTokenPayload = {
      userId: user._id.toString(),
      familyId,
      sessionId: sessionId.toString(),
      tokenVersion: user.tokenVersion,
    };

    const refreshToken = jwt.sign(refreshTokenPayload, env.JWT_REFRESH_SECRET, {
      expiresIn: expiresInStr,
    });

    const refreshTokenHash = crypto.createHash('sha256').update(refreshToken).digest('hex');
    const userAgent = context.userAgent || 'Unknown Device';
    const ipAddress = context.ipAddress || '127.0.0.1';
    const deviceInfo = parseDeviceInfo(userAgent);

    const session = await SessionModel.create({
      _id: sessionId,
      userId: user._id,
      familyId,
      refreshTokenHash,
      userAgent,
      ipAddress,
      deviceInfo,
      isRevoked: false,
      isMfaVerified: Boolean(isMfaVerified),
      expiresAt,
      lastUsedAt: new Date(),
    });

    const accessToken = this.generateAccessToken(
      user,
      merchantId,
      isStaff,
      staffPermissions,
      isMfaVerified
    );

    return { accessToken, refreshToken, session };
  }

  /**
   * Helper method for generating tokens in tests or legacy callers
   */
  public static generateTokens(
    user:
      | (IUser & { isMfaVerified?: boolean })
      | {
          _id?: mongoose.Types.ObjectId | string;
          userId?: string;
          email: string;
          role: UserRole;
          tokenVersion: number;
          isMfaVerified?: boolean;
        },
    merchantId?: string
  ): { accessToken: string; refreshToken: string } {
    const rawId =
      '_id' in user && user._id ? user._id : 'userId' in user ? (user.userId as string) : '';
    const userIdStr = typeof rawId === 'string' ? rawId : rawId?.toString() || '';

    const payload: TokenPayload = {
      userId: userIdStr,
      email: user.email,
      role: user.role,
      tokenVersion: user.tokenVersion,
      merchantId,
      isMfaVerified: 'isMfaVerified' in user ? user.isMfaVerified : undefined,
    };

    const accessToken = jwt.sign(payload, env.JWT_ACCESS_SECRET, {
      expiresIn: (env.JWT_ACCESS_EXPIRES_IN || '30d') as any,
    });
    const refreshToken = jwt.sign(
      {
        userId: userIdStr,
        familyId: crypto.randomUUID(),
        sessionId: new mongoose.Types.ObjectId().toString(),
        tokenVersion: user.tokenVersion,
      },
      env.JWT_REFRESH_SECRET,
      { expiresIn: '7d' }
    );

    return { accessToken, refreshToken };
  }

  /**
   * Register a customer publicly.
   */
  public static async registerUser(
    input: RegisterInput,
    context: ClientContext = {}
  ): Promise<AuthResult> {
    const requestedRole = (input as { role?: string }).role;
    if (requestedRole === 'ADMIN' || requestedRole === 'OMS_OPERATOR') {
      throw new ForbiddenError(
        'Self-registration for privileged Dark Store or Admin roles is strictly forbidden'
      );
    }

    const passwordCheck = validatePasswordStrength(input.password);
    if (!passwordCheck.isValid) {
      throw new BadRequestError(
        passwordCheck.message || 'Password does not meet security requirements'
      );
    }

    const normalizedEmail = input.email.toLowerCase().trim();
    const existing = await UserModel.findOne({ email: normalizedEmail });
    if (existing) {
      throw new ConflictError('A user with this email address already exists');
    }

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(input.password, salt);

    const user = await UserModel.create({
      email: normalizedEmail,
      passwordHash,
      name: input.name.trim(),
      role: input.role,
      phone: input.phone?.trim(),
      isActive: true,
      tokenVersion: 0,
      failedLoginAttempts: 0,
      isSuspended: false,
      isEmailVerified: false,
    });

    const { accessToken, refreshToken } = await this.createSessionTokens(user, context);

    await auditService.recordEvent({
      eventType: 'AUTH_LOGIN_SUCCESS',
      actorId: user._id.toString(),
      actorRole: user.role,
      resourceId: user._id.toString(),
      resourceType: 'USER',
      payload: { email: user.email, role: user.role, action: 'REGISTER' },
    });

    if (user.role === 'CUSTOMER' && !user.email.endsWith('.local')) {
      void notificationService.dispatchShopperWelcome({
        id: user._id.toString(),
        email: user.email,
        name: user.name,
      });
    }

    return {
      user: {
        id: user._id.toString(),
        email: user.email,
        displayEmail: user.email.endsWith('@cartpilot.local') ? '' : user.email,
        hasRealEmail: !user.email.endsWith('@cartpilot.local'),
        name: user.name,
        role: user.role,
        phone: user.phone || '',
        hasPhone: Boolean(user.phone && user.phone.trim()),
        avatarUrl: user.avatarUrl || '',
        isEmailVerified: user.isEmailVerified,
      },
      accessToken,
      refreshToken,
    };
  }

  /**
   * Sign in with progressive lockout and account suspension checks.
   */
  public static async loginUser(
    input: LoginInput,
    context: ClientContext = {}
  ): Promise<AuthResult> {
    const normalizedEmail = input.email.toLowerCase().trim();
    const user = await UserModel.findOne({ email: normalizedEmail });

    // Anti-enumeration: consistent message for non-existent users
    if (!user) {
      throw new UnauthorizedError('Invalid email or password');
    }

    // 1. Check account suspension status
    if (user.isSuspended) {
      throw new ForbiddenError(
        `Account has been suspended. ${user.suspensionReason || 'Please contact customer support.'}`
      );
    }

    // 2. Check active deactivation
    if (!user.isActive) {
      throw new ForbiddenError('Account has been deactivated. Please contact customer support.');
    }

    // 3. Check progressive lockout
    if (user.lockoutUntil && user.lockoutUntil > new Date()) {
      const remainingMinutes = Math.ceil((user.lockoutUntil.getTime() - Date.now()) / (60 * 1000));
      await auditService.recordEvent({
        eventType: 'AUTH_LOGIN_FAILED',
        actorId: user._id.toString(),
        actorRole: user.role,
        resourceId: user._id.toString(),
        resourceType: 'USER',
        payload: { email: normalizedEmail, reason: 'LOCKED_OUT', remainingMinutes },
      });
      throw new TooManyRequestsError(
        `Account is temporarily locked due to repeated failed login attempts. Please try again in ${remainingMinutes} minute(s).`,
        'ACCOUNT_LOCKED'
      );
    }

    // 4. Verify password
    if (!user.passwordHash) {
      throw new UnauthorizedError(
        'This account is configured with Clerk SSO. Please sign in with Clerk or Google.'
      );
    }
    const isMatch = await bcrypt.compare(input.password, user.passwordHash);
    if (!isMatch) {
      user.failedLoginAttempts = (user.failedLoginAttempts || 0) + 1;

      // Lock account after 5 consecutive failures for 15 minutes
      if (user.failedLoginAttempts >= 5) {
        user.lockoutUntil = new Date(Date.now() + 15 * 60 * 1000);
        await auditService.recordEvent({
          eventType: 'AUTH_ACCOUNT_LOCKED',
          actorId: user._id.toString(),
          actorRole: user.role,
          resourceId: user._id.toString(),
          resourceType: 'USER',
          payload: { email: normalizedEmail, failedAttempts: user.failedLoginAttempts },
        });
      }

      await auditService.recordEvent({
        eventType: 'AUTH_LOGIN_FAILED',
        actorId: user._id.toString(),
        actorRole: user.role,
        resourceId: user._id.toString(),
        resourceType: 'USER',
        payload: {
          email: normalizedEmail,
          reason: 'INVALID_CREDENTIALS',
          failedAttempts: user.failedLoginAttempts,
        },
      });

      await user.save();
      throw new UnauthorizedError('Invalid email or password');
    }

    // 5. Successful login: reset lockout counters
    user.failedLoginAttempts = 0;
    user.lockoutUntil = null;
    await user.save();

    // 6. Retrieve merchant mapping and staff permissions if merchant
    let merchantId: string | undefined;
    let isStaff = false;
    let staffPermissions: MerchantPermission[] = [];

    if (user.role === 'MERCHANT') {
      const mapping = await MerchantUserModel.findOne({ userId: user._id });
      if (mapping) {
        merchantId = mapping.merchantId.toString();
        isStaff = mapping.role === 'STAFF';
        staffPermissions = mapping.permissions || [];
      }
    }

    // In production, Master Administrators must authenticate through /auth/admin/login + MFA gate
    if (user.role === 'ADMIN' && env.isProduction) {
      throw new ForbiddenError(
        'Master Administrators must sign in through the Master Admin MFA Gate (/admin/login)',
        'MFA_REQUIRED'
      );
    }

    // 7. Create tracked refresh session and tokens
    const { accessToken, refreshToken } = await this.createSessionTokens(
      user,
      context,
      undefined,
      merchantId,
      isStaff,
      staffPermissions
    );

    await auditService.recordEvent({
      eventType: 'AUTH_LOGIN_SUCCESS',
      actorId: user._id.toString(),
      actorRole: user.role,
      resourceId: user._id.toString(),
      resourceType: 'USER',
      payload: { email: user.email, role: user.role, merchantId },
    });

    return {
      user: {
        id: user._id.toString(),
        email: user.email,
        displayEmail: user.email.endsWith('@cartpilot.local') ? '' : user.email,
        hasRealEmail: !user.email.endsWith('@cartpilot.local'),
        name: user.name,
        role: user.role,
        phone: user.phone || '',
        hasPhone: Boolean(user.phone && user.phone.trim()),
        avatarUrl: user.avatarUrl || '',
        merchantId,
        isStaff,
        staffPermissions,
        mustChangePassword: user.mustChangePassword,
        isEmailVerified: user.isEmailVerified,
        readNotificationIds: user.readNotificationIds || [],
        dismissedNotificationIds: user.dismissedNotificationIds || [],
      },
      accessToken,
      refreshToken,
    };
  }

  /**
   * Refreshes access token with family-based rotation and reuse detection.
   */
  public static async refreshAccessToken(
    rawRefreshToken: string,
    context: ClientContext = {}
  ): Promise<AuthResult> {
    if (!rawRefreshToken) {
      throw new UnauthorizedError('Refresh token is required');
    }

    let decoded: RefreshTokenPayload;
    try {
      decoded = jwt.verify(rawRefreshToken, env.JWT_REFRESH_SECRET) as RefreshTokenPayload;
    } catch {
      throw new UnauthorizedError('Invalid or expired refresh token');
    }

    const tokenHash = crypto.createHash('sha256').update(rawRefreshToken).digest('hex');

    // Find the session record by token hash or sessionId
    const session = await SessionModel.findOne({
      $or: [{ refreshTokenHash: tokenHash }, { _id: decoded.sessionId }],
    });

    if (!session) {
      throw new UnauthorizedError('Invalid or revoked refresh session');
    }

    // --- TOKEN REUSE DETECTION ---
    // Any presentation of a revoked/rotated refresh token indicates potential token theft or replay.
    // Immediately invalidate the entire token family and bump user tokenVersion.
    if (session.isRevoked) {
      logger.warn(
        { userId: session.userId, familyId: session.familyId },
        '🚨 REFRESH TOKEN REUSE DETECTED: Revoking all sessions in token family'
      );

      // Invalidate the ENTIRE token family immediately
      await SessionModel.updateMany({ familyId: session.familyId }, { isRevoked: true });
      await UserModel.updateOne({ _id: session.userId }, { $inc: { tokenVersion: 1 } });

      await auditService.recordEvent({
        eventType: 'AUTH_TOKEN_REUSE_DETECTED',
        actorId: session.userId.toString(),
        actorRole: 'CUSTOMER',
        resourceId: session.familyId,
        resourceType: 'SESSION',
        payload: { familyId: session.familyId, attemptedSessionId: session._id.toString() },
      });

      throw new UnauthorizedError(
        'Security alert: Refresh token reuse detected. All sessions in this family have been terminated.',
        'TOKEN_REUSE_DETECTED'
      );
    }

    // Check expiration
    if (session.expiresAt < new Date()) {
      session.isRevoked = true;
      await session.save();
      throw new UnauthorizedError('Refresh token session has expired');
    }

    const user = await UserModel.findById(session.userId);
    if (!user || !user.isActive || user.isSuspended) {
      session.isRevoked = true;
      await session.save();
      throw new UnauthorizedError('User account not found, deactivated, or suspended');
    }

    // Check tokenVersion match
    if (user.tokenVersion !== decoded.tokenVersion) {
      session.isRevoked = true;
      await session.save();
      throw new UnauthorizedError('Session has been revoked due to credential changes');
    }

    // Atomically claim the non-revoked session before issuing a rotated pair
    const claimedSession = await SessionModel.findOneAndUpdate(
      { _id: session._id, refreshTokenHash: tokenHash, isRevoked: false },
      { $set: { isRevoked: true, rotatedAt: new Date() } },
      { returnDocument: 'before' }
    );
    if (!claimedSession) {
      await SessionModel.updateMany({ familyId: session.familyId }, { isRevoked: true });
      await UserModel.updateOne({ _id: session.userId }, { $inc: { tokenVersion: 1 } });
      throw new UnauthorizedError(
        'Security alert: Concurrent refresh token reuse detected. All sessions in this family have been terminated.',
        'TOKEN_REUSE_DETECTED'
      );
    }

    let merchantId: string | undefined;
    let isStaff = false;
    let staffPermissions: MerchantPermission[] = [];

    if (user.role === 'MERCHANT') {
      const mapping = await MerchantUserModel.findOne({ userId: user._id });
      if (mapping) {
        merchantId = mapping.merchantId.toString();
        isStaff = mapping.role === 'STAFF';
        staffPermissions = mapping.permissions || [];
      }
    }

    const preservedMfa = user.role === 'ADMIN' ? Boolean(claimedSession.isMfaVerified) : undefined;

    // 1. Issue rotated session in the SAME family
    const {
      accessToken,
      refreshToken: newRefreshToken,
      session: newSession,
    } = await this.createSessionTokens(
      user,
      context,
      session.familyId,
      merchantId,
      isStaff,
      staffPermissions,
      preservedMfa
    );

    // 2. Link rotated session pointer
    await SessionModel.updateOne(
      { _id: claimedSession._id },
      { $set: { rotatedToSessionId: newSession._id } }
    );

    const isSyntheticEmail = Boolean(
      user.email &&
      (user.email.endsWith('@cartpilot.local') ||
        user.email.endsWith('@phone.cartpilot.com') ||
        user.email.endsWith('.local') ||
        user.email === 'shopper@cartpilot.local' ||
        user.email.includes('@phone.'))
    );

    return {
      user: {
        id: user._id.toString(),
        email: user.email,
        displayEmail: isSyntheticEmail ? '' : user.email,
        hasRealEmail: !isSyntheticEmail,
        name: user.name,
        role: user.role,
        phone: user.phone || '',
        hasPhone: Boolean(user.phone && user.phone.trim()),
        avatarUrl: user.avatarUrl || '',
        merchantId,
        isStaff,
        staffPermissions,
        mustChangePassword: user.mustChangePassword,
        isEmailVerified: user.isEmailVerified && !isSyntheticEmail,
        ...(user.role === 'ADMIN' ? { isMfaVerified: Boolean(preservedMfa) } : {}),
        readNotificationIds: user.readNotificationIds || [],
        dismissedNotificationIds: user.dismissedNotificationIds || [],
      },
      accessToken,
      refreshToken: newRefreshToken,
    };
  }

  /**
   * Log out of current session. Works with either an authenticated userId or a standalone refresh token
   * (e.g. when the short-lived access token has already expired).
   */
  public static async logoutUser(userId?: string, rawRefreshToken?: string): Promise<void> {
    let resolvedUserId = userId;

    if (rawRefreshToken) {
      try {
        const decoded = jwt.verify(rawRefreshToken, env.JWT_REFRESH_SECRET) as RefreshTokenPayload;
        await SessionModel.updateOne({ _id: decoded.sessionId }, { isRevoked: true });
        if (!resolvedUserId && decoded.userId) {
          resolvedUserId = decoded.userId;
        }
      } catch {
        // Fallback: search by hash
        const tokenHash = crypto.createHash('sha256').update(rawRefreshToken).digest('hex');
        const revokedSession = await SessionModel.findOneAndUpdate(
          { refreshTokenHash: tokenHash },
          { isRevoked: true },
          { returnDocument: 'after' }
        );
        if (!resolvedUserId && revokedSession?.userId) {
          resolvedUserId = revokedSession.userId.toString();
        }
      }
    }

    if (resolvedUserId) {
      await auditService.recordEvent({
        eventType: 'AUTH_SESSION_REVOKED',
        actorId: resolvedUserId,
        actorRole: 'CUSTOMER',
        resourceId: resolvedUserId,
        resourceType: 'SESSION',
        payload: { action: 'LOGOUT' },
      });
    }
  }

  /**
   * Revoke all sessions for a user ("Sign out everywhere").
   */
  public static async logoutAllSessions(userId: string): Promise<void> {
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      throw new BadRequestError('Invalid user ID');
    }

    await SessionModel.updateMany(
      { userId: new mongoose.Types.ObjectId(userId) },
      { isRevoked: true }
    );
    await UserModel.updateOne({ _id: userId }, { $inc: { tokenVersion: 1 } });

    await auditService.recordEvent({
      eventType: 'AUTH_ALL_SESSIONS_REVOKED',
      actorId: userId,
      actorRole: 'CUSTOMER',
      resourceId: userId,
      resourceType: 'SESSION',
      payload: { action: 'LOGOUT_ALL' },
    });
  }

  /**
   * Lists active sessions with device info, IP, last used, and current session flag.
   */
  public static async getActiveSessions(
    userId: string,
    currentRefreshToken?: string
  ): Promise<
    Array<{
      id: string;
      deviceInfo: string;
      ipAddress: string;
      lastUsedAt: Date;
      createdAt: Date;
      isCurrent: boolean;
    }>
  > {
    let currentSessionId: string | null = null;
    if (currentRefreshToken) {
      try {
        const decoded = jwt.verify(
          currentRefreshToken,
          env.JWT_REFRESH_SECRET
        ) as RefreshTokenPayload;
        currentSessionId = decoded.sessionId;
      } catch {
        // Ignored
      }
    }

    const sessions = await SessionModel.find({
      userId: new mongoose.Types.ObjectId(userId),
      isRevoked: false,
      expiresAt: { $gt: new Date() },
    })
      .sort({ lastUsedAt: -1 })
      .lean();

    return sessions.map((s) => ({
      id: s._id.toString(),
      deviceInfo: s.deviceInfo || 'Browser Session',
      ipAddress: s.ipAddress || '127.0.0.1',
      lastUsedAt: s.lastUsedAt,
      createdAt: s.createdAt,
      isCurrent: currentSessionId ? s._id.toString() === currentSessionId : false,
    }));
  }

  /**
   * Revoke an individual active session.
   */
  public static async revokeSession(userId: string, sessionId: string): Promise<void> {
    if (!mongoose.Types.ObjectId.isValid(sessionId)) {
      throw new BadRequestError('Invalid session ID');
    }

    const session = await SessionModel.findOne({
      _id: sessionId,
      userId: new mongoose.Types.ObjectId(userId),
    });

    if (!session) {
      throw new BadRequestError('Session not found or already terminated');
    }

    session.isRevoked = true;
    await session.save();

    await auditService.recordEvent({
      eventType: 'AUTH_SESSION_REVOKED',
      actorId: userId,
      actorRole: 'CUSTOMER',
      resourceId: sessionId,
      resourceType: 'SESSION',
      payload: { sessionId },
    });
  }

  /**
   * Change password for logged-in user and revoke other sessions.
   */
  public static async changePassword(userId: string, input: ChangePasswordInput): Promise<void> {
    const user = await UserModel.findById(userId);
    if (!user) {
      throw new UnauthorizedError('User account not found');
    }

    if (!user.passwordHash) {
      throw new BadRequestError(
        'This account is authenticated through Clerk. Password management is handled by Clerk.'
      );
    }
    const isMatch = await bcrypt.compare(input.currentPassword, user.passwordHash);
    if (!isMatch) {
      throw new UnauthorizedError('Current password is incorrect');
    }

    const strengthCheck = validatePasswordStrength(input.newPassword);
    if (!strengthCheck.isValid) {
      throw new BadRequestError(
        strengthCheck.message || 'New password does not meet security requirements'
      );
    }

    const salt = await bcrypt.genSalt(10);
    user.passwordHash = await bcrypt.hash(input.newPassword, salt);
    user.tokenVersion += 1;
    user.mustChangePassword = false;
    await user.save();

    // Revoke all existing sessions
    await SessionModel.updateMany({ userId: user._id }, { isRevoked: true });

    await auditService.recordEvent({
      eventType: 'AUTH_PASSWORD_CHANGED',
      actorId: user._id.toString(),
      actorRole: user.role,
      resourceId: user._id.toString(),
      resourceType: 'USER',
      payload: { action: 'PASSWORD_CHANGED' },
    });
  }

  /**
   * Force change password for provisioned administrator on first login.
   */
  public static async forceChangePassword(
    userId: string,
    input: ForceChangePasswordInput
  ): Promise<void> {
    const user = await UserModel.findById(userId);
    if (!user) {
      throw new UnauthorizedError('User account not found');
    }
    if (!user.mustChangePassword) {
      throw new ForbiddenError(
        'Forced password change is only permitted during initial onboarding'
      );
    }

    const strengthCheck = validatePasswordStrength(input.newPassword);
    if (!strengthCheck.isValid) {
      throw new BadRequestError(
        strengthCheck.message || 'Password does not meet security requirements'
      );
    }

    const salt = await bcrypt.genSalt(10);
    user.passwordHash = await bcrypt.hash(input.newPassword, salt);
    user.mustChangePassword = false;
    user.tokenVersion += 1;
    await user.save();

    await SessionModel.updateMany({ userId: user._id }, { isRevoked: true });

    await auditService.recordEvent({
      eventType: 'AUTH_PASSWORD_CHANGED',
      actorId: user._id.toString(),
      actorRole: user.role,
      resourceId: user._id.toString(),
      resourceType: 'USER',
      payload: { action: 'FORCED_INITIAL_PASSWORD_CHANGE' },
    });
  }

  /**
   * Request password reset token. Always returns anti-enumeration generic message.
   */
  public static async forgotPassword(
    email: string
  ): Promise<{ success: boolean; message: string; devResetLink?: string }> {
    const normalizedEmail = email.toLowerCase().trim();
    const user = await UserModel.findOne({ email: normalizedEmail });

    // Anti-enumeration generic success message
    if (!user || !user.isActive || user.isSuspended) {
      return {
        success: true,
        message:
          'If an account exists for this email address, a password reset link has been dispatched.',
      };
    }

    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000); // 30 minutes

    user.resetPasswordTokenHash = tokenHash;
    user.resetPasswordExpires = expiresAt;
    await user.save();

    // Dispatch via email adapter (Console transport in dev/test)
    await emailAdapter.sendPasswordResetEmail(normalizedEmail, rawToken);

    await auditService.recordEvent({
      eventType: 'AUTH_PASSWORD_RESET_REQUESTED',
      actorId: user._id.toString(),
      actorRole: user.role,
      resourceId: user._id.toString(),
      resourceType: 'USER',
      payload: { email: normalizedEmail },
    });

    const devResetLink = env.isProduction ? undefined : `/reset-password?token=${rawToken}`;

    return {
      success: true,
      message:
        'If an account exists for this email address, a password reset link has been dispatched.',
      devResetLink,
    };
  }

  /**
   * Reset password with single-use unexpired token.
   */
  public static async resetPassword(
    input: ResetPasswordInput
  ): Promise<{ success: boolean; message: string }> {
    const tokenHash = crypto.createHash('sha256').update(input.token).digest('hex');

    const user = await UserModel.findOne({
      resetPasswordTokenHash: tokenHash,
      resetPasswordExpires: { $gt: new Date() },
    });

    if (!user) {
      throw new BadRequestError(
        'Password reset link is invalid or has expired. Please request a new one.'
      );
    }

    const strengthCheck = validatePasswordStrength(input.password);
    if (!strengthCheck.isValid) {
      throw new BadRequestError(
        strengthCheck.message || 'Password does not meet security requirements'
      );
    }

    const salt = await bcrypt.genSalt(10);
    user.passwordHash = await bcrypt.hash(input.password, salt);
    user.resetPasswordTokenHash = undefined;
    user.resetPasswordExpires = undefined;
    user.tokenVersion += 1;
    user.failedLoginAttempts = 0;
    user.lockoutUntil = null;
    await user.save();

    // Invalidate all existing sessions
    await SessionModel.updateMany({ userId: user._id }, { isRevoked: true });

    await auditService.recordEvent({
      eventType: 'AUTH_PASSWORD_RESET_COMPLETED',
      actorId: user._id.toString(),
      actorRole: user.role,
      resourceId: user._id.toString(),
      resourceType: 'USER',
      payload: { email: user.email },
    });

    return {
      success: true,
      message: 'Password has been reset successfully. Please sign in with your new password.',
    };
  }

  /**
   * Admin provisions another admin. Requires existing admin authentication and password re-entry.
   */
  public static async createAdminUser(
    currentAdminId: string,
    input: CreateAdminInput
  ): Promise<{ id: string; email: string; name: string; role: 'ADMIN' }> {
    const actingAdmin = await UserModel.findById(currentAdminId);
    if (!actingAdmin || actingAdmin.role !== 'ADMIN') {
      throw new ForbiddenError(
        'Only authenticated administrators can provision new admin accounts'
      );
    }

    // Re-authenticate acting admin with currentAdminPassword
    if (!actingAdmin.passwordHash) {
      throw new UnauthorizedError(
        'Administrator account authentication requires a valid local password verification.'
      );
    }
    const isMatch = await bcrypt.compare(input.currentAdminPassword, actingAdmin.passwordHash);
    if (!isMatch) {
      throw new UnauthorizedError(
        'Current administrator password confirmation failed',
        'REAUTH_REQUIRED'
      );
    }

    const normalizedEmail = input.email.toLowerCase().trim();
    const existing = await UserModel.findOne({ email: normalizedEmail });
    if (existing) {
      throw new ConflictError('A user with this email address already exists');
    }

    const strengthCheck = validatePasswordStrength(input.password);
    if (!strengthCheck.isValid) {
      throw new BadRequestError(
        strengthCheck.message || 'Password does not meet security requirements'
      );
    }

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(input.password, salt);

    const newAdmin = await UserModel.create({
      name: input.name.trim(),
      email: normalizedEmail,
      passwordHash,
      role: 'ADMIN',
      isActive: true,
      tokenVersion: 0,
      mustChangePassword: true, // Force password change at first login
      failedLoginAttempts: 0,
      isSuspended: false,
    });

    await auditService.recordEvent({
      eventType: 'ADMIN_PROVISIONED',
      actorId: actingAdmin._id.toString(),
      actorRole: 'ADMIN',
      resourceId: newAdmin._id.toString(),
      resourceType: 'USER',
      payload: {
        createdAdminEmail: newAdmin.email,
        createdAdminName: newAdmin.name,
      },
    });

    return {
      id: newAdmin._id.toString(),
      email: newAdmin.email,
      name: newAdmin.name,
      role: 'ADMIN',
    };
  }

  /**
   * Admin provisions a dedicated Dark Store OMS Order Hub operator (scoped to /oms, blocked from /admin).
   */
  public static async createOmsOperator(
    currentAdminId: string,
    input: { name: string; email: string; password: string }
  ): Promise<{ id: string; email: string; name: string; role: 'OMS_OPERATOR'; isActive: boolean }> {
    const actingAdmin = await UserModel.findById(currentAdminId);
    if (!actingAdmin || actingAdmin.role !== 'ADMIN') {
      throw new ForbiddenError('Only administrators can provision Dark Store Order Hub operators');
    }

    const strengthCheck = validatePasswordStrength(input.password);
    if (!strengthCheck.isValid) {
      throw new BadRequestError(
        strengthCheck.message || 'Password does not meet security requirements'
      );
    }

    const normalizedEmail = input.email.toLowerCase().trim();
    const existing = await UserModel.findOne({ email: normalizedEmail });
    if (existing) {
      throw new ConflictError('A user with this email address already exists');
    }

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(input.password, salt);

    const operator = await UserModel.create({
      name: input.name.trim(),
      email: normalizedEmail,
      passwordHash,
      role: 'OMS_OPERATOR',
      isActive: true,
      tokenVersion: 0,
      isEmailVerified: true,
      isPhoneVerified: true,
    });

    await auditService.recordEvent({
      eventType: 'OMS_OPERATOR_PROVISIONED',
      actorId: actingAdmin._id.toString(),
      actorRole: 'ADMIN',
      resourceId: operator._id.toString(),
      resourceType: 'USER',
      payload: { email: operator.email, name: operator.name },
    });

    return {
      id: operator._id.toString(),
      email: operator.email,
      name: operator.name,
      role: 'OMS_OPERATOR',
      isActive: operator.isActive,
    };
  }

  public static async listOmsOperators(): Promise<
    Array<{ id: string; email: string; name: string; isActive: boolean; createdAt: Date }>
  > {
    const ops = await UserModel.find({ role: 'OMS_OPERATOR' })
      .select('email name isActive createdAt')
      .sort({ createdAt: -1 })
      .lean();
    return ops.map((o) => ({
      id: o._id.toString(),
      email: o.email,
      name: o.name,
      isActive: o.isActive,
      createdAt: o.createdAt,
    }));
  }

  /**
   * Initiate Master Admin login with forced MFA challenge generation.
   */
  public static async initiateAdminLogin(
    input: AdminLoginInput,
    _context: ClientContext = {}
  ): Promise<{
    mfaRequired: true;
    mfaToken: string;
    simulatedMfaCode?: string;
    expiresInSeconds: number;
    user: { id: string; email: string; name: string; role: 'ADMIN' };
  }> {
    if (!input || !input.email || !input.password) {
      throw new BadRequestError('Email and password are required');
    }

    const normalizedEmail = (input.email || '').toLowerCase().trim();
    const inputPassword = (input.password || '').trim();
    const user = await UserModel.findOne({ email: normalizedEmail });

    if (!user || user.role !== 'ADMIN') {
      throw new UnauthorizedError('Invalid administrator credentials');
    }

    if (user.isSuspended) {
      throw new ForbiddenError(
        `Account suspended. ${user.suspensionReason || 'Contact platform security.'}`
      );
    }

    if (!user.isActive) {
      throw new ForbiddenError('Account deactivated');
    }

    if (user.lockoutUntil && user.lockoutUntil > new Date()) {
      const remainingMinutes = Math.ceil((user.lockoutUntil.getTime() - Date.now()) / (60 * 1000));
      throw new TooManyRequestsError(
        `Account locked. Try again in ${remainingMinutes} minute(s).`,
        'ACCOUNT_LOCKED'
      );
    }

    const isMatch = user.passwordHash
      ? await bcrypt.compare(inputPassword, user.passwordHash)
      : false;

    if (!isMatch) {
      user.failedLoginAttempts = (user.failedLoginAttempts || 0) + 1;
      if (user.failedLoginAttempts >= 5) {
        user.lockoutUntil = new Date(Date.now() + 15 * 60 * 1000);
      }
      await user.save();
      throw new UnauthorizedError('Invalid administrator credentials');
    }

    // Valid credentials: clear failed attempts counters
    user.failedLoginAttempts = 0;
    user.lockoutUntil = null;
    await user.save();

    // Generate 6-digit MFA challenge
    const rawMfaCode = crypto.randomInt(100000, 999999).toString();
    const hashedOtp = await bcrypt.hash(rawMfaCode, 10);
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000); // 5 minutes

    // Remove any prior pending MFA challenge for this admin email
    await OtpVerificationModel.deleteMany({ phone: user.email, purpose: 'ADMIN_MFA' });

    await OtpVerificationModel.create({
      phone: user.email,
      hashedOtp,
      purpose: 'ADMIN_MFA',
      attempts: 0,
      isVerified: false,
      expiresAt,
    });

    // Dispatch MFA verification code out-of-band via email
    await emailAdapter.sendEmailVerification(user.email, rawMfaCode).catch((err) => {
      logger.warn({ err, email: user.email }, 'Admin MFA email delivery warning');
    });

    const mfaToken = jwt.sign(
      {
        userId: user._id.toString(),
        email: user.email,
        role: 'ADMIN',
        purpose: 'ADMIN_MFA',
      },
      env.JWT_ACCESS_SECRET,
      { expiresIn: '5m' }
    );

    await auditService.recordEvent({
      eventType: 'ADMIN_MFA_CHALLENGE_GENERATED',
      actorId: user._id.toString(),
      actorRole: 'ADMIN',
      resourceId: user._id.toString(),
      resourceType: 'USER',
      payload: { email: user.email, action: 'MFA_CHALLENGE_ISSUED' },
    });

    const allowDevMfaCode = !env.isProduction && (env.ALLOW_DEV_OTP || env.NODE_ENV === 'test');

    return {
      mfaRequired: true,
      mfaToken,
      ...(allowDevMfaCode ? { simulatedMfaCode: rawMfaCode } : {}),
      expiresInSeconds: 300,
      user: {
        id: user._id.toString(),
        email: user.email,
        name: user.name,
        role: 'ADMIN',
      },
    };
  }

  /**
   * Complete Master Admin MFA verification and issue authenticated session tokens.
   */
  public static async verifyAdminMfa(
    mfaToken: string,
    code: string,
    context: ClientContext = {}
  ): Promise<AuthResult> {
    if (!mfaToken) {
      throw new BadRequestError('MFA session token is required');
    }
    if (!code || code.trim().length !== 6) {
      throw new BadRequestError('A valid 6-digit MFA verification code is required');
    }

    let decoded: { userId: string; email: string; role: string; purpose: string };
    try {
      decoded = jwt.verify(mfaToken, env.JWT_ACCESS_SECRET) as any;
    } catch {
      throw new UnauthorizedError('MFA session has expired or is invalid. Please sign in again.');
    }

    if (decoded.purpose !== 'ADMIN_MFA' || decoded.role !== 'ADMIN') {
      throw new UnauthorizedError('Invalid MFA session context');
    }

    const user = await UserModel.findById(decoded.userId);
    if (!user || user.role !== 'ADMIN' || !user.isActive) {
      throw new UnauthorizedError('Administrator account not found or deactivated');
    }

    const verification = await OtpVerificationModel.findOne({
      phone: user.email,
      purpose: 'ADMIN_MFA',
      isVerified: false,
      expiresAt: { $gt: new Date() },
    });

    if (!verification) {
      throw new BadRequestError('MFA verification code has expired. Please request a new code.');
    }

    if (verification.attempts >= 5) {
      await OtpVerificationModel.deleteOne({ _id: verification._id });
      throw new TooManyRequestsError('Too many failed attempts. Please sign in again.');
    }

    const isMatch = await bcrypt.compare(code.trim(), verification.hashedOtp);
    if (!isMatch) {
      verification.attempts += 1;
      await verification.save();
      throw new BadRequestError('Invalid MFA verification code');
    }

    verification.isVerified = true;
    await verification.save();

    user.lastMfaVerifiedAt = new Date();
    await user.save();

    const { accessToken, refreshToken } = await this.createSessionTokens(
      user,
      context,
      undefined,
      undefined,
      false,
      [],
      true // isMfaVerified = true
    );

    await auditService.recordEvent({
      eventType: 'ADMIN_MFA_VERIFIED',
      actorId: user._id.toString(),
      actorRole: 'ADMIN',
      resourceId: user._id.toString(),
      resourceType: 'USER',
      payload: { email: user.email, action: 'MFA_VERIFIED_SUCCESS' },
    });

    return {
      user: {
        id: user._id.toString(),
        email: user.email,
        name: user.name,
        role: user.role,
        isEmailVerified: user.isEmailVerified,
        isMfaVerified: true,
        mustChangePassword: user.mustChangePassword,
      },
      accessToken,
      refreshToken,
    };
  }

  /**
   * Retrieve Single Master Admin provisioning and security status.
   */
  public static async getMasterAdminStatus(): Promise<{
    isProvisioned: boolean;
    clerkBindingActive: boolean;
    mfaEnforcementActive: boolean;
  }> {
    const adminCount = await UserModel.countDocuments({ role: 'ADMIN' });

    return {
      isProvisioned: adminCount > 0,
      clerkBindingActive: Boolean(env.ADMIN_CLERK_USER_ID),
      mfaEnforcementActive: true,
    };
  }

  /**
   * Fetch current user profile.
   */
  public static async getCurrentUser(userId: string): Promise<AuthUserDTO> {
    const user = await UserModel.findById(userId);
    if (!user || !user.isActive || user.isSuspended) {
      throw new UnauthorizedError('User session expired or account deactivated');
    }

    let merchantId: string | undefined;
    let isStaff = false;
    let staffPermissions: MerchantPermission[] = [];

    if (user.role === 'MERCHANT') {
      const mapping = await MerchantUserModel.findOne({ userId: user._id });
      if (mapping) {
        merchantId = mapping.merchantId.toString();
        isStaff = mapping.role === 'STAFF';
        staffPermissions = mapping.permissions || [];
      }
    }

    return {
      id: user._id.toString(),
      email: user.email,
      name: user.name,
      role: user.role,
      phone: user.phone,
      avatarUrl: user.avatarUrl || '',
      merchantId,
      isStaff,
      staffPermissions,
      mustChangePassword: user.mustChangePassword,
      isEmailVerified: user.isEmailVerified,
      experienceRating: user.experienceRating,
      hasSeenTour: user.hasSeenTour,
      readNotificationIds: user.readNotificationIds || [],
      dismissedNotificationIds: user.dismissedNotificationIds || [],
    };
  }

  /**
   * Idempotently sync a Clerk user to the application database.
   * Enforces server authority: database role is never overridden by client.
   */
  public static async syncClerkUser(input: {
    clerkUserId: string;
    email: string;
    name?: string;
    phone?: string;
    avatarUrl?: string;
    isEmailVerified?: boolean;
    isPhoneVerified?: boolean;
  }): Promise<AuthUserDTO> {
    const normalizedEmail = input.email.toLowerCase().trim();

    let user = await UserModel.findOne({ clerkUserId: input.clerkUserId });
    if (!user && input.isEmailVerified) {
      // Link existing account ONLY when Clerk has verified ownership of this email address,
      // and NEVER permit Clerk email matching to take over privileged ADMIN or OMS_OPERATOR accounts.
      const existingByEmail = await UserModel.findOne({ email: normalizedEmail });
      if (existingByEmail) {
        if (existingByEmail.role === 'ADMIN' || existingByEmail.role === 'OMS_OPERATOR') {
          throw new ForbiddenError(
            'Privileged platform accounts cannot be linked via public OAuth sync'
          );
        }
        existingByEmail.clerkUserId = input.clerkUserId;
        user = existingByEmail;
      }
    }

    if (!user) {
      user = new UserModel({
        clerkUserId: input.clerkUserId,
        email: normalizedEmail,
        name: input.name || 'Shopper',
        phone: input.phone,
        avatarUrl: input.avatarUrl || '',
        role: 'CUSTOMER',
        isActive: true,
        isEmailVerified: Boolean(input.isEmailVerified),
        isPhoneVerified: Boolean(input.isPhoneVerified),
      });
    } else {
      if (user.role === 'ADMIN' || user.role === 'OMS_OPERATOR') {
        throw new ForbiddenError(
          'Privileged platform accounts must use dedicated portal authentication'
        );
      }
      if (input.name) user.name = input.name;
      if (input.avatarUrl && (!user.avatarUrl || user.avatarUrl.trim() === '')) {
        user.avatarUrl = input.avatarUrl;
      }
      if (input.isEmailVerified === true) user.isEmailVerified = true;
    }

    await user.save();

    let merchantId: string | undefined;
    let isStaff = false;
    let staffPermissions: MerchantPermission[] = [];

    if (user.role === 'MERCHANT') {
      const mapping = await MerchantUserModel.findOne({ userId: user._id });
      if (mapping) {
        merchantId = mapping.merchantId.toString();
        isStaff = mapping.role === 'STAFF';
        staffPermissions = mapping.permissions || [];
      }
    }

    return {
      id: user._id.toString(),
      email: user.email,
      name: user.name,
      role: user.role,
      phone: user.phone,
      avatarUrl: user.avatarUrl || '',
      merchantId,
      isStaff,
      staffPermissions,
      mustChangePassword: user.mustChangePassword,
      isEmailVerified: user.isEmailVerified,
      experienceRating: user.experienceRating,
      hasSeenTour: user.hasSeenTour,
      readNotificationIds: user.readNotificationIds || [],
      dismissedNotificationIds: user.dismissedNotificationIds || [],
    };
  }

  /**
   * Handle incoming Clerk webhooks with Svix signature verification.
   */
  public static async handleClerkWebhook(
    payload: string,
    headers: Record<string, string>
  ): Promise<void> {
    const webhookSecret = env.CLERK_WEBHOOK_SECRET;
    if (!webhookSecret) {
      if (env.NODE_ENV === 'production') {
        throw new UnauthorizedError('Clerk webhook verification secret is not configured');
      }
      logger.warn('Clerk webhook received but CLERK_WEBHOOK_SECRET is not configured');
      return;
    }

    const { Webhook } = await import('svix');
    const wh = new Webhook(webhookSecret);
    let evt: { type: string; data: any } | undefined;
    try {
      const verified = wh.verify(payload, headers) as unknown as {
        type: string;
        data: any;
      };
      evt =
        verified && typeof verified === 'object'
          ? verified
          : (JSON.parse(payload) as { type: string; data: any });
    } catch (verifyErr: any) {
      logger.warn({ err: verifyErr?.message }, 'Clerk webhook Svix signature verification failed');
      throw new BadRequestError('Invalid Clerk webhook signature');
    }

    if (!evt || typeof evt !== 'object' || !evt.type) {
      throw new BadRequestError('Invalid Clerk webhook payload: missing event type');
    }

    const eventType = evt.type;
    const data = evt.data || {};

    await auditService.recordEvent({
      eventType: 'CLERK_WEBHOOK_RECEIVED',
      actorId: data?.id || 'CLERK_SYSTEM',
      actorRole: 'SYSTEM',
      resourceId: data?.id || 'WEBHOOK',
      resourceType: 'USER',
      payload: { eventType, eventId: data?.id },
    });

    if (
      eventType === 'user.created' ||
      eventType === 'user.updated' ||
      eventType === 'user.merged'
    ) {
      const clerkUserId = data.id || data.user?.id;
      const primaryEmailId = data.primary_email_address_id || data.user?.primary_email_address_id;
      const emailsList = data.email_addresses || data.user?.email_addresses;
      const emailObj = emailsList?.find((e: any) => e.id === primaryEmailId) || emailsList?.[0];
      const name =
        [data.first_name, data.last_name].filter(Boolean).join(' ') ||
        data.username ||
        data.user?.username ||
        'Shopper';
      const phoneObj = data.phone_numbers?.[0] || data.user?.phone_numbers?.[0];
      const phone = phoneObj?.phone_number;
      const isEmailVerified = emailObj?.verification?.status === 'verified';
      const isPhoneVerified = phoneObj?.verification?.status === 'verified';
      const email =
        emailObj?.email_address ||
        (phone ? `${phone.replace(/\D/g, '')}@phone.cartpilot.com` : undefined);
      const avatarUrl = data.image_url || data.profile_image_url || data.avatar_url;

      if (email && clerkUserId) {
        await this.syncClerkUser({
          clerkUserId,
          email,
          name,
          phone,
          avatarUrl,
          isEmailVerified,
          isPhoneVerified,
        });
      }
    } else if (eventType === 'user.deleted') {
      const clerkUserId = data.id;
      if (clerkUserId) {
        const deletedUser = await UserModel.findOneAndUpdate(
          { clerkUserId },
          {
            $set: { isActive: false, isSuspended: true, suspensionReason: 'User deleted in Clerk' },
            $inc: { tokenVersion: 1 },
          }
        );
        if (deletedUser) {
          await SessionModel.updateMany({ userId: deletedUser._id }, { $set: { isRevoked: true } });
        }
      }
    } else if (eventType === 'session.created') {
      const clerkUserId = data.user_id;
      if (clerkUserId) {
        await UserModel.findOneAndUpdate(
          { clerkUserId },
          { lastLoginAt: new Date(), $inc: { tokenVersion: 0 } }
        );
        await auditService.recordEvent({
          eventType: 'AUTH_LOGIN_SUCCESS',
          actorId: clerkUserId,
          actorRole: 'CUSTOMER',
          resourceId: data.id || clerkUserId,
          resourceType: 'SESSION',
          payload: { clerkSessionId: data.id, clerkUserId },
        });
      }
    } else if (
      eventType === 'session.ended' ||
      eventType === 'session.revoked' ||
      eventType === 'session.removed'
    ) {
      const clerkUserId = data.user_id;
      if (clerkUserId) {
        await auditService.recordEvent({
          eventType: 'AUTH_SESSION_REVOKED',
          actorId: clerkUserId,
          actorRole: 'CUSTOMER',
          resourceId: data.id || clerkUserId,
          resourceType: 'SESSION',
          payload: { clerkSessionId: data.id, clerkUserId, status: data.status },
        });
      }
    } else if (eventType === 'sms.created') {
      const { TwilioSmsService } = await import('../sms/twilio-sms.service.js');
      await TwilioSmsService.handleClerkSmsWebhook(payload, headers);
    }
  }

  /**
   * Dispatch a 6-digit email verification code to user's registered email.
   */
  public static async sendEmailVerificationCode(userId: string): Promise<{
    message: string;
    expiresInSeconds: number;
    simulatedCode?: string;
  }> {
    const user = await UserModel.findById(userId);
    if (!user || !user.isActive) {
      throw new UnauthorizedError('User account not found or deactivated');
    }

    if (user.isEmailVerified) {
      return {
        message: 'Email is already verified',
        expiresInSeconds: 0,
      };
    }

    const isSyntheticEmail = Boolean(
      user.email &&
      (user.email.endsWith('@cartpilot.local') ||
        user.email.endsWith('@phone.cartpilot.com') ||
        user.email.endsWith('.local') ||
        user.email === 'shopper@cartpilot.local' ||
        user.email.includes('@phone.'))
    );
    if (isSyntheticEmail) {
      throw new BadRequestError(
        'Please link a valid email address to your account before requesting verification.'
      );
    }

    // Generate cryptographically random 6-digit verification code & reset attempt counter
    const code = crypto.randomInt(100000, 1000000).toString();
    const hash = crypto.createHash('sha256').update(code).digest('hex');

    user.emailVerificationTokenHash = hash;
    user.emailVerificationExpires = new Date(Date.now() + 15 * 60 * 1000); // 15 mins
    user.emailVerificationAttempts = 0;
    await user.save();

    await emailAdapter.sendEmailVerification(user.email, code);

    return {
      message: `Verification code sent to ${user.email}`,
      expiresInSeconds: 900,
      simulatedCode:
        !env.isProduction && (env.ALLOW_DEV_OTP || env.NODE_ENV === 'test') ? code : undefined,
    };
  }

  /**
   * Verify 6-digit email verification code.
   */
  public static async verifyEmailCode(
    userId: string,
    code: string
  ): Promise<{ message: string; isEmailVerified: boolean }> {
    const user = await UserModel.findById(userId);
    if (!user || !user.isActive) {
      throw new UnauthorizedError('User account not found or deactivated');
    }

    if (user.isEmailVerified) {
      return {
        message: 'Email is already verified',
        isEmailVerified: true,
      };
    }

    if ((user.emailVerificationAttempts || 0) >= 5) {
      throw new TooManyRequestsError(
        'Too many failed verification attempts. Please request a new verification code.'
      );
    }

    if (!user.emailVerificationTokenHash || !user.emailVerificationExpires) {
      throw new BadRequestError('No active verification code found. Please request a new code.');
    }

    if (new Date() > user.emailVerificationExpires) {
      throw new BadRequestError('Verification code has expired. Please request a new code.');
    }

    const hash = crypto.createHash('sha256').update(code.trim()).digest('hex');
    const matched = await UserModel.findOneAndUpdate(
      {
        _id: user._id,
        emailVerificationTokenHash: hash,
        emailVerificationExpires: { $gt: new Date() },
        emailVerificationAttempts: { $lt: 5 },
      },
      {
        $set: {
          isEmailVerified: true,
          emailVerificationTokenHash: null,
          emailVerificationExpires: null,
          emailVerificationAttempts: 0,
        },
      },
      { returnDocument: 'after' }
    );

    if (!matched) {
      const incremented = await UserModel.findOneAndUpdate(
        { _id: user._id, emailVerificationAttempts: { $lt: 5 } },
        { $inc: { emailVerificationAttempts: 1 } },
        { returnDocument: 'after' }
      );
      if (!incremented || (incremented.emailVerificationAttempts || 0) >= 5) {
        await UserModel.updateOne(
          { _id: user._id },
          { $set: { emailVerificationTokenHash: null, emailVerificationExpires: null } }
        );
        throw new TooManyRequestsError(
          'Too many failed verification attempts. Please request a new verification code.'
        );
      }
      throw new BadRequestError('Invalid verification code. Please check and try again.');
    }

    await auditService.recordEvent({
      eventType: 'AUTH_EMAIL_VERIFIED',
      actorId: user._id.toString(),
      actorRole: user.role,
      resourceId: user._id.toString(),
      resourceType: 'USER',
    });

    return {
      message: 'Email verified successfully',
      isEmailVerified: true,
    };
  }
}
