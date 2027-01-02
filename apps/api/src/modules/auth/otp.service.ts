import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { normalizeIndianPhone, maskIndianPhone } from '@cartpilot/shared/phone';
import { OtpVerificationModel, OtpLockoutModel, OtpPurpose } from './otp.model.js';
import { UserModel } from '../users/user.model.js';
import {
  BadRequestError,
  ForbiddenError,
  TooManyRequestsError,
} from '../../common/errors/app-error.js';
import { logger } from '../../common/logging/logger.js';
import { env } from '../../config/env.config.js';
import {
  buildOtpDispatchStatusMessage,
  buildOtpSmsBody,
  resolveServerLang,
} from '../../common/i18n/server-messages.js';
import type { AuthResult, ClientContext } from './auth.service.js';

const RESEND_COOLDOWN_MS = 30 * 1000; // 30s resend cooldown
const OTP_TTL_MS = 5 * 60 * 1000; // 5m TTL
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000; // 15m lock after 5 wrong attempts

export class OtpService {
  /**
   * Normalizes an Indian mobile number to canonical E.164 (+91XXXXXXXXXX) format.
   */
  public static normalizePhone(phone: string): string {
    try {
      return normalizeIndianPhone(phone);
    } catch {
      throw new BadRequestError('Please enter a valid 10-digit Indian mobile number (+91)');
    }
  }

  private static async assertNotLocked(lockKey: string): Promise<void> {
    const lockout = await OtpLockoutModel.findOne({ key: lockKey }).lean();
    if (lockout?.lockedUntil && new Date(lockout.lockedUntil) > new Date()) {
      const waitMin = Math.max(
        1,
        Math.ceil((new Date(lockout.lockedUntil).getTime() - Date.now()) / 60000)
      );
      throw new TooManyRequestsError(
        `Too many incorrect OTP attempts. Please try again in ${waitMin} minute(s).`
      );
    }
  }

  private static async recordFailedAttempt(params: {
    lockKey: string;
    identifier: string;
    purposes: OtpPurpose[];
  }): Promise<number> {
    const now = Date.now();
    const lockoutExpires = new Date(now + LOCKOUT_DURATION_MS);

    const updated = await OtpLockoutModel.findOneAndUpdate(
      { key: params.lockKey },
      {
        $inc: { failedAttempts: 1 },
        $set: { expiresAt: lockoutExpires },
      },
      { upsert: true, returnDocument: 'after' }
    );

    const attempts = updated?.failedAttempts || 1;
    if (attempts >= MAX_FAILED_ATTEMPTS) {
      const lockedUntil = new Date(now + LOCKOUT_DURATION_MS);
      await OtpLockoutModel.updateOne(
        { key: params.lockKey },
        { $set: { lockedUntil, expiresAt: lockedUntil } }
      );
      await OtpVerificationModel.deleteMany({
        phone: params.identifier,
        purpose: { $in: params.purposes },
      });
      throw new TooManyRequestsError(
        'Too many incorrect verification attempts. Locked for 15 minutes.'
      );
    }

    return MAX_FAILED_ATTEMPTS - attempts;
  }

  private static async clearLockout(lockKey: string): Promise<void> {
    await OtpLockoutModel.deleteOne({ key: lockKey });
  }

