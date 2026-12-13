import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { env } from '../config/env.config.js';
import { connectDatabase, disconnectDatabase } from '../database/connection.js';

describe('Preflight (d): CSRF Defense & Cross-Origin Rejection Tests', () => {
  const app = createApp();

  beforeAll(async () => {
    await connectDatabase();
  }, 30000);

  afterAll(async () => {
    await disconnectDatabase();
  });

  it('rejects state-changing POST request with malicious cross-origin Origin header', async () => {
    const res = await request(app)
      .post('/api/v1/cart/items')
      .set('Origin', 'http://evil-attacker.com')
      .send({ productId: '507f1f77bcf86cd799439011', quantity: 1 });

    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('FORBIDDEN');
    expect(res.body.error.message).toContain('CSRF Defense');
  });

  it('rejects state-changing PUT request with malicious cross-origin Referer header', async () => {
    const res = await request(app)
      .put('/api/v1/mandate')
      .set('Referer', 'http://malicious-phishing-site.xyz/attack')
      .send({ maxOrderAmountPaise: 10000 });

    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('FORBIDDEN');
    expect(res.body.error.message).toContain('CSRF Defense');
  });

  it('allows state-changing POST request with legitimate Origin (http://localhost:5173)', async () => {
    // This will pass CSRF check and proceed to auth check (returning 401 Unauthorized, not 403 Forbidden)
    const res = await request(app)
      .post('/api/v1/cart/items')
      .set('Origin', 'http://localhost:5173')
      .send({ productId: '507f1f77bcf86cd799439011', quantity: 1 });

    expect(res.status).not.toBe(403);
  });

  it('allows state-changing POST request from private network LAN mobile origins (e.g. 192.168.x.x)', async () => {
    const res = await request(app)
      .post('/api/v1/cart/items')
      .set('Origin', 'http://192.168.1.43:5173')
      .send({ productId: '507f1f77bcf86cd799439011', quantity: 1 });

    expect(res.status).not.toBe(403);
  });

  it('rejects state-changing POST request from public unapproved external IP', async () => {
    const res = await request(app)
      .post('/api/v1/cart/items')
      .set('Origin', 'http://198.51.100.25:5173')
      .send({ productId: '507f1f77bcf86cd799439011', quantity: 1 });

    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('allows safe read-only GET requests from any origin', async () => {
    const res = await request(app).get('/api/v1/health').set('Origin', 'http://evil-attacker.com');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });

  it('rejects arbitrary *.vercel.app origins unless explicitly configured in CORS_ORIGIN/CLIENT_ORIGIN', async () => {
    const res = await request(app)
      .post('/api/v1/cart/items')
      .set('Origin', 'https://attacker-clone.vercel.app')
      .send({ productId: '507f1f77bcf86cd799439011', quantity: 1 });

    expect(res.status).toBe(403);
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('permits CORS preflight OPTIONS on /api/v1/auth/refresh when explicit Vercel URL is configured', async () => {
    const prevCors = env.CORS_ORIGIN;
    try {
      env.CORS_ORIGIN = 'https://cartpilot-nine.vercel.app';
      const res = await request(app)
        .options('/api/v1/auth/refresh')
        .set('Origin', 'https://cartpilot-nine.vercel.app')
        .set('Access-Control-Request-Method', 'POST')
        .set('Access-Control-Request-Headers', 'content-type,x-refresh-token');

      expect(res.status).toBe(204);
      expect(res.headers['access-control-allow-origin']).toBe('https://cartpilot-nine.vercel.app');
      expect(res.headers['access-control-allow-credentials']).toBe('true');
      expect(String(res.headers['access-control-allow-headers']).toLowerCase()).toContain(
        'x-refresh-token'
      );
    } finally {
      env.CORS_ORIGIN = prevCors;
    }
  });

  it('allows cross-origin POST /api/v1/auth/refresh from explicitly configured Vercel origin without custom headers', async () => {
    const prevCors = env.CORS_ORIGIN;
    try {
      env.CORS_ORIGIN = 'https://cartpilot-nine.vercel.app';
      const res = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Origin', 'https://cartpilot-nine.vercel.app')
        .set('Content-Type', 'application/json')
        .send({ refreshToken: 'invalid_token_placeholder' });

      // Passes CORS + CSRF (401 invalid refresh token, not 403 CSRF)
      expect(res.status).toBe(401);
      expect(res.headers['access-control-allow-origin']).toBe('https://cartpilot-nine.vercel.app');
    } finally {
      env.CORS_ORIGIN = prevCors;
    }
  });
});
