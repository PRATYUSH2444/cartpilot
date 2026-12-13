import http from 'http';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import WebSocket from 'ws';
import mongoose from 'mongoose';
import { createApp } from '../app.js';
import { setupTestDatabase, teardownTestDatabase } from './setup.js';
import { UserModel } from '../modules/users/user.model.js';
import { AuthService } from '../modules/auth/auth.service.js';
import { realtimeService } from '../modules/realtime/websocket.service.js';
import { OutboxEventModel } from '../modules/realtime/outbox.model.js';
import { SystemService } from '../modules/system/system.service.js';
import { resetRateLimits } from '../common/middleware/rate-limiter.js';

function connectWs(
  url: string,
  headers?: Record<string, string>
): Promise<{ ws: WebSocket; status?: number; error?: Error; closeCode?: number }> {
  return new Promise((resolve) => {
    const ws = new WebSocket(url, { headers });
    let settled = false;
    const done = (res: { ws: WebSocket; status?: number; error?: Error; closeCode?: number }) => {
      if (!settled) {
        settled = true;
        resolve(res);
      }
    };
    ws.once('open', () => done({ ws }));
    ws.once('unexpected-response', (_req, res) => {
      ws.terminate();
      done({ ws, status: res.statusCode });
    });
    ws.once('error', (err) => done({ ws, error: err }));
    ws.once('close', (code) => done({ ws, closeCode: code }));
  });
}

function waitForClose(ws: WebSocket, timeoutMs = 2000): Promise<number | null> {
  return new Promise((resolve) => {
    if (ws.readyState === WebSocket.CLOSED || ws.readyState === WebSocket.CLOSING) {
      return resolve(4001);
    }
    const timer = setTimeout(() => resolve(null), timeoutMs);
    ws.once('close', (code) => {
      clearTimeout(timer);
      resolve(code);
    });
  });
}

function collectMessages(ws: WebSocket, durationMs = 350): Promise<any[]> {
  return new Promise((resolve) => {
    const msgs: any[] = [];
    const onMsg = (raw: WebSocket.RawData) => {
      try {
        msgs.push(JSON.parse(raw.toString('utf8')));
      } catch {
        // Ignore non-JSON frames during collection
      }
    };
    ws.on('message', onMsg);
    setTimeout(() => {
      ws.off('message', onMsg);
      resolve(msgs);
    }, durationMs);
  });
}