  /**
   * Generates and dispatches a 6-digit OTP code to the provided +91 mobile number.
   */
  public static async sendOtp(
    phone: string,
    purpose: OtpPurpose = 'PHONE_LOGIN',
    langInput?: string | null
  ): Promise<{
    success: boolean;
    phone: string;
    maskedPhone: string;
    otpLength: number;
    cooldownSeconds: number;
    expiresInSeconds: number;
    message: string;
    language: string;
    dltPendingApproval?: boolean;
    simulated?: boolean;
    simulatedCode?: string;
    expiresAt: Date;
  }> {
    const cleanPhone = this.normalizePhone(phone);
    const lockKey = `PHONE:${cleanPhone}`;

    await this.assertNotLocked(lockKey);

    // Support both PHONE_VERIFY and PHONE_VERIFICATION synonyms
    const targetPurposes: OtpPurpose[] =
      purpose === 'PHONE_VERIFY' || purpose === 'PHONE_VERIFICATION'
        ? ['PHONE_VERIFY', 'PHONE_VERIFICATION']
        : [purpose];

    // 30-second resend cooldown check
    const recent = await OtpVerificationModel.findOne({
      phone: cleanPhone,
      purpose: { $in: targetPurposes },
      createdAt: { $gte: new Date(Date.now() - RESEND_COOLDOWN_MS) },
    });

    if (recent) {
      const waitSec = Math.max(
        1,
        Math.ceil((RESEND_COOLDOWN_MS - (Date.now() - recent.createdAt.getTime())) / 1000)
      );
      throw new TooManyRequestsError(
        `Please wait ${waitSec} second(s) before requesting a new OTP`,
        'OTP_COOLDOWN_ACTIVE',
        { waitSeconds: waitSec, hasActiveOtp: true }
      );
    }

    const allowDevOtp = !env.isProduction;
    const { TwilioSmsService } = await import('../sms/twilio-sms.service.js');
    const isTwilioActive = TwilioSmsService.isTwilioConfigured();

    // Fail fast before writing an orphan OTP record when production SMS carrier is not configured
    if (!isTwilioActive && !allowDevOtp) {
      throw new BadRequestError(
        'SMS OTP carrier is not configured. Unable to dispatch verification code.',
        'SMS_CARRIER_UNCONFIGURED'
      );
    }

    const otpLength = 6;
    const rawOtp = crypto.randomInt(100000, 1000000).toString();
    const hashedOtp = await bcrypt.hash(rawOtp, 10);
    const expiresAt = new Date(Date.now() + OTP_TTL_MS);

    // Invalidate prior active OTPs for this phone/purpose
    await OtpVerificationModel.deleteMany({ phone: cleanPhone, purpose: { $in: targetPurposes } });

    const createdOtp = await OtpVerificationModel.create({
      phone: cleanPhone,
      hashedOtp,
      otpHash: hashedOtp,
      purpose,
      attempts: 0,
      isVerified: false,
      expiresAt,
    });

    let webOtpDomain = 'cartpilot-nine.vercel.app';
    const candidateOrigin =
      env.CLIENT_ORIGIN ||
      env.CORS_ORIGIN.split(',')
        .map((s) => s.trim())
        .find((s) => s.startsWith('https://'));
    if (candidateOrigin) {
      try {
        const parsedHost = new URL(candidateOrigin).hostname;
        if (parsedHost && parsedHost !== 'localhost' && parsedHost !== '127.0.0.1') {
          webOtpDomain = parsedHost;
        }
      } catch {
        // Keep default production WebOTP domain
      }
    }

    // Resolve user/request language for OTP feedback & carrier template check
    const existingUser = await UserModel.findOne({ phone: cleanPhone })
      .select('preferredLanguage')
      .lean()
      .catch(() => null);
    const resolvedLang = resolveServerLang(existingUser?.preferredLanguage || langInput);

    // Attempt real SMS carrier delivery via Twilio Programmable Messaging or Twilio Verify
    let dispatchedViaCarrier = false;
    const smsTemplate = buildOtpSmsBody({
      otp: rawOtp,
      webOtpDomain,
      lang: resolvedLang,
      forCarrierDispatch: isTwilioActive,
    });

    if (isTwilioActive) {
      let smsResult;
      try {
        smsResult = await TwilioSmsService.sendSms({
          to: cleanPhone,
          body: smsTemplate.body,
        });
      } catch (err) {
        // Roll back the unused OTP record so a failed/rate-limited attempt doesn't create a false cooldown
        await OtpVerificationModel.deleteOne({ _id: createdOtp._id }).catch(() => {});
        throw err;
      }

      if (smsResult.success) {
        dispatchedViaCarrier = true;
      } else {
        // Roll back the unused OTP record so user can immediately retry once carrier issue resolves
        await OtpVerificationModel.deleteOne({ _id: createdOtp._id }).catch(() => {});
        throw new BadRequestError(
          smsResult.error ||
            'Twilio carrier rejected SMS dispatch. Please verify your phone number or Twilio settings.',
          smsResult.errorCode || 'SMS_DISPATCH_FAILED',
          smsResult.twilioCode ? { twilioCode: smsResult.twilioCode } : undefined
        );
      }
    } else {
      logger.info(
        {
          phone: maskIndianPhone(cleanPhone, 'log'),
          purpose,
          language: resolvedLang,
          ...(env.NODE_ENV !== 'production' ? { devOtp: rawOtp } : {}),
        },
        '📱 [DEV/TEST OTP] Twilio credentials not configured; local verification code generated on server log.'
      );
    }

    const expiresInSeconds = Math.max(1, Math.round((expiresAt.getTime() - Date.now()) / 1000));
    const exposeDevCode =
      !dispatchedViaCarrier && !env.isProduction && (env.ALLOW_DEV_OTP || env.NODE_ENV === 'test');

    return {
      success: true,
      phone: cleanPhone,
      maskedPhone: maskIndianPhone(cleanPhone, 'display'),
      otpLength,
      cooldownSeconds: RESEND_COOLDOWN_MS / 1000,
      expiresInSeconds,
      language: resolvedLang,
      ...(smsTemplate.dltPendingApproval ? { dltPendingApproval: true } : {}),
      message: buildOtpDispatchStatusMessage({
        maskedPhone: maskIndianPhone(cleanPhone, 'display'),
        dispatchedViaCarrier,
        devOtp: exposeDevCode ? rawOtp : undefined,
        lang: resolvedLang,
      }),
      simulated: !dispatchedViaCarrier,
      ...(exposeDevCode ? { simulatedCode: rawOtp } : {}),
      expiresAt,
    };
  }

