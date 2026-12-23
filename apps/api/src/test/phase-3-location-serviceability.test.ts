import http from 'http';
import { AddressInfo } from 'net';
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import request from 'supertest';
import WebSocket from 'ws';
import { createApp } from '../app.js';
import { setupTestDatabase, teardownTestDatabase } from './setup.js';
import { UserModel } from '../modules/users/user.model.js';
import { AuthService } from '../modules/auth/auth.service.js';
import {
  ServiceAreaModel,
  StoreModel,
  ServiceabilitySettingsModel,
  AreaWaitlistModel,
  LocationEventModel,
  LocationDemandDailyModel,
} from '../modules/location/models.js';
import { LocationService } from '../modules/location/location.service.js';
import { MapsService } from '../modules/location/maps.service.js';
import { NotificationModel } from '../modules/notifications/notification.model.js';
import { EmailService } from '../integrations/email/email-adapter.js';
import { realtimeService } from '../modules/realtime/websocket.service.js';
import { resetRateLimits } from '../common/middleware/rate-limiter.js';

describe('Phase 3 — Location, Serviceability & Waitlist Integrity (LOC-01..04)', () => {
  const app = createApp();
  let customerToken: string;
  let customerId: string;
  let customerEmail: string;
  let adminToken: string;

  beforeAll(async () => {
    await setupTestDatabase();
    resetRateLimits();

    const cust = await UserModel.findOne({ email: 'customer@example.com' }).lean();
    expect(cust).not.toBeNull();
    customerId = cust!._id.toString();
    customerEmail = cust!.email || '';
    customerToken = AuthService.generateTokens(cust!).accessToken;

    const adm = await UserModel.findOne({ email: 'admin@cartpilot.com' }).lean();
    expect(adm).not.toBeNull();
    adminToken = AuthService.generateTokens({ ...adm!, isMfaVerified: true }).accessToken;

    await ServiceabilitySettingsModel.findOneAndUpdate(
      { key: 'GLOBAL' },
      { $set: { enforcement: 'on' } },
      { upsert: true }
    );
  }, 60000);

  afterAll(async () => {
    await teardownTestDatabase();
  });

  // ── LOC-01: Validation, Rate Limit, AuthenticateOptional, ReDoS, AddressService dynamic update ──
  it('LOC-01: safely handles regex input, validates area schemas/IDs, attaches user on resolve, rate-limits public endpoints, and checks dynamic serviceability on address update', async () => {
    // 1. ReDoS / invalid regex chars must not 500
    const regexRes = await request(app)
      .get('/api/v1/location/admin/areas?search=[invalid(regex')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(regexRes.status).toBe(200);

    // 2. Invalid area payload and invalid ObjectId rejected cleanly with 400
    const badArea = await request(app)
      .post('/api/v1/location/admin/areas')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ pincode: 'bad-pin', city: '', state: '' });
    expect(badArea.status).toBe(400);

    const badPut = await request(app)
      .put('/api/v1/location/admin/areas/not-an-object-id')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'active' });
    expect(badPut.status).toBe(400);

    // 3. Authenticated /resolve must bind userIdHash in LocationEventModel via authenticateOptional
    await LocationEventModel.deleteMany({ sessionId: 'phase3_auth_sess' });
    const resResolve = await request(app)
      .post('/api/v1/location/resolve')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ pincode: '560103', source: 'manual', sessionId: 'phase3_auth_sess' });
    expect(resResolve.status).toBe(200);
    await new Promise((r) => setTimeout(r, 150));
    const locEvt = await LocationEventModel.findOne({ sessionId: 'phase3_auth_sess' }).lean();
    expect(locEvt?.userIdHash).toBeDefined();

    // 4. Address update re-evaluates serviceability dynamically instead of static blocked array
    const createAddr = await request(app)
      .post('/api/v1/addresses')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        fullName: 'Phase 3 Tester',
        phone: '+919988776655',
        houseFlat: '12A',
        apartmentStreet: 'Green Glen Road',
        areaLocality: 'Bellandur',
        city: 'Bengaluru',
        state: 'Karnataka',
        pincode: '560103',
      });
    expect(createAddr.status).toBe(201);
    expect(createAddr.body.data.isServiceable).toBe(true);
    const addrId = createAddr.body.data._id;

    // Move address to unserviceable pincode 500088 -> MUST flip isServiceable to false
    const updateUnserv = await request(app)
      .put(`/api/v1/addresses/${addrId}`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ pincode: '500088' });
    expect(updateUnserv.status).toBe(200);
    expect(updateUnserv.body.data.isServiceable).toBe(false);

    // 5. Public location endpoint rate limiting enforced when triggered
    resetRateLimits();
    let got429 = false;
    for (let i = 0; i < 70; i++) {
      const r = await request(app)
        .get('/api/v1/location/serviceability?pincode=560103')
        .set('x-test-rate-limit', 'true');
      if (r.status === 429) {
        got429 = true;
        break;
      }
    }
    expect(got429).toBe(true);
    resetRateLimits();
  });

  // ── LOC-02: Fail-closed MapsService, nearest Dark Store by distance, and StoreModel.serviceablePincodes ──
  it('LOC-02: fails closed on serviceability errors, selects nearest store by distance, and resolves StoreModel.serviceablePincodes', async () => {
    // Seed two active stores overlapping the target coordinates (store_far added first, store_near closer)
    await StoreModel.deleteMany({ storeId: { $in: ['store_p3_far', 'store_p3_near'] } });
    await StoreModel.create({
      storeId: 'store_p3_far',
      code: 'P3-FAR',
      name: 'Far Store Hub',
      address: 'Far Road',
      city: 'Pune',
      state: 'Maharashtra',
      lat: 18.62,
      lng: 73.92,
      serviceRadiusKm: 30,
      serviceablePincodes: [],
      status: 'active',
    });
    await StoreModel.create({
      storeId: 'store_p3_near',
      code: 'P3-NEAR',
      name: 'Near Store Hub',
      address: 'Near Road',
      city: 'Pune',
      state: 'Maharashtra',
      lat: 18.5204,
      lng: 73.8567,
      serviceRadiusKm: 30,
      serviceablePincodes: ['411099'],
      status: 'active',
    });

    // GPS query right next to store_p3_near MUST select store_p3_near even though store_p3_far was created first
    const gpsResolved = await LocationService.resolveLocation({
      lat: 18.521,
      lng: 73.857,
      source: 'gps',
    });
    expect(gpsResolved.serviceability.isServiceable).toBe(true);
    expect(gpsResolved.serviceability.storeId).toBe('store_p3_near');

    // PIN listed only in StoreModel.serviceablePincodes (no ServiceArea doc) MUST resolve serviceable with that storeId
    await ServiceAreaModel.deleteMany({ pincode: '411099' });
    const pinResolved = await LocationService.resolveLocation({
      pincode: '411099',
      source: 'manual',
    });
    expect(pinResolved.serviceability.isServiceable).toBe(true);
    expect(pinResolved.serviceability.storeId).toBe('store_p3_near');

    // Failure inside checkServiceability MUST fail closed (isServiceable: false), never fail open
    const spy = vi
      .spyOn(LocationService, 'resolveLocation')
      .mockRejectedValueOnce(new Error('DB temporarily down'));
    try {
      const failCheck = await MapsService.checkServiceability(18.52, 73.85, '411099');
      expect(failCheck.isServiceable).toBe(false);
    } finally {
      spy.mockRestore();
    }
  });

  // ── LOC-03: Waitlist launch sends real notifications/emails & emits location.serviceability.changed to shoppers ──
  it('LOC-03: waitlist launch dispatches notifications + email and broadcasts location.serviceability.changed to public WS shoppers', async () => {
    const launchPin = '411077';
    await AreaWaitlistModel.deleteMany({ pincode: launchPin });
    await ServiceAreaModel.deleteMany({ pincode: launchPin });
    await NotificationModel.deleteMany({ userId: customerId, tag: 'AREA_LAUNCHED' });

    const joinRes = await request(app)
      .post('/api/v1/location/waitlist')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        email: customerEmail,
        pincode: launchPin,
        locality: 'Kothrud',
        city: 'Pune',
        state: 'Maharashtra',
        consentTextVersion: 'v1.0',
      });
    expect(joinRes.status).toBe(200);

    // Boot ephemeral HTTP + WS server and connect an anonymous shopper socket
    const httpServer = http.createServer(app);
    realtimeService.initialize(httpServer);
    await new Promise<void>((resolve) => httpServer.listen(0, resolve));
    const port = (httpServer.address() as AddressInfo).port;
    const wsClient = new WebSocket(`ws://127.0.0.1:${port}/api/v1/ws`);
    await new Promise<void>((resolve, reject) => {
      wsClient.once('open', () => resolve());
      wsClient.once('error', reject);
    });

    const receivedEvents: any[] = [];
    wsClient.on('message', (raw) => {
      try {
        receivedEvents.push(JSON.parse(raw.toString()));
      } catch {
        // ignore non-json
      }
    });

    const adapter = EmailService.getAdapter();
    const emailSpy = vi.spyOn(adapter, 'sendAreaLaunchNotificationEmail');

    try {
      const notifyRes = await request(app)
        .post(`/api/v1/location/admin/areas/${launchPin}/notify`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(notifyRes.status).toBe(200);
      expect(notifyRes.body.data.notifiedCount).toBe(1);

      await new Promise((r) => setTimeout(r, 250));

      // Verify real launch email dispatch attempt
      expect(emailSpy).toHaveBeenCalledTimes(1);
      expect(emailSpy).toHaveBeenCalledWith(
        customerEmail,
        expect.objectContaining({ pincode: launchPin })
      );

      // Verify persistent in-app NotificationModel created for the waiting user
      const notif = await NotificationModel.findOne({
        userId: customerId,
        tag: 'AREA_LAUNCHED',
      }).lean();
      expect(notif).not.toBeNull();
      expect(notif?.message).toContain(launchPin);

      // Verify public shopper WS socket received live location.serviceability.changed (no admin PII leaked)
      const locEvent = receivedEvents.find((m) => m.event === 'location.serviceability.changed');
      expect(locEvent).toBeDefined();
      expect(locEvent.data?.area?.pincode).toBe(launchPin);
      expect(locEvent.data?.area?.status).toBe('active');
      expect(locEvent.data?.area?.createdBy).toBeUndefined();
    } finally {
      emailSpy.mockRestore();
      wsClient.close();
      await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    }
  });

  // ── LOC-04: Patna GPS spatial triangulation, nearestStore metadata & offline DB fallback ──
  it('LOC-04: triangulates Patna GPS coordinates (25.59, 85.15) to store_patna_01 and falls back to human-readable spatial labels when external geocoders are offline', async () => {
    const resolved = await LocationService.resolveLocation({
      lat: 25.59,
      lng: 85.15,
      source: 'gps',
    });

    expect(resolved.serviceability.isServiceable).toBe(true);
    expect(resolved.serviceability.storeId).toBe('store_patna_01');
    expect(resolved.serviceability.storeName).toContain('CartPilot');
    expect(resolved.serviceability.nearestStore?.storeId).toBe('store_patna_01');
    expect(resolved.serviceability.nearestStore?.withinRadius).toBe(true);
    expect(resolved.serviceability.distanceKm).toBeLessThan(10);
    expect(resolved.location.label).toBeTruthy();
    expect(resolved.location.label).not.toContain('25.59');

    // Verify zero-network spatial fallback resolves clean locality & city from active DB records
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Network offline'));
    try {
      const geo = await MapsService.reverseGeocode(25.5912, 85.1578);
      expect(geo).not.toBeNull();
      expect(geo?.city).toBe('Patna');
      expect(geo?.pincode).toBe('800020');
      expect(geo?.label).toContain('Patna');
    } finally {
      fetchSpy.mockRestore();
    }
  });

  // ── LOC-05: Phone-only DPDP waitlist, synthetic-email rejection, idempotency & status check ──
  it('LOC-05: validates Indian mobile numbers, rejects .local synthetic emails, enforces idempotent upsert, and persists reload status', async () => {
    const pin = '800099';
    await AreaWaitlistModel.deleteMany({ pincode: pin });
    await LocationDemandDailyModel.deleteMany({ pincode: pin });

    // 1. Rejects synthetic .local address
    const syntheticRes = await request(app)
      .post('/api/v1/location/waitlist')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        email: '918409826244@internal.local',
        phone: '8409826244',
        pincode: pin,
        locality: 'Boring Road',
        city: 'Patna',
        state: 'Bihar',
      });
    expect(syntheticRes.status).toBe(400);
    expect(syntheticRes.body.error?.code).toBe('SYNTHETIC_EMAIL_REJECTED');

    // 2. Rejects invalid mobile format
    const badPhoneRes = await request(app)
      .post('/api/v1/location/waitlist')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        phone: '12345',
        pincode: pin,
        locality: 'Boring Road',
        city: 'Patna',
        state: 'Bihar',
      });
    expect(badPhoneRes.status).toBe(400);

    // 3. Phone-only subscription succeeds, normalizes to +91XXXXXXXXXX, rounds coordinates
    const createRes = await request(app)
      .post('/api/v1/location/waitlist')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        phone: '8409826244',
        pincode: pin,
        locality: 'Boring Road',
        city: 'Patna',
        state: 'Bihar',
        lat: 25.612345,
        lng: 85.118765,
        consent: true,
        consentTextVersion: 'v2.0-dpdp',
      });
    expect(createRes.status).toBe(200);
    expect(createRes.body.data.status).toBe('created');
    expect(createRes.body.data.waitlistCount).toBe(1);

    const saved = await AreaWaitlistModel.findOne({ pincode: pin }).lean();
    expect(saved?.phone).toBe('+918409826244');
    expect(saved?.latRounded).toBe(25.612);
    expect(saved?.lngRounded).toBe(85.119);
    expect(saved?.consent?.granted).toBe(true);
    expect(saved?.consent?.textVersion).toBe('v2.0-dpdp');

    // 4. Resubmit is idempotent and does not duplicate DB rows or inflate daily demand count
    const dupRes = await request(app)
      .post('/api/v1/location/waitlist')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        phone: '+91 84098-26244',
        pincode: pin,
        locality: 'Boring Road',
        city: 'Patna',
        state: 'Bihar',
        consent: true,
      });
    expect(dupRes.status).toBe(200);
    expect(dupRes.body.data.status).toBe('already_subscribed');
    expect(dupRes.body.data.waitlistCount).toBe(1);
    expect(await AreaWaitlistModel.countDocuments({ pincode: pin })).toBe(1);

    const demandRow = await LocationDemandDailyModel.findOne({ pincode: pin }).lean();
    expect(demandRow?.waitlistCount).toBe(1);

    // 5. Status check returns isSubscribed: true across reloads
    const statusRes = await request(app)
      .get(`/api/v1/location/waitlist/status?pincode=${pin}`)
      .set('Authorization', `Bearer ${customerToken}`);
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.data.isSubscribed).toBe(true);
    expect(statusRes.body.data.status).toBe('waiting');
  });
});
