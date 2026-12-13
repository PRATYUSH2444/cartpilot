import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../../app.js';
import { setupTestDatabase, teardownTestDatabase } from '../../test/setup.js';
import { env } from '../../config/env.config.js';

vi.mock('@clerk/backend', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@clerk/backend')>();
  return {
    ...actual,
    verifyToken: vi.fn(async (token: string) => {
      if (token === 'valid_clerk_jwt_test') {
        return {
          sub: 'user_clerk_test_12345',
          email: 'clerk_shopper@example.com',
          email_verified: true,
          name: 'Clerk Shopper Test',
          phone_number: '+919876543210',
          phone_number_verified: true,
        };
      }
      throw new Error('Invalid Clerk token');
    }),
  };
});

describe('Auth & Session Lifecycle Integration Tests', () => {
  const app = createApp();

  beforeAll(async () => {
    await setupTestDatabase();
  }, 60000);

  afterAll(async () => {
    await teardownTestDatabase();
  });

  describe('User Registration', () => {
    it('should register a new customer successfully', async () => {
      const res = await request(app).post('/api/v1/auth/register').send({
        email: 'newuser@example.com',
        password: 'P@ssw0rdSecure!2026',
        name: 'Aarav Gupta',
        role: 'CUSTOMER',
      });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.user.email).toBe('newuser@example.com');
      expect(res.body.data.user.name).toBe('Aarav Gupta');
      expect(res.body.data.accessToken).toBeDefined();
      expect(res.headers['set-cookie']).toBeDefined();
    });

    it('should reject registration with existing email (409 Conflict)', async () => {
      const res = await request(app).post('/api/v1/auth/register').send({
        email: 'newuser@example.com', // Already registered
        password: 'P@ssw0rdSecure!2026',
        name: 'Duplicate Aarav',
      });

      expect(res.status).toBe(409);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('CONFLICT');
    });

    it('should reject registration with weak password (400 Validation Error)', async () => {
      const res = await request(app).post('/api/v1/auth/register').send({
        email: 'weakpass@example.com',
        password: 'weak',
        name: 'Weak Pass User',
      });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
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

  describe('Milestone 1: Identity Sync & Role-Based Access Isolation', () => {
    it('should idempotently sync a newly authenticated Clerk shopper when Clerk Bearer JWT is verified', async () => {
      const prevClerkSecret = env.CLERK_SECRET_KEY;
      try {
        env.CLERK_SECRET_KEY = 'sk_test_clerk_unit_test_secret';
        const syncRes = await request(app)
          .post('/api/v1/auth/sync')
          .set('Authorization', 'Bearer valid_clerk_jwt_test')
          .send({
            role: 'ADMIN', // Ignored by server
          });

        expect(syncRes.status).toBe(200);
        expect(syncRes.body.success).toBe(true);
        expect(syncRes.body.data.user.email).toBe('clerk_shopper@example.com');
        expect(syncRes.body.data.user.role).toBe('CUSTOMER');
      } finally {
        env.CLERK_SECRET_KEY = prevClerkSecret;
      }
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

    it('should register a new shopper with isEmailVerified: false by default', async () => {
      const res = await request(app).post('/api/v1/auth/register').send({
        email: 'unverified_shopper@example.com',
        password: 'P@ssw0rdSecure!2026',
        name: 'Unverified Shopper',
        role: 'CUSTOMER',
      });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.user.isEmailVerified).toBe(false);
      unverifiedToken = res.body.data.accessToken;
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

    it('should reject checkout when user email is unverified (403 Forbidden)', async () => {
      const regRes = await request(app).post('/api/v1/auth/register').send({
        email: 'checkout_blocked@example.com',
        password: 'P@ssw0rdSecure!2026',
        name: 'Blocked Shopper',
        role: 'CUSTOMER',
      });
      const blockedToken = regRes.body.data.accessToken;

      const { ProductModel } = await import('../catalog/product.model.js');
      const product = await ProductModel.findOne();
      expect(product).not.toBeNull();

      await request(app)
        .post('/api/v1/cart/items')
        .set('Authorization', `Bearer ${blockedToken}`)
        .send({ productId: product!._id.toString(), quantity: 1 });

      const checkoutRes = await request(app)
        .post('/api/v1/checkout/initiate')
        .set('Authorization', `Bearer ${blockedToken}`)
        .send({});

      expect(checkoutRes.status).toBe(403);
      expect(checkoutRes.body.success).toBe(false);
      expect(checkoutRes.body.error.code).toBe('EMAIL_VERIFICATION_REQUIRED');
    });
  });
});
