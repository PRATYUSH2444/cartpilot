import { Server as HttpServer } from 'http';
import crypto from 'crypto';
import mongoose from 'mongoose';
import { WebSocketServer, WebSocket } from 'ws';
import jwt from 'jsonwebtoken';
import { env } from '../../config/env.config.js';
import { logger } from '../../common/logging/logger.js';
import { isAllowedOrigin } from '../../common/middleware/csrf-guard.js';
import { UserModel } from '../users/user.model.js';
import { OrderModel } from '../orders/order.model.js';
import { OutboxEventModel } from './outbox.model.js';

interface AuthenticatedSocket extends WebSocket {
  userId?: string;
  role?: string;
  merchantId?: string;
  isMfaVerified?: boolean;
  tokenExp?: number;
  isAlive?: boolean;
}

interface WsUpgradeAuth {
  anonymous?: boolean;
  rejectCode?: number;
  rejectReason?: string;
  userId?: string;
  role?: string;
  merchantId?: string;
  isMfaVerified?: boolean;
  tokenExp?: number;
  lastEventTs?: number;
}

export class RealtimeService {
  private static instance: RealtimeService;
  private readonly instanceId = crypto.randomUUID();
  private wss: WebSocketServer | null = null;
  private heartbeatInterval: NodeJS.Timeout | null = null;
  private outboxPollInterval: NodeJS.Timeout | null = null;
  private lastRelayAt = new Date();
  private lastRelayId: mongoose.Types.ObjectId | null = null;
  private isRelayingOutbox = false;
  private relayedEventIds: Set<string> = new Set();
  private userClients: Map<string, Set<AuthenticatedSocket>> = new Map();
  private adminClients: Set<AuthenticatedSocket> = new Set();
  private supplierClients: Map<string, Set<AuthenticatedSocket>> = new Map();
  private orderRooms: Map<string, Set<AuthenticatedSocket>> = new Map();
  private static readonly MAX_SOCKETS_PER_USER = 10;

  private constructor() {}

  public static getInstance(): RealtimeService {
    if (!RealtimeService.instance) {
      RealtimeService.instance = new RealtimeService();
    }
    return RealtimeService.instance;
  }