describe('Phase 8 — Real-Time WebSockets, Outbox Replay & Endpoint/SSRF Security', () => {
  const app = createApp();
  let server: http.Server;
  let port: number;
  let customerToken: string;
  let customerId: string;
  let preMfaAdminToken: string;
  let verifiedAdminToken: string;
  let merchantToken: string;

  beforeAll(async () => {
    await setupTestDatabase();
    resetRateLimits();

    server = http.createServer(app);
    realtimeService.initialize(server);
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        port = typeof addr === 'object' && addr ? addr.port : 0;
        resolve();
      });
    });

    const cust = await UserModel.findOne({ email: 'customer@example.com' });
    expect(cust).not.toBeNull();
    customerId = cust!._id.toString();
    customerToken = AuthService.generateTokens(cust!).accessToken;

    const adm = await UserModel.findOne({ email: 'admin@cartpilot.com' });
    expect(adm).not.toBeNull();
    preMfaAdminToken = AuthService.generateAccessToken(adm!, undefined, false, [], false);
    verifiedAdminToken = AuthService.generateAccessToken(adm!, undefined, false, [], true);

    const merchRes = await request(app).post('/api/v1/auth/login').send({
      email: 'merchant@freshgrocers.com',
      password: 'Merchant1234!',
    });
    expect(merchRes.status).toBe(200);
    merchantToken = merchRes.body.data.accessToken;
  }, 60000);

  afterAll(async () => {
    realtimeService.shutdown();
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await teardownTestDatabase();
  });

  // ── RT-P1-01: WS Origin, Revoked Token, Pre-MFA Admin Block & Merchant Isolation ──
  it('RT-P1-01: rejects disallowed WS origins, invalid/revoked/pre-MFA tokens, and isolates customer orders from suppliers', async () => {
    // 1. Disallowed browser Origin must be rejected at upgrade (403)
    const badOrigin = await connectWs(`ws://127.0.0.1:${port}/ws?token=${customerToken}`, {
      origin: 'https://evil-phishing.vercel.app',
    });
    expect(badOrigin.status).toBe(403);

    // 2. Invalid JWT token must be closed (never silently downgraded to anonymous)
    const badJwt = await connectWs(`ws://127.0.0.1:${port}/ws?token=invalid.jwt.token`);
    const badJwtClose = badJwt.closeCode ?? (await waitForClose(badJwt.ws, 1000));
    expect(badJwtClose).toBeGreaterThanOrEqual(4000);

    // 3. Revoked tokenVersion user cannot connect
    const revUser = await UserModel.create({
      name: 'Revoked WS User',
      email: 'revoked.ws@cartpilot.in',
      passwordHash: 'hash',
      role: 'CUSTOMER',
      isActive: true,
      tokenVersion: 1,
    });
    const staleToken = AuthService.generateTokens(revUser).accessToken;
    await UserModel.updateOne({ _id: revUser._id }, { $set: { tokenVersion: 2 } });

    const revConn = await connectWs(`ws://127.0.0.1:${port}/ws?token=${staleToken}`);
    const revClose = revConn.closeCode ?? (await waitForClose(revConn.ws, 1000));
    expect(revClose).toBeGreaterThanOrEqual(4000);

    // 4. Pre-MFA Admin token must be blocked from Admin WS broadcasts
    const preMfaConn = await connectWs(`ws://127.0.0.1:${port}/ws?token=${preMfaAdminToken}`);
    const preMfaClose = preMfaConn.closeCode ?? (await waitForClose(preMfaConn.ws, 1000));
    expect(preMfaClose).toBeGreaterThanOrEqual(4000);

    // 5. Verified Admin & Merchant sockets: Merchant must NEVER receive order:created / order:updated
    const admConn = await connectWs(`ws://127.0.0.1:${port}/ws?token=${verifiedAdminToken}`);
    const merchConn = await connectWs(`ws://127.0.0.1:${port}/ws?token=${merchantToken}`);
    expect(admConn.ws.readyState).toBe(WebSocket.OPEN);
    expect(merchConn.ws.readyState).toBe(WebSocket.OPEN);

    const admMsgsP = collectMessages(admConn.ws, 300);
    const merchMsgsP = collectMessages(merchConn.ws, 300);

    (realtimeService as any).emitOrderCreated?.(customerId, {
      _id: new mongoose.Types.ObjectId(),
      orderNumber: 'CP-WS-TEST-01',
      status: 'CONFIRMED',
      handoverOtp: '9876',
    });

    const [admMsgs, merchMsgs] = await Promise.all([admMsgsP, merchMsgsP]);
    admConn.ws.close();
    merchConn.ws.close();

    const createdEvt = admMsgs.find((m) => m.event === 'order:created');
    expect(createdEvt).toBeDefined();
    expect(createdEvt.data.orderNumber).toBe('CP-WS-TEST-01');
    expect(createdEvt.data.order.handoverOtp).toBeUndefined();
    expect(merchMsgs.some((m) => m.event === 'order:created' || m.event === 'order:updated')).toBe(
      false
    );
  });

  // ── RT-P1-02 / RT-P2-04: Outbox replay strips handoverOtp for Admins and delivers missed events ──
  it('RT-P2-04: replays missed Outbox events on reconnect via lastEventTs without exposing handoverOtp to Admin', async () => {
    const sinceTs = Date.now() - 1000;
    realtimeService.emitOrderUpdated(customerId, {
      _id: new mongoose.Types.ObjectId(),
      orderNumber: 'CP-REPLAY-99',
      status: 'PACKED',
      handoverOtp: '4321',
    });
    await new Promise((r) => setTimeout(r, 100));

    const outboxDocs = await OutboxEventModel.find({
      'payload.orderNumber': 'CP-REPLAY-99',
    }).lean();
    expect(outboxDocs.length).toBeGreaterThanOrEqual(1);
    for (const doc of outboxDocs) {
      expect(doc.payload?.order?.handoverOtp).toBeUndefined();
    }

    const admConn = await connectWs(
      `ws://127.0.0.1:${port}/ws?token=${verifiedAdminToken}&lastEventTs=${sinceTs}`
    );
    const admMsgs = await collectMessages(admConn.ws, 400);
    admConn.ws.close();

    const replayed = admMsgs.find(
      (m) => m.data?.orderNumber === 'CP-REPLAY-99' && m.replayed === true
    );
    expect(replayed).toBeDefined();
    expect(replayed.data.order.handoverOtp).toBeUndefined();
  });

  // ── SEC-P1-xx & SEC-P2-xx: Health AI gate, Audit Admin gate, Query token removal, SSRF, Secret Encryption & Profile phone reset ──
  it('SEC-P1/P2: gates /health/ai-* & /audit/verify to ADMIN, rejects query-string JWT on REST API, blocks webhook SSRF, encrypts persisted secrets, and resets isPhoneVerified on phone change', async () => {
    // 1. /health/ai-models & /health/ai-test locked to ADMIN
    const unauthAi = await request(app).get('/api/v1/health/ai-models');
    expect(unauthAi.status).toBe(401);
    const custAi = await request(app)
      .get('/api/v1/health/ai-test')
      .set('Authorization', `Bearer ${customerToken}`);
    expect(custAi.status).toBe(403);

    // 2. /audit/verify locked to ADMIN
    const custAudit = await request(app)
      .get('/api/v1/audit/verify')
      .set('Authorization', `Bearer ${customerToken}`);
    expect(custAudit.status).toBe(403);
    const merchAudit = await request(app)
      .get('/api/v1/audit/verify')
      .set('Authorization', `Bearer ${merchantToken}`);
    expect(merchAudit.status).toBe(403);
    const admAudit = await request(app)
      .get('/api/v1/audit/verify')
      .set('Authorization', `Bearer ${verifiedAdminToken}`);
    expect(admAudit.status).toBe(200);

    // 3. Query string ?token= blocked on normal REST API endpoints
    const qsAuth = await request(app).get(`/api/v1/orders?token=${customerToken}`);
    expect(qsAuth.status).toBe(401);

    // 4. SSRF protection on EMAIL_WEBHOOK_URL config
    const ssrfRes1 = await request(app)
      .post('/api/v1/system/integrations/config')
      .set('Authorization', `Bearer ${verifiedAdminToken}`)
      .send({
        provider: 'webhook',
        webhookUrl: 'http://169.254.169.254/latest/meta-data',
      });
    expect(ssrfRes1.status).toBe(400);

    const ssrfRes2 = await request(app)
      .post('/api/v1/system/integrations/config')
      .set('Authorization', `Bearer ${verifiedAdminToken}`)
      .send({
        provider: 'webhook',
        webhookUrl: 'http://127.0.0.1:8080/internal-hook',
      });
    expect(ssrfRes2.status).toBe(400);

    // 5. Persisted integration secret is encrypted in MongoDB (never stored plaintext)
    const rawSecret = 'AIzaSySecretKeyTestValue123456';
    SystemService.setRuntimeKey('gemini', rawSecret);
    await new Promise((r) => setTimeout(r, 150));
    const storedDoc = await mongoose.connection.db
      ?.collection('systemsettings')
      .findOne({ key: 'runtime_integrations' });
    expect(storedDoc).toBeTruthy();
    expect(storedDoc!.geminiApiKey).toBeDefined();
    expect(storedDoc!.geminiApiKey).not.toBe(rawSecret);

    // 6. Changing user phone resets isPhoneVerified to false & enforces uniqueness
    const phoneUser = await UserModel.create({
      name: 'Phone Verifier',
      email: 'phone.verify.p8@cartpilot.in',
      phone: '+919911223344',
      passwordHash: 'hash',
      role: 'CUSTOMER',
      isActive: true,
      isPhoneVerified: true,
    });
    await UserModel.create({
      name: 'Other Phone Owner',
      email: 'other.phone.p8@cartpilot.in',
      phone: '+919988776655',
      passwordHash: 'hash',
      role: 'CUSTOMER',
      isActive: true,
    });
    const phoneToken = AuthService.generateTokens(phoneUser).accessToken;

    const dupPhone = await request(app)
      .put('/api/v1/users/profile')
      .set('Authorization', `Bearer ${phoneToken}`)
      .send({ phone: '+919988776655' });
    expect(dupPhone.status).toBe(400);

    const changePhone = await request(app)
      .put('/api/v1/users/profile')
      .set('Authorization', `Bearer ${phoneToken}`)
      .send({ phone: '+919911009988' });
    expect(changePhone.status).toBe(200);
    const updatedPhoneUser = await UserModel.findById(phoneUser._id).lean();
    expect(updatedPhoneUser?.isPhoneVerified).toBe(false);
  });
});