  /**
   * Verifies an OTP code against Twilio Verify (if active) or the local bcrypt hash.
   */
  private static async verifyCodeAgainstProvider(
    cleanPhone: string,
    code: string,
    hashedOtp: string
  ): Promise<{ matches: boolean; errorMessage?: string }> {
    const { TwilioSmsService } = await import('../sms/twilio-sms.service.js');
    if (TwilioSmsService.isVerifyServiceActive()) {
      const result = await TwilioSmsService.verifyCode(cleanPhone, code);
      return { matches: result.valid, errorMessage: result.error };
    }
    const matches = await bcrypt.compare(code.trim(), hashedOtp);
    return { matches };
  }

  /**
   * Verifies an OTP code and updates the user's phone verification state.
   */
  public static async verifyOtp(
    phone: string,
    code: string,
    purpose: OtpPurpose = 'PHONE_VERIFY',
    userId?: string
  ): Promise<{ verified: boolean; message: string }> {
    const cleanPhone = this.normalizePhone(phone);
    const lockKey = `PHONE:${cleanPhone}`;
    await this.assertNotLocked(lockKey);

    const targetPurposes: OtpPurpose[] =
      purpose === 'PHONE_VERIFY' || purpose === 'PHONE_VERIFICATION'
        ? ['PHONE_VERIFY', 'PHONE_VERIFICATION']
        : [purpose];

    const record = await OtpVerificationModel.findOne({
      phone: cleanPhone,
      purpose: { $in: targetPurposes },
      isVerified: false,
      expiresAt: { $gt: new Date() },
    });

    if (!record) {
      throw new BadRequestError('Invalid or expired OTP. Please request a new verification code.');
    }

    const { matches, errorMessage } = await this.verifyCodeAgainstProvider(
      cleanPhone,
      code,
      record.hashedOtp
    );
    if (!matches) {
      const remaining = await this.recordFailedAttempt({
        lockKey,
        identifier: cleanPhone,
        purposes: targetPurposes,
      });
      record.attempts += 1;
      await record.save();
      throw new BadRequestError(
        errorMessage || `Incorrect OTP code. ${remaining} attempt(s) remaining.`
      );
    }

    const consumed = await OtpVerificationModel.findOneAndDelete({
      _id: record._id,
      isVerified: false,
      expiresAt: { $gt: new Date() },
    });
    if (!consumed) {
      throw new BadRequestError('Invalid or expired OTP. Please request a new verification code.');
    }
    await this.clearLockout(lockKey);

    if (userId) {
      await UserModel.findByIdAndUpdate(userId, { isPhoneVerified: true, phone: cleanPhone });
    } else {
      await UserModel.findOneAndUpdate(
        { role: 'CUSTOMER', phone: cleanPhone },
        { isPhoneVerified: true }
      );
    }

    return {
      verified: true,
      message: 'Phone number verified successfully!',
    };
  }

