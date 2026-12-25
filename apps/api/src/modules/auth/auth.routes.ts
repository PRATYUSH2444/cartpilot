import { Router } from 'express';
import {
  login,
  refresh,
  logout,
  logoutAll,
  getSessions,
  revokeSession,
  changePassword,
  forceChangePassword,
  createAdmin,
  getMe,
  getPermissions,
  forgotPassword,
  resetPassword,
  sendPhoneOtp,
  verifyPhoneOtp,
  loginWithPhoneOtp,
  mergeGuest,
  sendEmailVerification,
  verifyEmail,
  adminLogin,
  verifyAdminMfa,
  getMasterAdminStatus,
  createOmsOperator,
  listOmsOperators,
} from './auth.controller.js';
import { validate } from '../../common/middleware/validate.js';
import { authenticate, authenticateOptional, requireRole } from '../../common/middleware/auth.js';
import {
  authRateLimiter,
  otpIpHourlyRateLimiter,
  otpPhoneRateLimiter,
} from '../../common/middleware/rate-limiter.js';
import {
  loginSchema,
  refreshSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  changePasswordSchema,
  forceChangePasswordSchema,
  createAdminSchema,
  createOmsOperatorSchema,
  phoneOtpSendSchema,
  phoneOtpVerifySchema,
  phoneOtpLoginSchema,
  mergeGuestSchema,
  adminLoginSchema,
  adminMfaVerifySchema,
} from './auth.schema.js';

export const authRouter = Router();

// Public Authentication Flow
// Shopper password registration retired (phone-first OTP signup only)
authRouter.post('/register', (_req, res) => {
  res.status(410).json({
    success: false,
    error: {
      code: 'ENDPOINT_GONE',
      message:
        'Email/password shopper registration has been retired. Sign in directly with your +91 mobile number via /api/v1/auth/phone/send-otp.',
    },
  });
});
authRouter.post('/login', authRateLimiter, validate(loginSchema), login);
authRouter.post('/refresh', validate(refreshSchema), refresh);
authRouter.post(
  '/forgot-password',
  authRateLimiter,
  validate(forgotPasswordSchema),
  forgotPassword
);
authRouter.post('/reset-password', authRateLimiter, validate(resetPasswordSchema), resetPassword);

// Phone OTP Verification & Authentication Flow (<=20/hr/IP, <=5/hr/phone)
authRouter.post(
  '/phone/send-otp',
  otpIpHourlyRateLimiter,
  otpPhoneRateLimiter,
  authenticateOptional,
  validate(phoneOtpSendSchema),
  sendPhoneOtp
);
authRouter.post(
  '/phone/verify-otp',
  otpIpHourlyRateLimiter,
  authenticateOptional,
  validate(phoneOtpVerifySchema),
  verifyPhoneOtp
);
authRouter.post(
  '/phone/login',
  otpIpHourlyRateLimiter,
  validate(phoneOtpLoginSchema),
  loginWithPhoneOtp
);
authRouter.post('/merge-guest', authenticate, validate(mergeGuestSchema), mergeGuest);

// Master Admin Security Gate & MFA Guard Flow
authRouter.get('/admin/status', getMasterAdminStatus);
authRouter.post('/admin/login', authRateLimiter, validate(adminLoginSchema), adminLogin);
authRouter.post(
  '/admin/mfa/verify',
  authRateLimiter,
  validate(adminMfaVerifySchema),
  verifyAdminMfa
);

// Authenticated Session & Account Management (logout accepts optional auth to cleanly clear expired sessions)
authRouter.post('/email/send-verification', authRateLimiter, authenticate, sendEmailVerification);
authRouter.post('/email/verify', authRateLimiter, authenticate, verifyEmail);
authRouter.post('/logout', authenticateOptional, logout);
authRouter.post('/logout-all', authenticate, logoutAll);
authRouter.get('/me', authenticate, getMe);
authRouter.get('/permissions', authenticate, getPermissions);
authRouter.get('/sessions', authenticate, getSessions);
authRouter.delete('/sessions/:sessionId', authenticate, revokeSession);
authRouter.post('/change-password', authenticate, validate(changePasswordSchema), changePassword);
authRouter.post(
  '/force-change-password',
  authenticate,
  validate(forceChangePasswordSchema),
  forceChangePassword
);

// Protected Admin Provisioning with Re-authentication
authRouter.post(
  '/admin/provision',
  authenticate,
  requireRole('ADMIN'),
  validate(createAdminSchema),
  createAdmin
);
authRouter.post(
  '/admin/create-admin',
  authenticate,
  requireRole('ADMIN'),
  validate(createAdminSchema),
  createAdmin
);

// Protected Dark Store Order Hub Operator Provisioning (Admin Only)
authRouter.get('/oms-operators', authenticate, requireRole('ADMIN'), listOmsOperators);
authRouter.post(
  '/oms-operators',
  authenticate,
  requireRole('ADMIN'),
  validate(createOmsOperatorSchema),
  createOmsOperator
);
