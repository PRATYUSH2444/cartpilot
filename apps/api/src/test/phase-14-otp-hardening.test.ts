import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import request from 'supertest';
import {
  normalizeIndianPhone,
  tryNormalizeIndianPhone,
  toIndian10Digits,
  maskIndianPhone,
  formatIndianPhoneDisplay,
} from '@cartpilot/shared/phone';
import { createApp } from '../app.js';
import { setupTestDatabase, teardownTestDatabase } from './setup.js';
import { resetRateLimits } from '../common/middleware/rate-limiter.js';
import { env } from '../config/env.config.js';
import { UserModel } from '../modules/users/user.model.js';
import { OtpVerificationModel } from '../modules/auth/otp.model.js';
import { WalletModel } from '../modules/wallet/wallet.model.js';
import { WalletTransactionModel } from '../modules/wallet/wallet-transaction.model.js';
import { WalletService } from '../modules/wallet/wallet.service.js';
import { TwilioSmsService } from '../modules/sms/twilio-sms.service.js';

describe('Phase 5A — Phone Identity Normalizer & Hardened 6-Digit OTP Suite', () => {
  const app = createApp();

  beforeAll(async () => {
    await setupTestDatabase();
  }, 60000);

  afterAll(async () => {
    await teardownTestDatabase();
  });

  beforeEach(async () => {
    await resetRateLimits();
    await OtpVerificationModel.deleteMany({});
  });

  it('0. Normalizes all Indian +91 formats and rejects non-Indian numbers consistently', () => {
    expect(normalizeIndianPhone('8409826244')).toBe('+918409826244');
    expect(normalizeIndianPhone('08409826244')).toBe('+918409826244');
    expect(normalizeIndianPhone('918409826244')).toBe('+918409826244');
    expect(normalizeIndianPhone('+91 84098-26244')).toBe('+918409826244');
    expect(toIndian10Digits('+918409826244')).toBe('8409826244');
    expect(formatIndianPhoneDisplay('+918409826244')).toBe('+91 84098 26244');
    expect(maskIndianPhone('+918409826244', 'log')).toBe('+91******6244');
    expect(tryNormalizeIndianPhone('+14155552671')).toBeNull();
    expect(tryNormalizeIndianPhone('5123456789')).toBeNull();
    expect(() => normalizeIndianPhone('12345')).toThrow();
  });

  it('1. Auto-creates phone shopper without email on first 6-digit OTP verify & blocks prod dev fallback', async () => {
    const rawInput = '09876500911';
    const canonical = '+919876500911';
    await UserModel.deleteMany({ phone: canonical });

    const sendRes = await request(app).post('/api/v1/auth/phone/send-otp').send({
      phone: rawInput,
      purpose: 'PHONE_LOGIN',
    });

    expect(sendRes.status).toBe(200);
    expect(sendRes.body.data.phone).toBe(canonical);
    expect(sendRes.body.data.cooldownSeconds).toBe(30);
    expect(sendRes.body.data.otpLength).toBe(6);
    expect(sendRes.body.data.simulatedCode).toMatch(/^\d{6}$/);

    // Production safety: dev fallback code is physically impossible if NODE_ENV === 'production'
    const prevEnv = env.NODE_ENV;
    const prevIsProd = env.isProduction;
    try {
      (env as { NODE_ENV: string }).NODE_ENV = 'production';
      (env as { isProduction: boolean }).isProduction = true;
      const sendProd = await request(app)
        .post('/api/v1/auth/phone/send-otp')
        .set('Origin', env.CORS_ORIGIN.split(',')[0]!.trim())
        .send({
          phone: '9876500912',
          purpose: 'PHONE_LOGIN',
        });
      expect(sendProd.status).toBe(400);
      expect(sendProd.body.data?.simulatedCode).toBeUndefined();
    } finally {
      (env as { NODE_ENV: string }).NODE_ENV = prevEnv;
      (env as { isProduction: boolean }).isProduction = prevIsProd;
    }

    // Immediate resend within 30s cooldown returns 429 with structured active-OTP metadata
    const cooldownRes = await request(app).post('/api/v1/auth/phone/send-otp').send({
      phone: canonical,
      purpose: 'PHONE_LOGIN',
    });
    expect(cooldownRes.status).toBe(429);
    expect(cooldownRes.body.error?.code).toBe('OTP_COOLDOWN_ACTIVE');
    expect(cooldownRes.body.error?.details?.hasActiveOtp).toBe(true);
    expect(cooldownRes.body.error?.details?.waitSeconds).toBeGreaterThan(0);

    // Non-Indian numbers rejected
    const intlRes = await request(app).post('/api/v1/auth/phone/send-otp').send({
      phone: '+14155552671',
      purpose: 'PHONE_LOGIN',
    });
    expect(intlRes.status).toBe(400);

    // Complete 6-digit OTP login
    const loginRes = await request(app).post('/api/v1/auth/phone/login').send({
      phone: canonical,
      code: sendRes.body.data.simulatedCode,
    });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.data.user.phone).toBe(canonical);
    expect(loginRes.body.data.user.email).toBe('');
    expect(loginRes.body.data.user.hasRealEmail).toBe(false);

    const dbUser = await UserModel.findOne({ phone: canonical }).lean();
    expect(dbUser).not.toBeNull();
    expect(dbUser?.email).toBeUndefined();
    expect(dbUser?.isPhoneVerified).toBe(true);
  });

  it('2. Locks phone for 15 minutes after 5 wrong OTP attempts & enforces <=5/hr/phone and <=20/hr/IP', async () => {
    const lockPhone = '+919876500922';
    const sendRes = await request(app).post('/api/v1/auth/phone/send-otp').send({
      phone: lockPhone,
      purpose: 'PHONE_LOGIN',
    });
    expect(sendRes.status).toBe(200);

    // 4 wrong attempts -> 400
    for (let i = 1; i <= 4; i++) {
      const bad = await request(app).post('/api/v1/auth/phone/login').send({
        phone: lockPhone,
        code: '000001',
      });
      expect(bad.status).toBe(400);
      expect(bad.body.error?.message).toContain(`${5 - i} attempt`);
    }

    // 5th wrong attempt -> 429 15-minute lockout
    const lockRes = await request(app).post('/api/v1/auth/phone/login').send({
      phone: lockPhone,
      code: '000001',
    });
    expect(lockRes.status).toBe(429);
    expect(lockRes.body.error?.message).toMatch(/15 minutes/i);

    // Subsequent send-otp while locked also fails with 429
    const blockedSend = await request(app).post('/api/v1/auth/phone/send-otp').send({
      phone: lockPhone,
      purpose: 'PHONE_LOGIN',
    });
    expect(blockedSend.status).toBe(429);

    await resetRateLimits();

    // Enforce <=5 sends/hr per phone
    const throttledPhone = '+919876500933';
    for (let i = 0; i < 5; i++) {
      await OtpVerificationModel.deleteMany({ phone: throttledPhone });
      const r = await request(app)
        .post('/api/v1/auth/phone/send-otp')
        .set('x-test-rate-limit', '1')
        .send({ phone: throttledPhone, purpose: 'PHONE_LOGIN' });
      expect(r.status).toBe(200);
    }
    const sixthPhoneRes = await request(app)
      .post('/api/v1/auth/phone/send-otp')
      .set('x-test-rate-limit', '1')
      .send({ phone: throttledPhone, purpose: 'PHONE_LOGIN' });
    expect(sixthPhoneRes.status).toBe(429);

    await resetRateLimits();

    // Enforce <=20 requests/hr per IP across distinct numbers
    for (let i = 0; i < 20; i++) {
      const p = `+91987651${String(1000 + i)}`;
      const r = await request(app)
        .post('/api/v1/auth/phone/send-otp')
        .set('x-test-rate-limit', '1')
        .send({ phone: p, purpose: 'PHONE_LOGIN' });
      expect(r.status).toBe(200);
    }
    const twentyFirstIp = await request(app)
      .post('/api/v1/auth/phone/send-otp')
      .set('x-test-rate-limit', '1')
      .send({ phone: '+919876599999', purpose: 'PHONE_LOGIN' });
    expect(twentyFirstIp.status).toBe(429);
  });

  it('3. Race-safe concurrent OTP verification creates 1 user & 1 welcome bonus credit + WebOTP SMS format', async () => {
    const racePhone = '+919876500977';
    await UserModel.deleteMany({ phone: racePhone });

    const sendRes = await request(app).post('/api/v1/auth/phone/send-otp').send({
      phone: racePhone,
      purpose: 'PHONE_LOGIN',
    });
    expect(sendRes.status).toBe(200);
    const otpCode = sendRes.body.data.simulatedCode;
    expect(otpCode).toMatch(/^\d{6}$/);

    // Fire two simultaneous verify requests with the same single-use OTP
    const [r1, r2] = await Promise.all([
      request(app).post('/api/v1/auth/phone/login').send({ phone: racePhone, code: otpCode }),
      request(app).post('/api/v1/auth/phone/login').send({ phone: racePhone, code: otpCode }),
    ]);

    const statuses = [r1.status, r2.status].sort();
    expect(statuses).toEqual([200, 400]);

    const winningBody = r1.status === 200 ? r1.body : r2.body;
    const userId = winningBody.data.user.id;
    expect(await UserModel.countDocuments({ phone: racePhone })).toBe(1);

    // Concurrent getOrCreateWallet calls must issue exactly ONE welcome credit
    const [w1, w2] = await Promise.all([
      WalletService.getOrCreateWallet(userId),
      WalletService.getOrCreateWallet(userId),
    ]);
    expect(w1.wallet.balancePaise).toBe(10000);
    expect(w2.wallet.balancePaise).toBe(10000);
    expect(
      await WalletTransactionModel.countDocuments({
        userId,
        type: 'PROMO_CREDIT',
        referenceId: 'WELCOME_BONUS',
      })
    ).toBe(1);
    expect(await WalletModel.countDocuments({ userId })).toBe(1);

    // Returning user login reuses existing account without creating duplicate or adding 2nd welcome bonus
    await OtpVerificationModel.deleteMany({ phone: racePhone });
    const sendAgain = await request(app).post('/api/v1/auth/phone/send-otp').send({
      phone: racePhone,
      purpose: 'PHONE_LOGIN',
    });
    const loginAgain = await request(app).post('/api/v1/auth/phone/login').send({
      phone: racePhone,
      code: sendAgain.body.data.simulatedCode,
    });
    expect(loginAgain.status).toBe(200);
    expect(loginAgain.body.data.user.id).toBe(userId);
    const walletAfter = await WalletService.getOrCreateWallet(userId);
    expect(walletAfter.wallet.balancePaise).toBe(10000);

    // SMS carrier body appends @<domain> #<code> on final line for WebOTP autofill
    vi.spyOn(TwilioSmsService, 'isTwilioConfigured').mockReturnValue(true);
    const sendSmsSpy = vi
      .spyOn(TwilioSmsService, 'sendSms')
      .mockResolvedValue({ success: true, sid: 'SM_WEBOTP_TEST', carrier: 'TWILIO' });
    await OtpVerificationModel.deleteMany({ phone: '+919876500988' });
    await request(app).post('/api/v1/auth/phone/send-otp').send({
      phone: '+919876500988',
      purpose: 'PHONE_LOGIN',
    });
    expect(sendSmsSpy).toHaveBeenCalledTimes(1);
    const dispatchedBody = sendSmsSpy.mock.calls[0]?.[0]?.body || '';
    expect(dispatchedBody).toMatch(/\n@[a-z0-9.-]+ #\d{6}$/i);
    vi.restoreAllMocks();
  });

  it('4. Hides simulatedCode when ALLOW_DEV_OTP=false in development, completes email verify without duplicate accounts, and allows phone-verified checkout', async () => {
    const devPhone = '+919876500933';
    const testEmail = 'shopper.verify.e2e@cartpilot.in';
    await UserModel.deleteMany({ $or: [{ phone: devPhone }, { email: testEmail }] });
    await OtpVerificationModel.deleteMany({ phone: devPhone });

    // In development with ALLOW_DEV_OTP=false, simulatedCode must NOT be exposed in HTTP response
    const prevNodeEnv = env.NODE_ENV;
    const prevAllowDevOtp = env.ALLOW_DEV_OTP;
    try {
      (env as { NODE_ENV: string }).NODE_ENV = 'development';
      (env as { ALLOW_DEV_OTP: boolean }).ALLOW_DEV_OTP = false;
      const devSend = await request(app).post('/api/v1/auth/phone/send-otp').send({
        phone: devPhone,
        purpose: 'PHONE_LOGIN',
      });
      expect(devSend.status).toBe(200);
      expect(devSend.body.data.simulatedCode).toBeUndefined();
      expect(devSend.body.data.message).not.toMatch(/Dev fallback/i);
    } finally {
      (env as { NODE_ENV: string }).NODE_ENV = prevNodeEnv;
      (env as { ALLOW_DEV_OTP: boolean }).ALLOW_DEV_OTP = prevAllowDevOtp;
    }

    // Reset OTP and log in via test mode OTP
    await OtpVerificationModel.deleteMany({ phone: devPhone });
    const sendRes = await request(app).post('/api/v1/auth/phone/send-otp').send({
      phone: devPhone,
      purpose: 'PHONE_LOGIN',
    });
    expect(sendRes.status).toBe(200);
    const loginRes = await request(app).post('/api/v1/auth/phone/login').send({
      phone: devPhone,
      code: sendRes.body.data.simulatedCode,
    });
    expect(loginRes.status).toBe(200);
    const shopperToken = loginRes.body.data.accessToken as string;
    const shopperId = loginRes.body.data.user.id as string;

    // Phone-verified shopper without email MUST NOT be blocked by 403 EMAIL_VERIFICATION_REQUIRED when flag is off
    const { ProductModel } = await import('../modules/catalog/product.model.js');
    const prod = await ProductModel.findOne({ isActive: true, availableStock: { $gt: 2 } }).lean();
    expect(prod).not.toBeNull();
    await request(app)
      .post('/api/v1/cart/items')
      .set('Authorization', `Bearer ${shopperToken}`)
      .send({ productId: prod!._id.toString(), quantity: 1 });

    const checkoutRes = await request(app)
      .post('/api/v1/checkout/initiate')
      .set('Authorization', `Bearer ${shopperToken}`)
      .send({
        paymentMethod: 'COD',
        deliverySlot: 'Morning Slot (6:00 AM - 10:00 AM)',
        shippingAddress: {
          name: 'Test Shopper',
          phone: devPhone,
          street: 'Kankarbagh Main Road',
          city: 'Patna',
          state: 'Bihar',
          postalCode: '800020',
        },
      });
    expect(checkoutRes.status).toBe(201);

    // Link email and verify via /auth/email/send-verification + /auth/email/verify on the SAME user
    const updateRes = await request(app)
      .put('/api/v1/users/profile')
      .set('Authorization', `Bearer ${shopperToken}`)
      .send({ email: testEmail, name: 'Verified Shopper' });
    expect(updateRes.status).toBe(200);
    expect(updateRes.body.data.id).toBe(shopperId);
    expect(updateRes.body.data.isEmailVerified).toBe(false);

    const emailSendRes = await request(app)
      .post('/api/v1/auth/email/send-verification')
      .set('Authorization', `Bearer ${shopperToken}`);
    expect(emailSendRes.status).toBe(200);
    expect(emailSendRes.body.data.simulatedCode).toMatch(/^\d{6}$/);

    const emailVerifyRes = await request(app)
      .post('/api/v1/auth/email/verify')
      .set('Authorization', `Bearer ${shopperToken}`)
      .send({ code: emailSendRes.body.data.simulatedCode });
    expect(emailVerifyRes.status).toBe(200);
    expect(emailVerifyRes.body.data.isEmailVerified).toBe(true);
    expect(await UserModel.countDocuments({ phone: devPhone })).toBe(1);
    expect(await UserModel.countDocuments({ email: testEmail })).toBe(1);
  });

  it('5. Rolls back orphan OTP record and preserves quota when Twilio Trial rejects unverified number (21608)', async () => {
    const trialPhone = '+919334708547';
    await OtpVerificationModel.deleteMany({ phone: trialPhone });

    vi.spyOn(TwilioSmsService, 'isTwilioConfigured').mockReturnValue(true);
    vi.spyOn(TwilioSmsService, 'sendSms').mockResolvedValue({
      success: false,
      errorCode: 'SMS_TRIAL_UNVERIFIED',
      twilioCode: 21608,
      error: `Twilio Trial Account: ${trialPhone} is unverified.`,
    });

    const res = await request(app).post('/api/v1/auth/phone/send-otp').send({
      phone: '9334708547',
      purpose: 'PHONE_LOGIN',
    });

    expect(res.status).toBe(400);
    expect(res.body.error?.code).toBe('SMS_TRIAL_UNVERIFIED');
    // Must not leave an orphan OTP record that causes a false 30s cooldown on immediate retry
    expect(await OtpVerificationModel.countDocuments({ phone: trialPhone })).toBe(0);

    vi.restoreAllMocks();
  });
});
