import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { WebSocket } from 'ws';
import { createApp } from '../app.js';
import { setupTestDatabase, teardownTestDatabase } from './setup.js';
import { UserModel } from '../modules/users/user.model.js';
import { ProductModel } from '../modules/catalog/product.model.js';
import { OrderModel } from '../modules/orders/order.model.js';
import { AuthService } from '../modules/auth/auth.service.js';
import { realtimeService } from '../modules/realtime/websocket.service.js';

describe('Phase 02 (CartPilot v2) — Dark Store RBAC & Zero Merchant Order Access', () => {
  const app = createApp();
  let customerToken: string;
  let customerId: string;
  let supplierToken: string;
  let adminToken: string;
  let orderId: string;

  beforeAll(async () => {
    await setupTestDatabase();

    const cust = await UserModel.findOne({ email: 'customer@example.com' });
    expect(cust).not.toBeNull();
    customerId = cust!._id.toString();
    customerToken = AuthService.generateTokens(cust!).accessToken;

    const merch = await UserModel.findOne({ email: 'merchant@freshgrocers.com' });
    expect(merch).not.toBeNull();
    const merchLogin = await AuthService.loginUser({
      email: 'merchant@freshgrocers.com',
      password: 'Merchant1234!',
    });
    supplierToken = merchLogin.accessToken;

    const admin = await UserModel.findOne({ email: 'admin@cartpilot.com' });
    expect(admin).not.toBeNull();
    adminToken = AuthService.generateTokens(admin!).accessToken;

    const product = await ProductModel.findOne({ isActive: true });
    expect(product).not.toBeNull();

    const order = await OrderModel.create({
      orderNumber: `CP-V2-RBAC-${Date.now()}`,
      userId: new mongoose.Types.ObjectId(customerId),
      merchantId: product!.merchantId,
      status: 'CONFIRMED',
      items: [
        {
          productId: product!._id,
          merchantId: product!.merchantId,
          name: product!.name,
          category: product!.category,
          unitPricePaise: product!.pricePaise,
          quantity: 1,
          subtotalPaise: product!.pricePaise,
          packageSize: product!.packageSize,
          packageUnit: product!.packageUnit,
        },
      ],
      pricingSnapshot: {
        subtotalPaise: product!.pricePaise,
        deliveryFeePaise: 0,
        taxPaise: 0,
        discountPaise: 0,
        totalPaise: product!.pricePaise,
      },
      shippingAddressSnapshot: {
        name: 'Private Customer',
        phone: '+919999999999',
        street: '101 Confidential Residency',
        city: 'Bengaluru',
        state: 'Karnataka',
        postalCode: '560038',
      },
      placedAt: new Date(),
    });
    orderId = order._id.toString();
  }, 60000);

  afterAll(async () => {
    await teardownTestDatabase();
  });

  it('Blocks Supplier (MERCHANT) token with 403 across ALL customer order & OMS endpoints', async () => {
    const endpoints: Array<{ method: 'get' | 'post' | 'patch'; path: string; body?: any }> = [
      { method: 'get', path: '/api/v1/orders' },
      { method: 'get', path: `/api/v1/orders/${orderId}` },
      { method: 'get', path: `/api/v1/orders/${orderId}/invoice` },
      { method: 'post', path: `/api/v1/orders/${orderId}/invoice/email`, body: {} },
      { method: 'get', path: `/api/v1/orders/${orderId}/proof` },
      { method: 'post', path: `/api/v1/orders/${orderId}/proof/verify` },
      { method: 'patch', path: `/api/v1/orders/${orderId}/notes`, body: { internalNotes: 'hack' } },
      { method: 'post', path: `/api/v1/orders/${orderId}/accept` },
      { method: 'post', path: `/api/v1/orders/${orderId}/reject`, body: { reason: 'test' } },
      { method: 'post', path: `/api/v1/orders/${orderId}/advance-status` },
      { method: 'post', path: `/api/v1/orders/${orderId}/simulate-step` },
      { method: 'patch', path: `/api/v1/orders/${orderId}/status`, body: { status: 'PACKED' } },
      { method: 'get', path: '/api/v1/orders/merchant/lots' },
      { method: 'get', path: '/api/v1/orders/admin/today-board' },
      { method: 'post', path: '/api/v1/merchants/my-store/orders', body: {} },
    ];

    for (const ep of endpoints) {
      const client = request(app) as any;
      const req = client[ep.method](ep.path).set('Authorization', `Bearer ${supplierToken}`);
      const res = ep.body ? await req.send(ep.body) : await req;
      expect(res.status, `${ep.method.toUpperCase()} ${ep.path} should return 403`).toBe(403);
    }
  });

  it('Blocks CUSTOMER tokens from calling company OMS fulfillment mutation endpoints (403)', async () => {
    const opsEndpoints: Array<{ method: 'post' | 'patch'; path: string; body?: any }> = [
      { method: 'patch', path: `/api/v1/orders/${orderId}/notes`, body: { internalNotes: 'x' } },
      { method: 'post', path: `/api/v1/orders/${orderId}/accept` },
      { method: 'post', path: `/api/v1/orders/${orderId}/reject`, body: { reason: 'x' } },
      { method: 'post', path: `/api/v1/orders/${orderId}/advance-status` },
      { method: 'post', path: `/api/v1/orders/${orderId}/simulate-step` },
      { method: 'patch', path: `/api/v1/orders/${orderId}/status`, body: { status: 'DELIVERED' } },
    ];

    for (const ep of opsEndpoints) {
      const client = request(app) as any;
      const req = client[ep.method](ep.path).set('Authorization', `Bearer ${customerToken}`);
      const res = ep.body ? await req.send(ep.body) : await req;
      expect(res.status).toBe(403);
    }
  });

  it('Allows Admin/OMS token to inspect order and prevents customer PII from leaking over RealtimeService to suppliers', async () => {
    const adminRes = await request(app)
      .get(`/api/v1/orders/${orderId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminRes.status).toBe(200);
    expect(adminRes.body.data.shippingAddressSnapshot.street).toBe('101 Confidential Residency');

    // Verify RealtimeService.emitOrderUpdated sends only to userClients + adminClients, never supplierClients
    const sentToCustomer: string[] = [];
    const sentToAdmin: string[] = [];
    const sentToSupplier: string[] = [];

    const mockCustSocket = {
      readyState: WebSocket.OPEN,
      send: (m: string) => sentToCustomer.push(m),
    } as any;
    const mockAdminSocket = {
      readyState: WebSocket.OPEN,
      send: (m: string) => sentToAdmin.push(m),
    } as any;
    const mockSupplierSocket = {
      readyState: WebSocket.OPEN,
      send: (m: string) => sentToSupplier.push(m),
    } as any;

    const svc: any = realtimeService;
    svc.userClients.set(customerId, new Set([mockCustSocket]));
    svc.adminClients.add(mockAdminSocket);
    svc.supplierClients.set('supplier-room-1', new Set([mockSupplierSocket]));

    realtimeService.emitOrderUpdated(customerId, {
      _id: orderId,
      orderNumber: 'CP-V2-WS-TEST',
      status: 'CONFIRMED',
      shippingAddressSnapshot: { street: 'Secret St' },
    });

    svc.userClients.delete(customerId);
    svc.adminClients.delete(mockAdminSocket);
    svc.supplierClients.delete('supplier-room-1');

    expect(sentToCustomer).toHaveLength(1);
    expect(sentToAdmin).toHaveLength(1);
    expect(sentToSupplier).toHaveLength(0);
  });
});
