import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { setupTestDatabase, teardownTestDatabase } from './setup.js';
import { UserModel } from '../modules/users/user.model.js';
import { OrderModel } from '../modules/orders/order.model.js';
import { AuthService } from '../modules/auth/auth.service.js';
import { notificationService } from '../modules/notifications/notification.service.js';
import { NotificationModel } from '../modules/notifications/notification.model.js';
import { OutboxEventModel } from '../modules/realtime/outbox.model.js';
import { realtimeService } from '../modules/realtime/websocket.service.js';

describe('Phase 06 — Persistent NotificationModel, Durable Outbox & Dark Store Invoice Parity', () => {
  const app = createApp();
  let customerToken: string;
  let customerId: string;
  let adminToken: string;

  beforeAll(async () => {
    await setupTestDatabase();
    const cust = await UserModel.findOne({ email: 'customer@example.com' });
    expect(cust).not.toBeNull();
    customerId = cust!._id.toString();
    customerToken = AuthService.generateTokens(cust!).accessToken;

    const adm = await UserModel.findOne({ email: 'admin@example.com' });
    adminToken = AuthService.generateTokens(adm!).accessToken;
  }, 60000);

  afterAll(async () => {
    await teardownTestDatabase();
  });

  it('1. Persists notifications to MongoDB and supports read/read-all/dismiss REST APIs', async () => {
    notificationService.emitInAppNotification(customerId, {
      id: 'notif_phase6_test_1',
      title: 'Order Delivered Fresh',
      message: 'Delivered cleanly from Bengaluru Hub',
      category: 'ORDER',
      tag: 'DELIVERED',
      timestamp: new Date().toISOString(),
    });

    // Wait briefly for fire-and-forget upsert
    await new Promise((r) => setTimeout(r, 150));

    const listRes = await request(app)
      .get('/api/v1/notifications')
      .set('Authorization', `Bearer ${customerToken}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.some((n: any) => n.notificationId === 'notif_phase6_test_1')).toBe(
      true
    );

    const readRes = await request(app)
      .post('/api/v1/notifications/notif_phase6_test_1/read')
      .set('Authorization', `Bearer ${customerToken}`);
    expect(readRes.status).toBe(200);
    expect(readRes.body.data.read).toBe(true);

    const delRes = await request(app)
      .delete('/api/v1/notifications/notif_phase6_test_1')
      .set('Authorization', `Bearer ${customerToken}`);
    expect(delRes.status).toBe(200);

    const afterDel = await NotificationModel.findOne({
      notificationId: 'notif_phase6_test_1',
    }).lean();
    expect(afterDel?.dismissed).toBe(true);
  });

  it('2. Records durable Outbox events on real-time emissions & serves Dark Store invoice branding', async () => {
    const order = await OrderModel.findOne({}).lean();
    expect(order).not.toBeNull();

    realtimeService.emitOrderUpdated(customerId, order);
    await new Promise((r) => setTimeout(r, 150));

    const outbox = await OutboxEventModel.find({
      event: 'order:updated',
      roomKey: customerId,
    }).lean();
    expect(outbox.length).toBeGreaterThanOrEqual(1);

    const invRes = await request(app)
      .get(`/api/v1/orders/${order!._id}/invoice`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(invRes.status).toBe(200);
    expect(invRes.body.data.seller.storeName).not.toContain('Fresh Greens');
    expect(invRes.body.data.seller.storeName).toContain('CartPilot');
  });
});