  private async resolveUpgradeAuth(req: any): Promise<WsUpgradeAuth> {
    const parsedUrl = new URL(req.url || '', `http://${req.headers.host || 'localhost'}`);
    const lastEventTsRaw = parsedUrl.searchParams.get('lastEventTs');
    const lastEventTs =
      lastEventTsRaw && Number.isFinite(Number(lastEventTsRaw))
        ? Number(lastEventTsRaw)
        : undefined;

    let token =
      parsedUrl.searchParams.get('token') ||
      (req.headers['authorization'] || '').replace(/^Bearer\s+/i, '').trim();

    if (!token && typeof req.headers['sec-websocket-protocol'] === 'string') {
      const parts = req.headers['sec-websocket-protocol']
        .split(',')
        .map((p: string) => p.trim())
        .filter(Boolean);
      const bearerPart = parts.find((p: string) => p.split('.').length === 3);
      if (bearerPart) token = bearerPart;
    }

    if (!token) {
      return { anonymous: true, lastEventTs };
    }

    // Local HS256 JWT verification + DB revocation/suspension/MFA checks
    try {
      const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET) as {
        userId: string;
        role: string;
        merchantId?: string;
        tokenVersion?: number;
        isMfaVerified?: boolean;
        exp?: number;
      };
      const user = await UserModel.findById(decoded.userId).select(
        'isActive isSuspended tokenVersion role'
      );
      if (!user || !user.isActive || user.isSuspended) {
        return { rejectCode: 4001, rejectReason: 'User account deactivated or suspended' };
      }
      if (typeof decoded.tokenVersion === 'number' && user.tokenVersion !== decoded.tokenVersion) {
        return { rejectCode: 4001, rejectReason: 'Session revoked' };
      }
      if (user.role === 'ADMIN' && decoded.isMfaVerified === false) {
        return { rejectCode: 4003, rejectReason: 'Admin MFA verification required' };
      }
      return {
        userId: decoded.userId,
        role: user.role,
        merchantId: decoded.merchantId,
        isMfaVerified: decoded.isMfaVerified !== false,
        tokenExp: decoded.exp,
        lastEventTs,
      };
    } catch {
      return { rejectCode: 4001, rejectReason: 'Invalid or expired authentication token' };
    }
  }

  private removeSocketFromRooms(ws: AuthenticatedSocket): void {
    if (ws.userId) {
      const set = this.userClients.get(ws.userId);
      if (set) {
        set.delete(ws);
        if (set.size === 0) this.userClients.delete(ws.userId);
      }
    }
    this.adminClients.delete(ws);
    if (ws.role === 'MERCHANT' && (ws.merchantId || ws.userId)) {
      const supplierRoomKey = (ws.merchantId || ws.userId!).toString();
      const sSet = this.supplierClients.get(supplierRoomKey);
      if (sSet) {
        sSet.delete(ws);
        if (sSet.size === 0) this.supplierClients.delete(supplierRoomKey);
      }
    }
    for (const [orderId, roomSet] of this.orderRooms.entries()) {
      roomSet.delete(ws);
      if (roomSet.size === 0) {
        this.orderRooms.delete(orderId);
      }
    }
  }

  public shutdown(): void {
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
      this.heartbeatInterval = null;
    }
    if (this.outboxPollInterval) {
      clearInterval(this.outboxPollInterval);
      this.outboxPollInterval = null;
    }
    if (this.wss) {
      this.wss.clients.forEach((c) => {
        try {
          c.terminate();
        } catch {
          // Ignore sockets already closed during shutdown
        }
      });
      this.wss.close();
      this.wss = null;
    }
    this.userClients.clear();
    this.adminClients.clear();
    this.supplierClients.clear();
    this.orderRooms.clear();
    this.relayedEventIds.clear();
  }

  public async relayRemoteOutboxEvents(): Promise<number> {
    const hasConnectedClients =
      this.userClients.size > 0 || this.adminClients.size > 0 || this.supplierClients.size > 0;
    if (!this.wss || !hasConnectedClients || mongoose.connection.readyState !== 1) {
      this.lastRelayAt = new Date();
      return 0;
    }
    if (this.isRelayingOutbox) {
      return 0;
    }
    this.isRelayingOutbox = true;

    try {
      const filter: Record<string, any> = {
        originInstanceId: { $ne: this.instanceId },
      };
      if (this.lastRelayId) {
        filter._id = { $gt: this.lastRelayId };
      } else {
        filter.createdAt = { $gte: this.lastRelayAt };
      }

      const remoteEvents = await OutboxEventModel.find(filter).sort({ _id: 1 }).limit(100).lean();

      let deliveredCount = 0;
      for (const ev of remoteEvents) {
        const idStr = ev._id.toString();
        if (this.relayedEventIds.has(idStr)) continue;
        this.relayedEventIds.add(idStr);
        if (this.relayedEventIds.size > 500) {
          const oldest = this.relayedEventIds.values().next().value;
          if (oldest) this.relayedEventIds.delete(oldest);
        }

        if (ev.roomType === 'ADMIN') {
          this.emitToAdmins(ev.event, ev.payload);
        } else if (ev.roomType === 'USER' && ev.roomKey) {
          this.emitToUser(ev.roomKey, ev.event, ev.payload);
        } else if (ev.roomType === 'SUPPLIER' && ev.roomKey) {
          this.emitToSupplier(ev.roomKey, ev.event, ev.payload);
        } else if (ev.roomType === 'CUSTOMERS') {
          this.emitToCustomersLocal(ev.event, ev.payload);
        }
        deliveredCount += 1;
        this.lastRelayId = ev._id as mongoose.Types.ObjectId;
        if (ev.createdAt && new Date(ev.createdAt) > this.lastRelayAt) {
          this.lastRelayAt = new Date(ev.createdAt);
        }
      }
      return deliveredCount;
    } finally {
      this.isRelayingOutbox = false;
    }
  }

  private persistOutbox(
    events: Array<{
      event: string;
      roomType: 'USER' | 'ADMIN' | 'SUPPLIER' | 'CUSTOMERS' | 'ORDER';
      roomKey?: string;
      payload: Record<string, any>;
    }>
  ): void {
    if (mongoose.connection.readyState !== 1 || events.length === 0) return;
    const docs = events.map((ev) => ({
      event: ev.event,
      roomType: ev.roomType,
      roomKey: ev.roomKey,
      originInstanceId: this.instanceId,
      payload: ev.payload,
    }));
    void OutboxEventModel.create(docs).catch(() => {});
  }

  public initialize(server: HttpServer): void {
    this.shutdown();
    this.lastRelayAt = new Date();
    this.wss = new WebSocketServer({
      noServer: true,
      maxPayload: 64 * 1024,
      handleProtocols: (protocols) => {
        if (protocols.has('cartpilot-ws')) return 'cartpilot-ws';
        const first = Array.from(protocols)[0];
        return first || false;
      },
    });

    this.outboxPollInterval = setInterval(() => {
      void this.relayRemoteOutboxEvents().catch((err) => {
        logger.debug({ err }, 'Outbox cross-instance relay poll warning');
      });
    }, 2500);
    this.outboxPollInterval.unref();

    server.on('upgrade', (request, socket, head) => {
      const originHeader = request.headers.origin;
      if (originHeader) {
        const cleanOrigin = Array.isArray(originHeader) ? originHeader[0] : originHeader;
        if (cleanOrigin && !isAllowedOrigin(cleanOrigin)) {
          socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
          socket.destroy();
          return;
        }
      }

      let pathname = '/';
      try {
        const parsed = new URL(request.url || '', `http://${request.headers.host || 'localhost'}`);
        pathname = parsed.pathname;
      } catch {
        pathname = request.url || '/';
      }

      // Accept /ws, /api/v1/ws, or any path ending with /ws (e.g. through reverse proxies)
      if (
        pathname === '/ws' ||
        pathname === '/ws/' ||
        pathname === '/api/v1/ws' ||
        pathname === '/api/v1/ws/' ||
        pathname.endsWith('/ws')
      ) {
        void this.resolveUpgradeAuth(request)
          .then((auth) => {
            if (!this.wss) {
              socket.destroy();
              return;
            }
            (request as any).__wsAuth = auth;
            this.wss.handleUpgrade(request, socket, head, (ws) => {
              this.wss!.emit('connection', ws, request);
            });
          })
          .catch(() => {
            socket.destroy();
          });
      } else {
        socket.destroy();
      }
    });

    this.wss.on('connection', (ws: AuthenticatedSocket, req) => {
      ws.isAlive = true;

      ws.on('error', (err) => {
        logger.debug({ err }, 'WebSocket connection error');
      });

      ws.on('pong', () => {
        ws.isAlive = true;
      });

      const auth: WsUpgradeAuth = (req as any).__wsAuth || { anonymous: true };
      if (auth.rejectCode) {
        ws.close(auth.rejectCode, auth.rejectReason || 'Unauthorized');
        return;
      }

      if (!auth.anonymous && auth.userId && auth.role) {
        ws.userId = auth.userId;
        ws.role = auth.role;
        ws.merchantId = auth.merchantId;
        ws.isMfaVerified = auth.isMfaVerified;
        ws.tokenExp = auth.tokenExp;

        if (!this.userClients.has(auth.userId)) {
          this.userClients.set(auth.userId, new Set());
        }
        const userRoom = this.userClients.get(auth.userId)!;
        if (userRoom.size >= RealtimeService.MAX_SOCKETS_PER_USER) {
          const oldest = userRoom.values().next().value;
          if (oldest) {
            this.removeSocketFromRooms(oldest);
            try {
              oldest.close(4008, 'Replaced by newer connection');
            } catch {
              // Ignore closing an already-terminated socket
            }
          }
        }
        userRoom.add(ws);

        const isAdminMfaValid =
          auth.role === 'ADMIN' &&
          (auth.isMfaVerified === true || (!env.isProduction && auth.isMfaVerified !== false));
        if (isAdminMfaValid || auth.role === 'OMS_OPERATOR') {
          this.adminClients.add(ws);
        } else if (auth.role === 'MERCHANT') {
          const supplierRoomKey = (auth.merchantId || auth.userId).toString();
          if (!this.supplierClients.has(supplierRoomKey)) {
            this.supplierClients.set(supplierRoomKey, new Set());
          }
          this.supplierClients.get(supplierRoomKey)!.add(ws);
        }

        logger.debug(
          { userId: auth.userId, role: auth.role, supplierRoom: auth.merchantId },
          'WebSocket authenticated into scoped rooms'
        );

        // Durable Outbox replay on reconnect if client supplies lastEventTs
        if (auth.lastEventTs && auth.lastEventTs > 0) {
          const isOpsAdmin =
            (auth.role === 'ADMIN' && auth.isMfaVerified !== false) || auth.role === 'OMS_OPERATOR';
          void OutboxEventModel.find({
            createdAt: { $gt: new Date(auth.lastEventTs) },
            $or: [
              { roomType: 'USER' as const, roomKey: auth.userId },
              ...(auth.role === 'CUSTOMER' ? [{ roomType: 'CUSTOMERS' as const }] : []),
              ...(isOpsAdmin ? [{ roomType: 'ADMIN' as const }] : []),
              ...(auth.role === 'MERCHANT'
                ? [
                    {
                      roomType: 'SUPPLIER' as const,
                      roomKey: (auth.merchantId || auth.userId).toString(),
                    },
                  ]
                : []),
            ],
          })
            .sort({ createdAt: 1 })
            .limit(50)
            .lean()
            .then((events) => {
              events.forEach((ev) => {
                if (ws.readyState === WebSocket.OPEN) {
                  ws.send(
                    JSON.stringify({
                      event: ev.event,
                      data: ev.payload,
                      timestamp: ev.createdAt.getTime(),
                      replayed: true,
                    })
                  );
                }
              });
            })
            .catch(() => {});
        }
      }

      ws.on('message', (message: string) => {
        ws.isAlive = true;
        try {
          const parsed = JSON.parse(message.toString());
          if (parsed.type === 'PING') {
            ws.send(JSON.stringify({ type: 'PONG', timestamp: Date.now() }));
            return;
          }
          if (parsed.type === 'order:subscribe' && typeof parsed.orderId === 'string') {
            void this.handleOrderSubscribe(ws, parsed.orderId);
            return;
          }
          if (parsed.type === 'order:unsubscribe' && typeof parsed.orderId === 'string') {
            const set = this.orderRooms.get(parsed.orderId);
            if (set) {
              set.delete(ws);
              if (set.size === 0) this.orderRooms.delete(parsed.orderId);
            }
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(
                JSON.stringify({
                  type: 'order:unsubscribed',
                  orderId: parsed.orderId,
                  timestamp: Date.now(),
                })
              );
            }
          }
        } catch {
          // Ignore malformed non-JSON client messages
        }
      });

      ws.on('close', () => {
        this.removeSocketFromRooms(ws);
      });
    });

    // Heartbeat ping/pong + periodic JWT expiration eviction
    this.heartbeatInterval = setInterval(() => {
      if (!this.wss) return;
      const nowSec = Math.floor(Date.now() / 1000);
      this.wss.clients.forEach((client) => {
        const authWs = client as AuthenticatedSocket;
        if (authWs.tokenExp && nowSec >= authWs.tokenExp) {
          this.removeSocketFromRooms(authWs);
          authWs.close(4001, 'Session token expired');
          return;
        }
        if (authWs.isAlive === false) {
          this.removeSocketFromRooms(authWs);
          return authWs.terminate();
        }
        authWs.isAlive = false;
        authWs.ping();
      });
    }, 30000);

    this.wss.on('close', () => {
      if (this.heartbeatInterval) {
        clearInterval(this.heartbeatInterval);
        this.heartbeatInterval = null;
      }
    });

    logger.info(
      '📡 Real-time WebSocket server initialized with dual-path support (/ws, /api/v1/ws)'
    );
  }

  private async handleOrderSubscribe(ws: AuthenticatedSocket, orderId: string): Promise<void> {
    if (!ws.userId || !mongoose.Types.ObjectId.isValid(orderId)) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(
          JSON.stringify({
            type: 'error',
            code: 'FORBIDDEN',
            event: 'order:subscribe',
            orderId,
            timestamp: Date.now(),
          })
        );
      }
      return;
    }

    const isOpsAdmin =
      (ws.role === 'ADMIN' && ws.isMfaVerified !== false) || ws.role === 'OMS_OPERATOR';
    let authorized = isOpsAdmin;
    if (!authorized) {
      try {
        const ownsOrder = await OrderModel.exists({
          _id: new mongoose.Types.ObjectId(orderId),
          userId: new mongoose.Types.ObjectId(ws.userId),
        });
        authorized = Boolean(ownsOrder);
      } catch {
        authorized = false;
      }
    }

    if (!authorized) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(
          JSON.stringify({
            type: 'error',
            code: 'FORBIDDEN',
            event: 'order:subscribe',
            orderId,
            timestamp: Date.now(),
          })
        );
      }
      return;
    }

    if (ws.readyState !== WebSocket.OPEN) return;
    if (!this.orderRooms.has(orderId)) {
      this.orderRooms.set(orderId, new Set());
    }
    this.orderRooms.get(orderId)!.add(ws);
    ws.send(JSON.stringify({ type: 'order:subscribed', orderId, timestamp: Date.now() }));
  }

  public emitToUser(userId: string, event: string, payload: any): void {
    const clients = this.userClients.get(userId.toString());
    if (!clients || clients.size === 0) return;

    const message = JSON.stringify({ event, data: payload, timestamp: Date.now() });
    clients.forEach((ws) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(message);
      }
    });
  }

  public emitToAdmins(event: string, payload: any): void {
    if (this.adminClients.size === 0) return;
    const message = JSON.stringify({ event, data: payload, timestamp: Date.now() });
    this.adminClients.forEach((ws) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(message);
      }
    });
  }

  public emitWalletUpdated(userId: string, balancePaise: number, transaction: any): void {
    const userPayload = {
      type: 'WALLET_BALANCE_UPDATED',
      balancePaise,
      balanceRupees: balancePaise / 100,
      transaction,
    };
    const adminPayload = {
      userId,
      balancePaise,
      transaction,
    };
    this.persistOutbox([
      {
        event: 'wallet:updated',
        roomType: 'USER',
        roomKey: userId.toString(),
        payload: userPayload,
      },
      { event: 'admin:wallet:activity', roomType: 'ADMIN', payload: adminPayload },
    ]);
    this.emitToUser(userId, 'wallet:updated', userPayload);
    this.emitToAdmins('admin:wallet:activity', adminPayload);
  }

  public emitCartUpdated(userId: string, cart: any): void {
    const payload = { type: 'CART_UPDATED', cart };
    this.persistOutbox([
      { event: 'cart:updated', roomType: 'USER', roomKey: userId.toString(), payload },
    ]);
    this.emitToUser(userId, 'cart:updated', payload);
  }

  public emitNotificationsRead(userId: string, readNotificationIds: string[]): void {
    const payload = { type: 'NOTIFICATIONS_READ', readNotificationIds };
    this.persistOutbox([
      { event: 'notifications:read', roomType: 'USER', roomKey: userId.toString(), payload },
    ]);
    this.emitToUser(userId, 'notifications:read', payload);
  }

  public emitNotificationsDismissed(userId: string, dismissedNotificationIds: string[]): void {
    const payload = { type: 'NOTIFICATIONS_DISMISSED', dismissedNotificationIds };
    this.persistOutbox([
      { event: 'notifications:dismissed', roomType: 'USER', roomKey: userId.toString(), payload },
    ]);
    this.emitToUser(userId, 'notifications:dismissed', payload);
  }

  public emitPreferencesUpdated(
    userId: string,
    prefs: { preferredLanguage?: string | null; effectiveLanguage?: string }
  ): void {
    const payload = { type: 'PREFERENCES_UPDATED', ...prefs };
    this.persistOutbox([
      { event: 'preferences:updated', roomType: 'USER', roomKey: userId.toString(), payload },
    ]);
    this.emitToUser(userId, 'preferences:updated', payload);
  }

  public emitChatUpdated(userId: string, payload: Record<string, any>): void {
    const fullPayload = { type: 'CHAT_UPDATED', ...payload };
    this.persistOutbox([
      { event: 'chat:updated', roomType: 'USER', roomKey: userId.toString(), payload: fullPayload },
    ]);
    this.emitToUser(userId, 'chat:updated', fullPayload);
  }

  public emitSubstitutionEvent(
    userId: string,
    event: 'substitution:requested' | 'substitution:decided',
    payload: Record<string, any>
  ): void {
    this.persistOutbox([
      { event, roomType: 'USER', roomKey: userId.toString(), payload },
      { event, roomType: 'ADMIN', payload },
    ]);
    this.emitToUser(userId, event, payload);
    this.emitToAdmins(event, payload);
  }

  public emitLocationServiceabilityChanged(
    adminPayload: Record<string, any>,
    publicPayload: Record<string, any>
  ): void {
    this.persistOutbox([
      { event: 'location.serviceability.changed', roomType: 'ADMIN', payload: adminPayload },
      { event: 'location.serviceability.changed', roomType: 'CUSTOMERS', payload: publicPayload },
    ]);
    this.emitToAdmins('location.serviceability.changed', adminPayload);
    this.emitToAll('location.serviceability.changed', publicPayload);
  }

  public emitToAll(event: string, payload: any): void {
    if (!this.wss || this.wss.clients.size === 0) return;
    const message = JSON.stringify({ event, data: payload, timestamp: Date.now() });
    this.wss.clients.forEach((ws) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(message);
      }
    });
  }

  private emitToCustomersLocal(event: string, payload: any): void {
    const message = JSON.stringify({ event, data: payload, timestamp: Date.now() });
    this.userClients.forEach((clients) => {
      clients.forEach((ws) => {
        if (ws.readyState === WebSocket.OPEN && ws.role === 'CUSTOMER') {
          ws.send(message);
        }
      });
    });
  }

  /**
   * Sends realtime events strictly to customers (never leaks across suppliers or duplicates onto ADMIN/OMS).
   */
  public emitToCustomers(event: string, payload: any): void {
    this.persistOutbox([{ event, roomType: 'CUSTOMERS', payload }]);
    this.emitToCustomersLocal(event, payload);
  }

  public emitToSupplier(supplierId: string, event: string, payload: any): void {
    const clients = this.supplierClients.get(supplierId.toString());
    if (!clients || clients.size === 0) return;
    const message = JSON.stringify({ event, data: payload, timestamp: Date.now() });
    clients.forEach((ws) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(message);
      }
    });
  }

  public emitShipmentSent(shipment: any): void {
    const payload = { type: 'SHIPMENT_SENT', shipment };
    this.persistOutbox([{ event: 'shipment:sent', roomType: 'ADMIN', payload }]);
    this.emitToAdmins('shipment:sent', payload);
  }

  public emitShipmentReceived(supplierId: string, grn: any, shipment: any): void {
    const payload = {
      type: 'SHIPMENT_RECEIVED',
      grn,
      shipment,
    };
    this.persistOutbox([
      { event: 'shipment:received', roomType: 'ADMIN', payload },
      { event: 'shipment:received', roomType: 'SUPPLIER', roomKey: supplierId.toString(), payload },
    ]);
    this.emitToAdmins('shipment:received', payload);
    this.emitToSupplier(supplierId, 'shipment:received', payload);
  }

  public emitStockChanged(payload: {
    storeId: string;
    productId: string;
    onHand: number;
    reserved: number;
    availableStock: number;
    supplierId?: string;
  }): void {
    const custPayload = {
      type: 'STOCK_CHANGED',
      storeId: payload.storeId,
      productId: payload.productId,
      availableStock: payload.availableStock,
    };
    const adminPayload = { type: 'STOCK_CHANGED', ...payload };
    const outboxBatch: Array<{
      event: string;
      roomType: 'USER' | 'ADMIN' | 'SUPPLIER' | 'CUSTOMERS';
      roomKey?: string;
      payload: Record<string, any>;
    }> = [
      { event: 'stock:changed', roomType: 'CUSTOMERS', payload: custPayload },
      { event: 'stock:changed', roomType: 'ADMIN', payload: adminPayload },
    ];
    this.emitToCustomersLocal('stock:changed', custPayload);
    this.emitToAdmins('stock:changed', adminPayload);
    if (payload.supplierId) {
      const supPayload = {
        type: 'STOCK_CHANGED',
        storeId: payload.storeId,
        productId: payload.productId,
        onHand: payload.onHand,
        availableStock: payload.availableStock,
      };
      outboxBatch.push({
        event: 'stock:changed',
        roomType: 'SUPPLIER',
        roomKey: payload.supplierId.toString(),
        payload: supPayload,
      });
      this.emitToSupplier(payload.supplierId, 'stock:changed', supPayload);
    }
    this.persistOutbox(outboxBatch);
  }

  public emitPriceChanged(payload: {
    productId: string;
    pricePaise: number;
    mrpPaise?: number;
    approvalStatus?: string;
  }): void {
    const evtPayload = { type: 'PRICE_CHANGED', ...payload };
    this.persistOutbox([
      { event: 'price:changed', roomType: 'CUSTOMERS', payload: evtPayload },
      { event: 'price:changed', roomType: 'ADMIN', payload: evtPayload },
    ]);
    this.emitToCustomersLocal('price:changed', evtPayload);
    this.emitToAdmins('price:changed', evtPayload);
  }

  private dispatchOrderLifecycle(
    userId: string,
    order: any,
    eventName: 'order:created' | 'order:updated',
    payloadType: 'ORDER_CREATED' | 'ORDER_UPDATED'
  ): void {
    const rawObj = typeof order?.toObject === 'function' ? order.toObject() : { ...(order || {}) };
    const { handoverOtpHash: _h, idempotencyKeys: _ik, ...userSafeOrder } = rawObj;
    const { handoverOtp: _otp, ...opsSafeOrder } = userSafeOrder;

    const userPayload = {
      type: payloadType,
      orderId: rawObj._id?.toString?.() || rawObj.id,
      orderNumber: rawObj.orderNumber,
      status: rawObj.status,
      fulfilmentStatus: rawObj.fulfilmentStatus,
      order: userSafeOrder,
    };

    const opsPayload = {
      ...userPayload,
      order: opsSafeOrder,
    };

    const hasUserSockets = (this.userClients.get(userId.toString())?.size || 0) > 0;
    const hasAdminSockets = this.adminClients.size > 0;
    const orderId = rawObj._id?.toString?.() || rawObj.id;

    // Outbox intentionally persists sanitized opsPayload (never retaining plaintext handoverOtp for 14d)
    void OutboxEventModel.create([
      {
        event: eventName,
        roomType: 'USER',
        roomKey: userId.toString(),
        originInstanceId: this.instanceId,
        payload: opsPayload,
        ...(hasUserSockets ? { deliveredAt: new Date() } : {}),
      },
      {
        event: eventName,
        roomType: 'ADMIN',
        originInstanceId: this.instanceId,
        payload: opsPayload,
        ...(hasAdminSockets ? { deliveredAt: new Date() } : {}),
      },
    ]).catch(() => {});

    const delivered = new Set<AuthenticatedSocket>();
    const ts = Date.now();
    const userWire = JSON.stringify({ event: eventName, data: userPayload, timestamp: ts });
    const opsWire = JSON.stringify({ event: eventName, data: opsPayload, timestamp: ts });

    const uClients = this.userClients.get(userId.toString());
    if (uClients) {
      uClients.forEach((ws) => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(userWire);
          delivered.add(ws);
        }
      });
    }

    this.adminClients.forEach((ws) => {
      if (ws.readyState === WebSocket.OPEN && !delivered.has(ws)) {
        ws.send(opsWire);
        delivered.add(ws);
      }
    });

    if (orderId) {
      const oClients = this.orderRooms.get(orderId.toString());
      if (oClients) {
        oClients.forEach((ws) => {
          if (ws.readyState === WebSocket.OPEN && !delivered.has(ws)) {
            ws.send(ws.userId === userId.toString() ? userWire : opsWire);
            delivered.add(ws);
          }
        });
      }
    }
  }

  public emitOrderCreated(userId: string, order: any): void {
    this.dispatchOrderLifecycle(userId, order, 'order:created', 'ORDER_CREATED');
  }

  /**
   * Emits customer order updates strictly to the owning Customer and Company OMS/Admin operators.
   * Suppliers NEVER receive customer order events under the Dark Store operating model.
   */
  public emitOrderUpdated(userId: string, order: any): void {
    this.dispatchOrderLifecycle(userId, order, 'order:updated', 'ORDER_UPDATED');
  }

  public emitNewNotification(userId: string, notification: any): void {
    const payload = {
      type: 'NEW_NOTIFICATION',
      notification,
    };
    void OutboxEventModel.create({
      event: 'notification:new',
      roomType: 'USER',
      roomKey: userId.toString(),
      originInstanceId: this.instanceId,
      payload,
      deliveredAt: new Date(),
    }).catch(() => {});
    this.emitToUser(userId, 'notification:new', payload);
  }
}

export const realtimeService = RealtimeService.getInstance();
