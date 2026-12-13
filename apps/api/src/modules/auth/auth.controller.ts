import { Request, Response, NextFunction } from 'express';
import { AuthService, ClientContext } from './auth.service.js';
import { AuthenticatedRequest } from '../../common/middleware/auth.js';
import { env } from '../../config/env.config.js';
import { UserModel, UserRole } from '../users/user.model.js';

const REFRESH_COOKIE_NAME = 'cartpilot_refresh_token';

function getClientContext(req: Request): ClientContext {
  return {
    userAgent: req.headers['user-agent'],
    ipAddress:
      (req.headers['x-forwarded-for'] as string) ||
      req.ip ||
      req.socket.remoteAddress ||
      '127.0.0.1',
    requestId: req.headers['x-request-id'] as string,
  };
}

function setRefreshCookie(res: Response, token: string, role?: UserRole): void {
  const { durationMs } = AuthService.getRefreshExpiry(role || 'CUSTOMER');
  res.cookie(REFRESH_COOKIE_NAME, token, {
    httpOnly: true,
    secure: env.isProduction,
    sameSite: env.isProduction ? 'none' : 'lax',
    maxAge: durationMs,
    path: '/',
  });
}

function clearRefreshCookie(res: Response): void {
  res.clearCookie(REFRESH_COOKIE_NAME, {
    httpOnly: true,
    secure: env.isProduction,
    sameSite: env.isProduction ? 'none' : 'lax',
    path: '/',
  });
  // Also clear legacy subpath cookie if present
  res.clearCookie(REFRESH_COOKIE_NAME, {
    httpOnly: true,
    secure: env.isProduction,
    sameSite: env.isProduction ? 'none' : 'lax',
    path: '/api/v1/auth',
  });
}

