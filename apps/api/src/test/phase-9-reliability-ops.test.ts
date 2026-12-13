import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import fs from 'fs';
import path from 'path';
import WebSocket from 'ws';
import { AddressInfo } from 'net';
import http from 'http';
import { Webhook } from 'svix';
import { createApp } from '../app.js';
import { env } from '../config/env.config.js';
import { setupTestDatabase, teardownTestDatabase } from './setup.js';
import { UserModel } from '../modules/users/user.model.js';
import { MerchantUserModel } from '../modules/merchants/merchant-user.model.js';
import { AuthService } from '../modules/auth/auth.service.js';
import { resetRateLimits } from '../common/middleware/rate-limiter.js';
import { TwilioSmsService } from '../modules/sms/twilio-sms.service.js';
import { realtimeService } from '../modules/realtime/websocket.service.js';
import { OutboxEventModel } from '../modules/realtime/outbox.model.js';
import { acquireDistributedLock, releaseDistributedLock } from '../common/db/distributed-lock.js';

describe('Phase 9 — Reliability, Distributed Locking, Multi-Instance Outbox & Ops Sync', () => {
  const app = createApp();
  let httpServer: http.Server | null = null;
  let wsPort: number;

  beforeAll(async () => {
    await setupTestDatabase();
    await resetRateLimits();
    httpServer = http.createServer(app);
    realtimeService.initialize(httpServer);
    await new Promise<void>((resolve) => {
      httpServer!.listen(0, '127.0.0.1', () => {
        wsPort = (httpServer!.address() as AddressInfo).port;
        resolve();
      });
    });
  });

  afterAll(async () => {
    realtimeService.shutdown();
    if (httpServer) {
      await new Promise<void>((resolve) => httpServer!.close(() => resolve()));
    }
    await teardownTestDatabase();
  });

  it('REL-P2-01: persists rate-limit windows and SMS cooldown/idempotency in MongoDB across simulated instances', async () => {
    // 1. Trigger 5 auth attempts on instance A
    for (let i = 0; i < 5; i++) {
      await request(app)
        .post('/api/v1/auth/login')
        .set('x-test-rate-limit', '1')
        .send({ email: 'dist-limit@example.com', password: 'WrongPassword1!' });
    }

    // Simulate second instance with empty in-memory rate-limit map
    await resetRateLimits({ memoryOnly: true });

    // 6th attempt MUST still hit 429 from MongoDB-backed distributed rate limiter
    const blockedRes = await request(app)
      .post('/api/v1/auth/login')
      .set('x-test-rate-limit', '1')
      .send({ email: 'dist-limit@example.com', password: 'WrongPassword1!' });
    expect(blockedRes.status).toBe(429);

    // 2. Twilio SMS anti-pumping cooldown persists even after memory cache clear
    const phone = '+919988776655';
    const smsRes1 = await TwilioSmsService.sendSms({ to: phone, body: 'Code: 1122' });
    expect(smsRes1.success).toBe(true);

    TwilioSmsService.resetMemoryCachesForTest();
    await expect(TwilioSmsService.sendSms({ to: phone, body: 'Code: 3344' })).rejects.toThrow(
      /Please wait/
    );

    // 3. Clerk SMS webhook idempotency deduplicates across simulated instances
    const prevSecret = env.CLERK_SMS_WEBHOOK_SECRET;
    const testSecret = `whsec_${Buffer.from('phase9_clerk_sms_webhook_secret_32').toString('base64')}`;
    try {
      env.CLERK_SMS_WEBHOOK_SECRET = testSecret;
      const payload = JSON.stringify({
        type: 'sms.created',
        data: {
          id: 'msg_phase9_dist_idempotent',
          to_phone_number: '+919988776644',
          message: 'CartPilot code: 5566',
        },
      });
      const wh = new Webhook(testSecret);
      const ts = new Date();
      const svixHeaders = {
        'svix-id': 'svix_phase9_1',
        'svix-timestamp': `${Math.floor(ts.getTime() / 1000)}`,
        'svix-signature': wh.sign('svix_phase9_1', ts, payload),
      };

      const first = await TwilioSmsService.handleClerkSmsWebhook(payload, svixHeaders);
      expect(first).toEqual({ received: true, dispatched: true });

      TwilioSmsService.resetMemoryCachesForTest();
      const duplicate = await TwilioSmsService.handleClerkSmsWebhook(payload, svixHeaders);
      expect(duplicate).toEqual({ received: true, dispatched: false });
    } finally {
      env.CLERK_SMS_WEBHOOK_SECRET = prevSecret;
    }
  });

  it('OPS-P1-01: enforces distributed cron lease locks, relays cross-instance Outbox events safely, and syncs render.yaml', async () => {
    // 1. Distributed lock arbitration
    const firstOwner = await acquireDistributedLock(
      'inventory_reservation_sweeper',
      'instance_A',
      5000
    );
    const secondOwner = await acquireDistributedLock(
      'inventory_reservation_sweeper',
      'instance_B',
      5000
    );
    expect(firstOwner).toBe(true);
    expect(secondOwner).toBe(false);

    await releaseDistributedLock('inventory_reservation_sweeper', 'instance_A');
    const afterRelease = await acquireDistributedLock(
      'inventory_reservation_sweeper',
      'instance_B',
      5000
    );
    expect(afterRelease).toBe(true);

    // 2. Multi-instance Outbox relay without leaking customer orders to suppliers
    const adminUser = await UserModel.findOne({ role: 'ADMIN' });
    const merchantUser = await UserModel.findOne({ role: 'MERCHANT' });
    const merchantLink = await MerchantUserModel.findOne({ userId: merchantUser!._id });
    const adminToken = AuthService.generateAccessToken(
      adminUser!,
      undefined,
      false,
      undefined,
      true
    );
    const merchantToken = AuthService.generateAccessToken(
      merchantUser!,
      merchantLink?.merchantId?.toString(),
      true,
      undefined,
      false
    );

    const adminWs = new WebSocket(`ws://127.0.0.1:${wsPort}/ws`, [adminToken], {
      headers: { Origin: 'http://localhost:5173' },
    });
    const merchantWs = new WebSocket(`ws://127.0.0.1:${wsPort}/ws`, [merchantToken], {
      headers: { Origin: 'http://localhost:5173' },
    });

    await Promise.all([
      new Promise<void>((res) => adminWs.once('open', () => res())),
      new Promise<void>((res) => merchantWs.once('open', () => res())),
    ]);

    const adminMsgs: any[] = [];
    const merchantMsgs: any[] = [];
    adminWs.on('message', (raw) => adminMsgs.push(JSON.parse(raw.toString('utf8'))));
    merchantWs.on('message', (raw) => merchantMsgs.push(JSON.parse(raw.toString('utf8'))));

    // Simulate another Render replica writing an Outbox event
    await OutboxEventModel.create({
      event: 'order:created',
      roomType: 'ADMIN',
      originInstanceId: 'remote_replica_99',
      payload: {
        type: 'ORDER_CREATED',
        orderNumber: 'CP-REMOTE-909',
        order: { orderNumber: 'CP-REMOTE-909', status: 'CONFIRMED' },
      },
    });

    await realtimeService.relayRemoteOutboxEvents();
    await new Promise((r) => setTimeout(r, 80));

    expect(
      adminMsgs.some((m) => m.event === 'order:created' && m.data?.orderNumber === 'CP-REMOTE-909')
    ).toBe(true);
    expect(merchantMsgs.some((m) => m.data?.orderNumber === 'CP-REMOTE-909')).toBe(false);

    adminWs.close();
    merchantWs.close();

    // 3. render.yaml includes TWILIO_VERIFY_SERVICE_SID
    const renderYaml = fs.readFileSync(path.resolve(process.cwd(), '../../render.yaml'), 'utf8');
    expect(renderYaml).toContain('TWILIO_VERIFY_SERVICE_SID');
  });

  it('TG-01: removes unused empty apps/api/src/modules/telegram directory', () => {
    const telegramDir = path.resolve(process.cwd(), 'src/modules/telegram');
    expect(fs.existsSync(telegramDir)).toBe(false);
  });
});
