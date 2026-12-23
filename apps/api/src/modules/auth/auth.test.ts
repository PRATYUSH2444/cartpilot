import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../../app.js';
import { setupTestDatabase, teardownTestDatabase } from '../../test/setup.js';

describe('Auth & Session Lifecycle Integration Tests', () => {
  const app = createApp();

  beforeAll(async () => {
    await setupTestDatabase();
  }, 60000);

  afterAll(async () => {
    await teardownTestDatabase();
  });

  describe('Retired Password Registration & Stale Deleted-User Sessions', () => {
    it('should return 410 Gone for retired /api/v1/auth/register endpoint', async () => {
      const res = await request(app).post('/api/v1/auth/register').send({
        email: 'newuser@example.com',
        password: 'P@ssw0rdSecure!2026',
        name: 'Aarav Gupta',
        role: 'CUSTOMER',
      });

      expect(res.status).toBe(410);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('ENDPOINT_GONE');
    });

    it('should return clean 401 (never 500) on /auth/me and /auth/refresh for deleted shopper tokens', async () => {
      const sendRes = await request(app).post('/api/v1/auth/phone/send-otp').send({
        phone: '+919876543990',
        purpose: 'PHONE_LOGIN',
      });
      const loginRes = await request(app).post('/api/v1/auth/phone/login').send({
        phone: '+919876543990',
        code: sendRes.body.data.simulatedCode,
      });
      expect(loginRes.status).toBe(200);
      const staleAccess = loginRes.body.data.accessToken;
      const staleRefresh = loginRes.body.data.refreshToken;
      const deletedId = loginRes.body.data.user.id;

      const { UserModel } = await import('../users/user.model.js');
      await UserModel.deleteOne({ _id: deletedId });

      const meRes = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${staleAccess}`);
      expect(meRes.status).toBe(401);

      const refRes = await request(app)
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: staleRefresh });
      expect(refRes.status).toBe(401);
    });
  });

  describe('User Login & Authentication', () => {
    it('should authenticate seeded customer with valid credentials', async () => {
      const res = await request(app).post('/api/v1/auth/login').send({
        email: 'customer@example.com',
        password: 'Customer1234!',
      });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.user.role).toBe('CUSTOMER');
      expect(res.body.data.accessToken).toBeDefined();
    });

    it('should reject login with wrong password (401 Unauthorized)', async () => {
      const res = await request(app).post('/api/v1/auth/login').send({
        email: 'customer@example.com',
        password: 'WrongPassword!',
      });

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('UNAUTHORIZED');
    });

    it('should access /auth/me with valid Bearer token', async () => {
      const loginRes = await request(app).post('/api/v1/auth/login').send({
        email: 'customer@example.com',
        password: 'Customer1234!',
      });

      const token = loginRes.body.data.accessToken;

      const profileRes = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${token}`);

      expect(profileRes.status).toBe(200);
      expect(profileRes.body.success).toBe(true);
      expect(profileRes.body.data.email).toBe('customer@example.com');
      expect(profileRes.body.data.name).toBe('Priya Sharma (Shopper)');
    });

    it('should reject /auth/me request without token (401 Unauthorized)', async () => {
      const res = await request(app).get('/api/v1/auth/me');

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });
  });

  describe('Session Token Rotation & Logout', () => {
    it('should refresh access token using cookie', async () => {
      const loginRes = await request(app).post('/api/v1/auth/login').send({
        email: 'admin@cartpilot.com',
        password: 'Admin1234!',
      });

      const cookies = loginRes.headers['set-cookie'];
      expect(cookies).toBeDefined();

      const refreshRes = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Cookie', cookies as unknown as string[]);

      expect(refreshRes.status).toBe(200);
      expect(refreshRes.body.success).toBe(true);
      expect(refreshRes.body.data.accessToken).toBeDefined();
    });

    it('should invalidate session upon logout', async () => {
      const loginRes = await request(app).post('/api/v1/auth/login').send({
        email: 'customer@example.com',
        password: 'Customer1234!',
      });

      const token = loginRes.body.data.accessToken;
      const cookies = loginRes.headers['set-cookie'];

      const logoutRes = await request(app)
        .post('/api/v1/auth/logout')
        .set('Authorization', `Bearer ${token}`)
        .set('Cookie', cookies as unknown as string[]);

      expect(logoutRes.status).toBe(200);
      expect(logoutRes.body.success).toBe(true);

      // Attempting to refresh with old cookie must now fail
      const failedRefresh = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Cookie', cookies as unknown as string[]);

      expect(failedRefresh.status).toBe(401);
      expect(['UNAUTHORIZED', 'TOKEN_REUSE_DETECTED']).toContain(failedRefresh.body.error.code);
    });
  });

  describe('Milestone 1: Decommissioned Clerk Endpoints & Role-Based Access Isolation', () => {
    it('should return 404 for decommissioned /auth/sync Clerk endpoint', async () => {
      const syncRes = await request(app)
        .post('/api/v1/auth/sync')
        .set('Authorization', 'Bearer forged')
        .send({ role: 'ADMIN' });

      expect(syncRes.status).toBe(404);
    });

    it('should reject a shopper attempting to access merchant-only endpoints (403 Forbidden)', async () => {
      const loginRes = await request(app).post('/api/v1/auth/login').send({
        email: 'customer@example.com',
        password: 'Customer1234!',
      });
      const customerToken = loginRes.body.data.accessToken;

      const merchantRes = await request(app)
        .get('/api/v1/merchants/my-store')
        .set('Authorization', `Bearer ${customerToken}`);

      expect(merchantRes.status).toBe(403);
      expect(merchantRes.body.success).toBe(false);
    });

    it('should reject a shopper attempting to access admin endpoints (403 Forbidden)', async () => {
      const loginRes = await request(app).post('/api/v1/auth/login').send({
        email: 'customer@example.com',
        password: 'Customer1234!',
      });
      const customerToken = loginRes.body.data.accessToken;

      const adminRes = await request(app)
        .get('/api/v1/system/integrations')
        .set('Authorization', `Bearer ${customerToken}`);

      expect(adminRes.status).toBe(403);
      expect(adminRes.body.success).toBe(false);
    });
  });

  describe('Milestone 2: Shopper Onboarding & Email Verification Enforcement', () => {
    let unverifiedToken: string;

    it('should onboard a phone shopper and allow attaching an unverified email', async () => {
      const otpSend = await request(app).post('/api/v1/auth/phone/send-otp').send({
        phone: '+919876540777',
        purpose: 'PHONE_LOGIN',
      });
      const res = await request(app).post('/api/v1/auth/phone/login').send({
        phone: '+919876540777',
        code: otpSend.body.data.simulatedCode,
      });

      expect(res.status).toBe(200);
      expect(res.body.data.user.isEmailVerified).toBe(false);
      unverifiedToken = res.body.data.accessToken;

      const updRes = await request(app)
        .put('/api/v1/users/profile')
        .set('Authorization', `Bearer ${unverifiedToken}`)
        .send({ email: 'unverified_shopper@example.com' });
      expect(updRes.status).toBe(200);
      expect(updRes.body.data.isEmailVerified).toBe(false);
    });

    it('should dispatch an email verification code (200 OK with simulated code)', async () => {
      const res = await request(app)
        .post('/api/v1/auth/email/send-verification')
        .set('Authorization', `Bearer ${unverifiedToken}`)
        .send({});

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.simulatedCode).toBeDefined();
      expect(res.body.data.simulatedCode).toHaveLength(6);
    });

    it('should reject email verification with incorrect code (400 Bad Request)', async () => {
      const res = await request(app)
        .post('/api/v1/auth/email/verify')
        .set('Authorization', `Bearer ${unverifiedToken}`)
        .send({ code: '000000' });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error.message).toContain('Invalid verification code');
    });

    it('should verify email successfully with correct code (200 OK)', async () => {
      const sendRes = await request(app)
        .post('/api/v1/auth/email/send-verification')
        .set('Authorization', `Bearer ${unverifiedToken}`)
        .send({});

      const code = sendRes.body.data.simulatedCode;
      expect(code).toBeDefined();

      const verifyRes = await request(app)
        .post('/api/v1/auth/email/verify')
        .set('Authorization', `Bearer ${unverifiedToken}`)
        .send({ code });

      expect(verifyRes.status).toBe(200);
      expect(verifyRes.body.success).toBe(true);
      expect(verifyRes.body.data.isEmailVerified).toBe(true);

      const meRes = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${unverifiedToken}`);

      expect(meRes.status).toBe(200);
      expect(meRes.body.data.isEmailVerified).toBe(true);
    });

    it('should allow phone-verified checkout when FEATURE_EMAIL_VERIFICATION=false and enforce 403 when true', async () => {
      const otpSend = await request(app).post('/api/v1/auth/phone/send-otp').send({
        phone: '+919876540888',
        purpose: 'PHONE_LOGIN',
      });
      const regRes = await request(app).post('/api/v1/auth/phone/login').send({
        phone: '+919876540888',
        code: otpSend.body.data.simulatedCode,
      });
      const shopperToken = regRes.body.data.accessToken;

      const { ProductModel } = await import('../catalog/product.model.js');
      const { env } = await import('../../config/env.config.js');
      const product = await ProductModel.findOne();
      expect(product).not.toBeNull();

      await request(app)
        .post('/api/v1/cart/items')
        .set('Authorization', `Bearer ${shopperToken}`)
        .send({ productId: product!._id.toString(), quantity: 1 });

      // 1. Strict gate when FEATURE_EMAIL_VERIFICATION is enabled
      const prevFlag = env.FEATURE_EMAIL_VERIFICATION;
      try {
        (env as { FEATURE_EMAIL_VERIFICATION: boolean }).FEATURE_EMAIL_VERIFICATION = true;
        const blockedRes = await request(app)
          .post('/api/v1/checkout/initiate')
          .set('Authorization', `Bearer ${shopperToken}`)
          .send({});
        expect(blockedRes.status).toBe(403);
        expect(blockedRes.body.success).toBe(false);
        expect(blockedRes.body.error.code).toBe('EMAIL_VERIFICATION_REQUIRED');

        // 2. Default phone-first mode (FEATURE_EMAIL_VERIFICATION=false) permits phone-verified checkout
        (env as { FEATURE_EMAIL_VERIFICATION: boolean }).FEATURE_EMAIL_VERIFICATION = false;
        const okRes = await request(app)
          .post('/api/v1/checkout/initiate')
          .set('Authorization', `Bearer ${shopperToken}`)
          .send({});
        expect(okRes.status).toBe(201);
        expect(okRes.body.success).toBe(true);
      } finally {
        (env as { FEATURE_EMAIL_VERIFICATION: boolean }).FEATURE_EMAIL_VERIFICATION = prevFlag;
      }
    });
  });
});