  /**
   * Verifies a login OTP code, finds or auto-creates a phone-identified customer account
   * (no synthetic email), and issues authentic JWT session tokens.
   */
  public static async verifyLoginOtp(
    phone: string,
    code: string,
    name?: string,
    context: ClientContext = {}
  ): Promise<AuthResult> {
    const cleanPhone = this.normalizePhone(phone);
    const lockKey = `PHONE:${cleanPhone}`;
    await this.assertNotLocked(lockKey);

    const record = await OtpVerificationModel.findOne({
      phone: cleanPhone,
      purpose: 'PHONE_LOGIN',
      isVerified: false,
      expiresAt: { $gt: new Date() },
    });

    if (!record) {
      throw new BadRequestError('Invalid or expired OTP. Please request a new verification code.');
    }

    const { matches, errorMessage } = await this.verifyCodeAgainstProvider(
      cleanPhone,
      code,
      record.hashedOtp
    );
    if (!matches) {
      const remaining = await this.recordFailedAttempt({
        lockKey,
        identifier: cleanPhone,
        purposes: ['PHONE_LOGIN'],
      });
      record.attempts += 1;
      await record.save();
      throw new BadRequestError(
        errorMessage || `Incorrect OTP code. ${remaining} attempt(s) remaining.`
      );
    }

    // Consume OTP atomically (single-use race guard) and reset lockout counter
    const consumed = await OtpVerificationModel.findOneAndDelete({
      _id: record._id,
      isVerified: false,
      expiresAt: { $gt: new Date() },
    });
    if (!consumed) {
      throw new BadRequestError('Invalid or expired OTP. Please request a new verification code.');
    }
    await this.clearLockout(lockKey);

    // Find existing customer by canonical +91 phone identity (race-safe auto-create)
    let user = await UserModel.findOne({
      role: 'CUSTOMER',
      phone: cleanPhone,
    });

    if (!user) {
      try {
        user = await UserModel.create({
          name: name?.trim() || `Customer ${cleanPhone.slice(-4)}`,
          phone: cleanPhone,
          role: 'CUSTOMER',
          isPhoneVerified: true,
          isEmailVerified: false,
          isActive: true,
          tokenVersion: 0,
        });

        logger.info(
          { userId: user._id, phoneMasked: maskIndianPhone(cleanPhone, 'log') },
          '✨ New phone-first customer account created via OTP'
        );
      } catch (createErr: unknown) {
        const mongoCode = (createErr as { code?: number })?.code;
        if (mongoCode === 11000) {
          user = await UserModel.findOne({ role: 'CUSTOMER', phone: cleanPhone });
        }
        if (!user) throw createErr;
      }
    } else {
      if (user.isSuspended) {
        throw new ForbiddenError(
          `Your account has been suspended: ${user.suspensionReason || 'Contact support'}`
        );
      }
      if (user.lockoutUntil && user.lockoutUntil > new Date()) {
        throw new ForbiddenError('Account is temporarily locked. Please try again later.');
      }
      if (!user.isPhoneVerified) {
        user.isPhoneVerified = true;
        await user.save();
      }
    }

    const { AuthService } = await import('./auth.service.js');
    const { accessToken, refreshToken } = await AuthService.createSessionTokens(user, context);

    const emailStr = user.email || '';

    return {
      user: {
        id: user._id.toString(),
        email: emailStr,
        displayEmail: emailStr,
        hasRealEmail: Boolean(emailStr),
        name: user.name,
        role: user.role,
        phone: user.phone,
        hasPhone: Boolean(user.phone && user.phone.trim()),
        avatarUrl: user.avatarUrl || '',
        mustChangePassword: false,
        isEmailVerified: Boolean(emailStr && user.isEmailVerified),
        isPhoneVerified: Boolean(user.isPhoneVerified && user.phone),
        preferredLanguage: user.preferredLanguage ?? null,
      },
      accessToken,
      refreshToken,
    };
  }
}