export async function register(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const context = getClientContext(req);
    const result = await AuthService.registerUser(req.body, context);
    setRefreshCookie(res, result.refreshToken, result.user.role);

    res.status(201).json({
      success: true,
      data: {
        user: result.user,
        accessToken: result.accessToken,
        refreshToken: result.refreshToken,
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function login(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const context = getClientContext(req);
    const result = await AuthService.loginUser(req.body, context);
    setRefreshCookie(res, result.refreshToken, result.user.role);

    res.status(200).json({
      success: true,
      data: {
        user: result.user,
        accessToken: result.accessToken,
        refreshToken: result.refreshToken,
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function refresh(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const rawToken =
      (req.cookies && (req.cookies[REFRESH_COOKIE_NAME] as string)) ||
      (req.body.refreshToken as string) ||
      (req.headers['x-refresh-token'] as string);

    const context = getClientContext(req);
    const result = await AuthService.refreshAccessToken(rawToken, context);
    setRefreshCookie(res, result.refreshToken, result.user.role);

    res.status(200).json({
      success: true,
      data: {
        user: result.user,
        accessToken: result.accessToken,
        refreshToken: result.refreshToken,
      },
    });
  } catch (error) {
    clearRefreshCookie(res);
    next(error);
  }
}

export async function logout(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const rawToken =
      (req.cookies && (req.cookies[REFRESH_COOKIE_NAME] as string)) ||
      (typeof req.body?.refreshToken === 'string' && req.body.refreshToken.trim()) ||
      (typeof req.headers['x-refresh-token'] === 'string' &&
        req.headers['x-refresh-token'].trim()) ||
      undefined;
    if (req.user || rawToken) {
      await AuthService.logoutUser(req.user?.id, rawToken);
    }
    clearRefreshCookie(res);

    res.status(200).json({
      success: true,
      data: {
        message: 'Logged out successfully; session revoked.',
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function logoutAll(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED' } });
      return;
    }

    await AuthService.logoutAllSessions(req.user.id);
    clearRefreshCookie(res);

    res.status(200).json({
      success: true,
      data: {
        message: 'All active sessions have been terminated.',
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function getSessions(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED' } });
      return;
    }

    const currentRefreshToken = req.cookies && (req.cookies[REFRESH_COOKIE_NAME] as string);
    const sessions = await AuthService.getActiveSessions(req.user.id, currentRefreshToken);

    res.status(200).json({
      success: true,
      data: sessions,
    });
  } catch (error) {
    next(error);
  }
}

export async function revokeSession(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED' } });
      return;
    }

    const { sessionId } = req.params;
    if (!sessionId) {
      res.status(400).json({
        success: false,
        error: { code: 'BAD_REQUEST', message: 'Session ID is required' },
      });
      return;
    }
    await AuthService.revokeSession(req.user.id, sessionId);

    res.status(200).json({
      success: true,
      data: {
        message: 'Session revoked successfully.',
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function changePassword(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED' } });
      return;
    }

    await AuthService.changePassword(req.user.id, req.body);
    clearRefreshCookie(res);

    res.status(200).json({
      success: true,
      data: {
        message: 'Password changed successfully. All other sessions have been terminated.',
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function forceChangePassword(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED' } });
      return;
    }

    await AuthService.forceChangePassword(req.user.id, req.body);

    res.status(200).json({
      success: true,
      data: {
        message: 'Initial administrator password updated successfully.',
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function createAdmin(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED' } });
      return;
    }

    const result = await AuthService.createAdminUser(req.user.id, req.body);

    res.status(201).json({
      success: true,
      data: {
        ...result,
        user: result,
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function getMe(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED' } });
      return;
    }

    const profile = await AuthService.getCurrentUser(req.user.id);
    res.status(200).json({
      success: true,
      data: profile,
    });
  } catch (error) {
    next(error);
  }
}

export async function forgotPassword(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const result = await AuthService.forgotPassword(req.body.email);
    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

export async function resetPassword(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const result = await AuthService.resetPassword(req.body);
    clearRefreshCookie(res);
    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

export async function sendPhoneOtp(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { phone, purpose } = req.body;
    const defaultPurpose = (req as AuthenticatedRequest).user ? 'PHONE_VERIFY' : 'PHONE_LOGIN';
    const { OtpService } = await import('./otp.service.js');
    const result = await OtpService.sendOtp(phone, purpose || defaultPurpose);
    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

export async function verifyPhoneOtp(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { phone, code, purpose } = req.body;
    const userId = (req as AuthenticatedRequest).user?.id;
    const { OtpService } = await import('./otp.service.js');
    const result = await OtpService.verifyOtp(phone, code, purpose, userId);
    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

export async function loginWithPhoneOtp(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { phone, code, name } = req.body;
    const context = getClientContext(req);
    const { OtpService } = await import('./otp.service.js');
    const result = await OtpService.verifyLoginOtp(phone, code, name, context);
    setRefreshCookie(res, result.refreshToken, result.user.role);

    res.status(200).json({
      success: true,
      data: {
        user: result.user,
        accessToken: result.accessToken,
        refreshToken: result.refreshToken,
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function getPermissions(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED' } });
      return;
    }
    res.status(200).json({
      success: true,
      data: {
        role: req.user.role,
        permissions: req.user.staffPermissions || [],
        merchantId: req.user.merchantId,
        isStaff: req.user.isStaff || false,
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function syncClerkUser(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({
        success: false,
        error: {
          code: 'UNAUTHORIZED',
          message: 'Verified Clerk Bearer token is required for identity sync',
        },
      });
      return;
    }

    const clerkToken = authHeader.slice('Bearer '.length).trim();
    if (!clerkToken || !env.CLERK_SECRET_KEY) {
      res.status(401).json({
        success: false,
        error: {
          code: 'UNAUTHORIZED',
          message: 'Clerk authentication is not active or token missing',
        },
      });
      return;
    }

    const { verifyToken, createClerkClient } = await import('@clerk/backend');
    let verifiedPayload: Record<string, any>;
    try {
      verifiedPayload = (await verifyToken(clerkToken, {
        secretKey: env.CLERK_SECRET_KEY,
      })) as Record<string, any>;
    } catch {
      res.status(401).json({
        success: false,
        error: { code: 'UNAUTHORIZED', message: 'Invalid or expired Clerk authentication token' },
      });
      return;
    }

    const clerkUserId = typeof verifiedPayload?.sub === 'string' ? verifiedPayload.sub : '';
    if (!clerkUserId) {
      res.status(401).json({
        success: false,
        error: { code: 'UNAUTHORIZED', message: 'Clerk token missing subject claim' },
      });
      return;
    }

    // Resolve email and verification strictly from Clerk claims / authoritative Clerk Backend API
    let email = typeof verifiedPayload.email === 'string' ? verifiedPayload.email : '';
    let isEmailVerified = verifiedPayload.email_verified === true;
    let name = typeof verifiedPayload.name === 'string' ? verifiedPayload.name : undefined;
    let phone =
      typeof verifiedPayload.phone_number === 'string' ? verifiedPayload.phone_number : undefined;
    let isPhoneVerified = verifiedPayload.phone_number_verified === true;
    let avatarUrl: string | undefined;

    if (!email || !isEmailVerified) {
      try {
        const clerkClient = createClerkClient({ secretKey: env.CLERK_SECRET_KEY });
        const clerkUser = await clerkClient.users.getUser(clerkUserId);
        const primaryEmailObj =
          clerkUser.emailAddresses.find((e) => e.id === clerkUser.primaryEmailAddressId) ||
          clerkUser.emailAddresses[0];
        if (primaryEmailObj?.emailAddress) {
          email = primaryEmailObj.emailAddress;
          isEmailVerified = primaryEmailObj.verification?.status === 'verified';
        }
        const primaryPhoneObj =
          clerkUser.phoneNumbers.find((p) => p.id === clerkUser.primaryPhoneNumberId) ||
          clerkUser.phoneNumbers[0];
        if (primaryPhoneObj?.phoneNumber) {
          phone = primaryPhoneObj.phoneNumber;
          isPhoneVerified = primaryPhoneObj.verification?.status === 'verified';
        }
        name =
          name ||
          [clerkUser.firstName, clerkUser.lastName].filter(Boolean).join(' ').trim() ||
          undefined;
        avatarUrl = clerkUser.imageUrl || undefined;
      } catch {
        // If Clerk API user lookup is unavailable while token itself verified, fall back to token claims only
      }
    }

    if (!email) {
      res.status(401).json({
        success: false,
        error: { code: 'UNAUTHORIZED', message: 'Clerk token lacks a verified email address' },
      });
      return;
    }

    const user = await AuthService.syncClerkUser({
      clerkUserId,
      email,
      name: name || (typeof req.body?.name === 'string' ? req.body.name : undefined),
      phone,
      avatarUrl:
        avatarUrl || (typeof req.body?.avatarUrl === 'string' ? req.body.avatarUrl : undefined),
      isEmailVerified,
      isPhoneVerified,
    });

    const userDoc = await UserModel.findById(user.id);
    if (userDoc) {
      const context = getClientContext(req);
      const tokens = await AuthService.createSessionTokens(
        userDoc,
        context,
        undefined,
        user.merchantId,
        user.isStaff,
        user.staffPermissions
      );
      setRefreshCookie(res, tokens.refreshToken, user.role);

      res.status(200).json({
        success: true,
        data: {
          user,
          accessToken: tokens.accessToken,
          refreshToken: tokens.refreshToken,
        },
      });
      return;
    }

    res.status(200).json({
      success: true,
      data: { user },
    });
  } catch (error) {
    next(error);
  }
}

export async function clerkWebhook(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const rawPayload =
      (req as any).rawBody ||
      (typeof req.body === 'string'
        ? req.body
        : req.body !== undefined
          ? JSON.stringify(req.body)
          : '');
    const headers = {
      'svix-id': (req.headers['svix-id'] as string) || '',
      'svix-timestamp': (req.headers['svix-timestamp'] as string) || '',
      'svix-signature': (req.headers['svix-signature'] as string) || '',
    };

    if (!rawPayload || !headers['svix-id'] || !headers['svix-signature']) {
      res.status(400).json({
        success: false,
        error: {
          code: 'BAD_REQUEST',
          message: 'Missing Svix webhook payload or signature headers',
        },
      });
      return;
    }

    await AuthService.handleClerkWebhook(rawPayload, headers);

    res.status(200).json({ success: true, message: 'Webhook processed' });
  } catch (error) {
    next(error);
  }
}

export async function clerkSmsWebhook(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const rawPayload =
      (req as any).rawBody || (typeof req.body === 'string' ? req.body : JSON.stringify(req.body));
    const headers = {
      'svix-id': (req.headers['svix-id'] as string) || '',
      'svix-timestamp': (req.headers['svix-timestamp'] as string) || '',
      'svix-signature': (req.headers['svix-signature'] as string) || '',
    };

    const { TwilioSmsService } = await import('../sms/twilio-sms.service.js');
    const result = await TwilioSmsService.handleClerkSmsWebhook(rawPayload, headers);

    res.status(200).json({ success: true, ...result });
  } catch (error) {
    next(error);
  }
}

export async function sendEmailVerification(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({ success: false, error: { message: 'Authentication required' } });
      return;
    }

    const result = await AuthService.sendEmailVerificationCode(req.user.id);
    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

export async function verifyEmail(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({ success: false, error: { message: 'Authentication required' } });
      return;
    }

    const { code } = req.body;
    if (!code || typeof code !== 'string') {
      res.status(400).json({ success: false, error: { message: 'Verification code is required' } });
      return;
    }

    const result = await AuthService.verifyEmailCode(req.user.id, code);
    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

export async function adminLogin(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const context = getClientContext(req);
    const result = await AuthService.initiateAdminLogin(req.body, context);

    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

export async function verifyAdminMfa(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const context = getClientContext(req);
    const { mfaToken, code } = req.body;
    const result = await AuthService.verifyAdminMfa(mfaToken, code, context);
    setRefreshCookie(res, result.refreshToken, result.user.role);

    res.status(200).json({
      success: true,
      data: {
        user: result.user,
        accessToken: result.accessToken,
        refreshToken: result.refreshToken,
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function getMasterAdminStatus(
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const status = await AuthService.getMasterAdminStatus();
    res.status(200).json({
      success: true,
      data: status,
    });
  } catch (error) {
    next(error);
  }
}

export async function createOmsOperator(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED' } });
      return;
    }
    const operator = await AuthService.createOmsOperator(req.user.id, req.body);
    res.status(201).json({
      success: true,
      message: `Dark Store Hub operator ${operator.email} created cleanly.`,
      data: operator,
    });
  } catch (error) {
    next(error);
  }
}

export async function listOmsOperators(
  _req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const operators = await AuthService.listOmsOperators();
    res.status(200).json({
      success: true,
      data: operators,
    });
  } catch (error) {
    next(error);
  }
}
