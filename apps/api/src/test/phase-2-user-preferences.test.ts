import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { setupTestDatabase, teardownTestDatabase } from './setup.js';
import { resetRateLimits } from '../common/middleware/rate-limiter.js';
import { UserModel } from '../modules/users/user.model.js';
import { OtpVerificationModel } from '../modules/auth/otp.model.js';

describe('Phase 2: User Language Preferences & Auth Integration', () => {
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

  it('rejects unauthenticated GET and PATCH /api/v1/me/preferences with 401', async () => {
    const getRes = await request(app).get('/api/v1/me/preferences');
    expect(getRes.status).toBe(401);

    const patchRes = await request(app)
      .patch('/api/v1/me/preferences')
      .send({ preferredLanguage: 'hi' });
    expect(patchRes.status).toBe(401);
  });

  it('returns null preferredLanguage for new phone user, persists hi/gu in DB across refresh, and rejects unsupported languages with 400', async () => {
    const phone = '+919876500922';
    await UserModel.deleteMany({ phone });

    // 1. Send OTP + sign in as new phone shopper
    const sendRes = await request(app).post('/api/v1/auth/phone/send-otp').send({
      phone,
      purpose: 'PHONE_LOGIN',
    });
    expect(sendRes.status).toBe(200);
    const otpCode = sendRes.body.data.simulatedCode;

    const loginRes = await request(app).post('/api/v1/auth/phone/login').send({
      phone,
      code: otpCode,
    });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.data.user.preferredLanguage).toBeNull();

    const accessToken: string = loginRes.body.data.accessToken;
    const refreshToken: string = loginRes.body.data.refreshToken;

    // 2. Initial GET /me/preferences shows null DB preference & default effective language 'en'
    const initialGet = await request(app)
      .get('/api/v1/me/preferences')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(initialGet.status).toBe(200);
    expect(initialGet.body.data.preferredLanguage).toBeNull();
    expect(initialGet.body.data.effectiveLanguage).toBe('en');

    // 3. Reject invalid language code and unknown fields strictly (400)
    const invalidRes = await request(app)
      .patch('/api/v1/me/preferences')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ preferredLanguage: 'fr' });
    expect(invalidRes.status).toBe(400);

    const extraFieldRes = await request(app)
      .patch('/api/v1/me/preferences')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ preferredLanguage: 'hi', unexpected: true });
    expect(extraFieldRes.status).toBe(400);

    // 4. Persist Hindi ('hi') cleanly in MongoDB
    const patchHi = await request(app)
      .patch('/api/v1/me/preferences')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ preferredLanguage: 'hi' });
    expect(patchHi.status).toBe(200);
    expect(patchHi.body.data.preferredLanguage).toBe('hi');
    expect(patchHi.body.data.effectiveLanguage).toBe('hi');

    const dbUserAfterHi = await UserModel.findOne({ phone }).lean();
    expect(dbUserAfterHi?.preferredLanguage).toBe('hi');

    // 5. Token refresh returns persisted preferredLanguage ('hi')
    const refreshRes = await request(app).post('/api/v1/auth/refresh').send({ refreshToken });
    expect(refreshRes.status).toBe(200);
    expect(refreshRes.body.data.user.preferredLanguage).toBe('hi');

    // 6. Switch to Gujarati ('gu') and verify persistence via GET
    const patchGu = await request(app)
      .patch('/api/v1/me/preferences')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ preferredLanguage: 'gu' });
    expect(patchGu.status).toBe(200);
    expect(patchGu.body.data.preferredLanguage).toBe('gu');

    const getAfterGu = await request(app)
      .get('/api/v1/me/preferences')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(getAfterGu.status).toBe(200);
    expect(getAfterGu.body.data.preferredLanguage).toBe('gu');
    expect(getAfterGu.body.data.effectiveLanguage).toBe('gu');
  });
});
