import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { Webhook } from 'svix';
import { createApp } from '../app.js';
import { setupTestDatabase, teardownTestDatabase } from './setup.js';
import { resetRateLimits } from '../common/middleware/rate-limiter.js';
import { env } from '../config/env.config.js';
import { UserModel } from '../modules/users/user.model.js';
import { ProductModel } from '../modules/catalog/product.model.js';
import { WalletModel } from '../modules/wallet/wallet.model.js';
import { StaffInvitationModel } from '../modules/merchants/staff-invitation.model.js';
import { OtpService } from '../modules/auth/otp.service.js';
import { RazorpayGateway } from '../modules/payments/razorpay.gateway.js';
import { PaymentModel } from '../modules/payments/payment.model.js';

describe('Phase 1 — P0 Security Exploit Reproduction & Regression Suite', () => {
  const app = createApp();
  let customerToken: string;
  let customerId: string;
  let merchantOwnerToken: string;

  beforeAll(async () => {
    await setupTestDatabase();
    resetRateLimits();

    // Register a fresh customer
    const custReg = await request(app).post('/api/v1/auth/register').send({
      name: 'Victim Shopper',
      email: 'p1.victim@cartpilot.test',
      password: 'VictimPassword123!',
    });
    expect(custReg.status).toBe(201);
    customerToken = custReg.body.data.accessToken;
    customerId = custReg.body.data.user.id;

    // Look up seeded approved merchant owner
    const merchLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'merchant@freshgrocers.com',
      password: 'Merchant1234!',
    });
    expect(merchLogin.status).toBe(200);
    merchantOwnerToken = merchLogin.body.data.accessToken;
  }, 60000);

  afterAll(async () => {
    await teardownTestDatabase();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // ── SEC-P0-01: Unauthenticated Account Takeover via POST /api/v1/auth/sync ──
  it('SEC-P0-01: rejects unauthenticated POST /auth/sync account takeover attempts (401)', async () => {
    const adminBefore = await UserModel.findOne({ email: 'admin@cartpilot.com' });
    expect(adminBefore).not.toBeNull();

    const exploitRes = await request(app).post('/api/v1/auth/sync').send({
      clerkUserId: 'user_attacker_hijack_999',
      email: 'admin@cartpilot.com',
      role: 'ADMIN',
    });

    expect(exploitRes.status).toBe(401);
    expect(exploitRes.body.data?.accessToken).toBeUndefined();

    const adminAfter = await UserModel.findOne({ email: 'admin@cartpilot.com' });
    expect(adminAfter?.clerkUserId).not.toBe('user_attacker_hijack_999');
  });

  // ── SEC-P0-02: Merchant Staff Invite Privilege Escalation & Token Leak ──
  it('SEC-P0-02: blocks raw inviteToken leak, unapproved merchant invites, ADMIN invite targets, and passwordless existing-user invite takeover', async () => {
    // 1. Apply for a brand-new unapproved merchant
    const applyRes = await request(app).post('/api/v1/merchants/apply').send({
      storeName: 'Rogue Shell Store',
      ownerName: 'Rogue Attacker',
      email: 'rogue.owner@cartpilot.test',
      password: 'RoguePassword123!',
      phone: '9876500111',
      street: '1 Rogue Lane',
      city: 'Bengaluru',
      state: 'Karnataka',
      postalCode: '560103',
      vegetarianDeclaration: true,
    });
    expect(applyRes.status).toBe(201);
    const pendingToken = applyRes.body.data.accessToken;

    // Inviting staff on a PENDING_APPROVAL merchant must be rejected
    const pendingInviteRes = await request(app)
      .post('/api/v1/merchants/staff/invite')
      .set('Authorization', `Bearer ${pendingToken}`)
      .send({
        name: 'Rogue Staff',
        email: 'rogue.staff@cartpilot.test',
        permissions: ['orders.update'],
      });
    expect(pendingInviteRes.status).toBeGreaterThanOrEqual(400);

    // 2. Even on an APPROVED merchant: inviting an ADMIN account must be rejected
    const adminTargetRes = await request(app)
      .post('/api/v1/merchants/staff/invite')
      .set('Authorization', `Bearer ${merchantOwnerToken}`)
      .send({
        name: 'Target Admin',
        email: 'admin@cartpilot.com',
        permissions: ['orders.update'],
      });
    expect(adminTargetRes.status).toBe(403);

    // 3. Inviting a valid new staff email must NOT return raw inviteToken in HTTP response
    const cleanInviteRes = await request(app)
      .post('/api/v1/merchants/staff/invite')
      .set('Authorization', `Bearer ${merchantOwnerToken}`)
      .send({
        name: 'Honest Staff',
        email: 'honest.staff@cartpilot.test',
        permissions: ['orders.update'],
      });
    expect(cleanInviteRes.status).toBe(201);
    expect(cleanInviteRes.body.data.inviteToken).toBeUndefined();
    expect(cleanInviteRes.body.data.devInviteLink).toBeUndefined();

    // 4. Existing user invite acceptance must fail if existing user's password does NOT match
    await request(app)
      .post('/api/v1/merchants/staff/invite')
      .set('Authorization', `Bearer ${merchantOwnerToken}`)
      .send({
        name: 'Existing Shopper',
        email: 'p1.victim@cartpilot.test',
        permissions: ['orders.update'],
      });
    const inv = await StaffInvitationModel.findOne({
      email: 'p1.victim@cartpilot.test',
      isAccepted: false,
    });
    expect(inv).not.toBeNull();
    // Create a known raw token hash manually only to test acceptStaffInvite password enforcement against existing user
    const crypto = await import('crypto');
    const rawToken = crypto.randomBytes(16).toString('hex');
    inv!.tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    await inv!.save();

    const wrongPwdAccept = await request(app).post('/api/v1/merchants/staff/accept-invite').send({
      token: rawToken,
      password: 'NotVictimsPassword123!',
    });
    expect(wrongPwdAccept.status).toBe(401);
  });

  // ── SEC-P0-03: Free Unlimited Wallet Credit via POST /users/wallet/top-up ──
  it('SEC-P0-03: rejects legacy unverified POST /users/wallet/top-up free money exploit', async () => {
    const beforeWallet = await WalletModel.findOne({
      userId: new mongoose.Types.ObjectId(customerId),
    });
    const beforeBalance = beforeWallet?.balancePaise ?? 0;

    const exploitRes = await request(app)
      .post('/api/v1/users/wallet/top-up')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ amountPaise: 9999999 });

    expect([403, 404, 410]).toContain(exploitRes.status);

    const afterWallet = await WalletModel.findOne({
      userId: new mongoose.Types.ObjectId(customerId),
    });
    expect(afterWallet?.balancePaise ?? 0).toBe(beforeBalance);
  });

  // ── SEC-P0-04: Production Payment Signature Bypass & COD Method Spoof ──
  it('SEC-P0-04: rejects sim_/test_/simulated_test_signature in production & blocks cod_ spoof on online orders', async () => {
    await UserModel.updateOne(
      { _id: customerId },
      { isPhoneVerified: true, isEmailVerified: true }
    );
    const product = await ProductModel.findOne({ isActive: true });
    expect(product).not.toBeNull();

    await request(app)
      .put('/api/v1/mandate')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ autoApproveUpToPaise: 500000, requireExplicitApproval: false });

    await request(app)
      .post('/api/v1/cart/items')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ productId: product!._id.toString(), quantity: 1 });

    // Create online RAZORPAY order
    const initRes = await request(app)
      .post('/api/v1/checkout/initiate')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        deliverySlot: 'morning',
        paymentMethod: 'RAZORPAY',
        shippingAddress: {
          name: 'Victim Shopper',
          phone: '+919876543210',
          street: '100 Bellandur Ring Rd',
          city: 'Bengaluru',
          state: 'Karnataka',
          postalCode: '560103',
        },
      });
    expect(initRes.status).toBe(201);
    const ordId = initRes.body.data.order._id;
    const rzpOrderId = initRes.body.data.razorpay.orderId;

    const prevNodeEnv = env.NODE_ENV;
    const prevIsProd = env.isProduction;
    const prevKeyId = env.RAZORPAY_KEY_ID;
    const prevKeySecret = env.RAZORPAY_KEY_SECRET;

    try {
      env.NODE_ENV = 'production';
      env.isProduction = true;
      env.RAZORPAY_KEY_ID = 'rzp_live_RealProdKey1234';
      env.RAZORPAY_KEY_SECRET = 'real_live_razorpay_secret_key_xyz';

      // 1. simulated_test_signature must fail HMAC in production
      const simBypassRes = await request(app)
        .post('/api/v1/payments/verify')
        .set('Origin', env.CORS_ORIGIN.split(',')[0] || 'http://localhost:5173')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          orderId: ordId,
          razorpayOrderId: rzpOrderId,
          razorpayPaymentId: 'cod_spoof_payment_123',
          razorpaySignature: 'simulated_test_signature',
        });

      expect(simBypassRes.status).toBe(400);

      // 2. RazorpayGateway.verifyPaymentSignature must not accept sim_ / empty secrets in production
      const gateway = new RazorpayGateway();
      expect(gateway.verifyPaymentSignature('order_sim_1', 'pay_1', 'sig_sim_1')).toBe(false);

      // 3. Payment method must remain DB-authoritative ('RAZORPAY'), never spoofed to 'COD' via razorpayPaymentId
      const pmt = await PaymentModel.findOne({
        orderId: new mongoose.Types.ObjectId(ordId),
      }).lean();
      expect(pmt?.method).not.toBe('COD');
    } finally {
      env.NODE_ENV = prevNodeEnv;
      env.isProduction = prevIsProd;
      env.RAZORPAY_KEY_ID = prevKeyId;
      env.RAZORPAY_KEY_SECRET = prevKeySecret;
    }
  });

  // ── SEC-P0-05: Hardcoded Admin1234! Backdoor, Auto-Unsuspend & MFA/OTP Code Leaks ──
  it('SEC-P0-05: removes hardcoded Admin1234! backdoor, auto-unsuspend, and production OTP/MFA code leaks', async () => {
    const customAdminHash = await bcrypt.hash('UltraUniqueAdminSecret99!', 12);
    const suspendedAdmin = await UserModel.findOneAndUpdate(
      { email: 'admin@cartpilot.com' },
      {
        passwordHash: customAdminHash,
        isSuspended: true,
        suspensionReason: 'Security audit lock',
      },
      { returnDocument: 'after' }
    );
    expect(suspendedAdmin).not.toBeNull();

    // Suspended admin MUST NOT be unsuspended automatically by attempting login
    const suspendedRes = await request(app).post('/api/v1/auth/admin/login').send({
      email: 'admin@cartpilot.com',
      password: 'UltraUniqueAdminSecret99!',
    });
    expect(suspendedRes.status).toBe(403);

    // Unsuspend legitimately; verify hardcoded backdoor password ('Admin1234!' / 'AdminPassword123!') fails!
    await UserModel.updateOne(
      { email: 'admin@cartpilot.com' },
      { isSuspended: false, suspensionReason: null }
    );
    const backdoorRes = await request(app).post('/api/v1/auth/admin/login').send({
      email: 'admin@cartpilot.com',
      password: 'Admin1234!',
    });
    expect(backdoorRes.status).toBe(401);

    // In production mode, simulatedMfaCode & OTP simulatedCode MUST NEVER be leaked in HTTP responses
    const prevNodeEnv = env.NODE_ENV;
    const prevIsProd = env.isProduction;
    const prevAllowDevOtp = env.ALLOW_DEV_OTP;
    try {
      env.NODE_ENV = 'production';
      env.isProduction = true;
      env.ALLOW_DEV_OTP = false;

      const prodMfaRes = await request(app)
        .post('/api/v1/auth/admin/login')
        .set('Origin', env.CORS_ORIGIN.split(',')[0] || 'http://localhost:5173')
        .send({
          email: 'admin@cartpilot.com',
          password: 'UltraUniqueAdminSecret99!',
        });
      expect(prodMfaRes.status).toBe(200);
      expect(prodMfaRes.body.data.simulatedMfaCode).toBeUndefined();

      await expect(OtpService.sendOtp('+919876543299', 'PHONE_LOGIN')).rejects.toThrow(
        /SMS OTP carrier is not configured/i
      );
    } finally {
      env.NODE_ENV = prevNodeEnv;
      env.isProduction = prevIsProd;
      env.ALLOW_DEV_OTP = prevAllowDevOtp;
      // Restore seeded hash cleanly for subsequent tests
      const restoreHash = await bcrypt.hash('Admin1234!', 10);
      await UserModel.updateOne({ email: 'admin@cartpilot.com' }, { passwordHash: restoreHash });
    }
  });

  // ── SEC-P0-06: Global *.vercel.app CORS + CSRF Wildcard Rejection ──
  it('SEC-P0-06: rejects arbitrary *.vercel.app attacker domains from CORS and CSRF-protected mutations', async () => {
    const evilOrigin = 'https://evil-phishing-clone.vercel.app';

    const preflightRes = await request(app)
      .options('/api/v1/cart/items')
      .set('Origin', evilOrigin)
      .set('Access-Control-Request-Method', 'POST');

    expect(preflightRes.headers['access-control-allow-origin']).toBeUndefined();

    const csrfRes = await request(app)
      .post('/api/v1/cart/items')
      .set('Origin', evilOrigin)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ productId: new mongoose.Types.ObjectId().toString(), quantity: 1 });

    expect(csrfRes.status).toBe(403);
    expect(csrfRes.body.error.code).toBe('FORBIDDEN');
  });

  // ── SEC-P0-07: Unverified Clerk SMS Webhook Rejection ──
  it('SEC-P0-07: fails closed on /webhooks/clerk-sms when secret is unset or Svix signature is invalid', async () => {
    const prevSmsSecret = env.CLERK_SMS_WEBHOOK_SECRET;
    const prevWebhookSecret = env.CLERK_WEBHOOK_SECRET;

    try {
      // 1. Secret unset -> fail closed
      env.CLERK_SMS_WEBHOOK_SECRET = '';
      env.CLERK_WEBHOOK_SECRET = '';

      const unsignedPayload = JSON.stringify({
        type: 'sms.created',
        data: { id: 'sms_evil_1', to_phone_number: '+919876543210', message: 'Phish OTP 1234' },
      });

      const unsetRes = await request(app)
        .post('/api/v1/webhooks/clerk-sms')
        .set('Content-Type', 'application/json')
        .send(unsignedPayload);
      expect(unsetRes.status).toBeGreaterThanOrEqual(400);

      // 2. Secret configured, forged signature -> 401
      const testSecret = `whsec_${Buffer.from('test_clerk_sms_secret_32_bytes_min').toString('base64')}`;
      env.CLERK_SMS_WEBHOOK_SECRET = testSecret;

      const forgedRes = await request(app)
        .post('/api/v1/webhooks/clerk-sms')
        .set('Content-Type', 'application/json')
        .set('svix-id', 'msg_forged')
        .set('svix-timestamp', `${Math.floor(Date.now() / 1000)}`)
        .set('svix-signature', 'v1,invalidSignatureBase64==')
        .send(unsignedPayload);
      expect(forgedRes.status).toBe(401);

      // 3. Valid Svix signature -> accepted cleanly
      const wh = new Webhook(testSecret);
      const validPayload = JSON.stringify({
        type: 'sms.created',
        data: {
          id: `sms_valid_${Date.now()}`,
          to_phone_number: '+919988776655',
          message: 'Your code is 123456',
        },
      });
      const msgId = `msg_${Date.now()}`;
      const ts = new Date();
      const sig = wh.sign(msgId, ts, validPayload);

      const validRes = await request(app)
        .post('/api/v1/webhooks/clerk-sms')
        .set('Content-Type', 'application/json')
        .set('svix-id', msgId)
        .set('svix-timestamp', `${Math.floor(ts.getTime() / 1000)}`)
        .set('svix-signature', sig)
        .send(validPayload);
      expect(validRes.status).toBe(200);
      expect(validRes.body.dispatched).toBe(true);
    } finally {
      env.CLERK_SMS_WEBHOOK_SECRET = prevSmsSecret;
      env.CLERK_WEBHOOK_SECRET = prevWebhookSecret;
    }
  });
});
