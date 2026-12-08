import { Server as HttpServer } from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import jwt from 'jsonwebtoken';
import { env } from '../../config/env.config.js';
import { logger } from '../../common/logging/logger.js';
import { OutboxEventModel } from './outbox.model.js';

interface AuthenticatedSocket extends WebSocket {
  userId?: string;
  role?: string;
  merchantId?: string;
  isAlive?: boolean;
}

export class RealtimeService {
  private static instance: RealtimeService;
  private wss: WebSocketServer | null = null;
  private userClients: Map<string, Set<AuthenticatedSocket>> = new Map();
  private adminClients: Set<AuthenticatedSocket> = new Set();
  private supplierClients: Map<string, Set<AuthenticatedSocket>> = new Map();

  private constructor() {}

  public static getInstance(): RealtimeService {
    if (!RealtimeService.instance) {
      RealtimeService.instance = new RealtimeService();
    }
    return RealtimeService.instance;
  }

  public initialize(server: HttpServer): void {
    this.wss = new WebSocketServer({ noServer: true });

    server.on('upgrade', (request, socket, head) => {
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
        this.wss!.handleUpgrade(request, socket, head, (ws) => {
          this.wss!.emit('connection', ws, request);
        });
      } else {
        socket.destroy();
      }
    });

    this.wss.on('connection', (ws: AuthenticatedSocket, req) => {
      ws.isAlive = true;

      ws.on('pong', () => {
        ws.isAlive = true;
      });

      // Parse token from query (?token=...) or Sec-WebSocket-Protocol
      try {
        const url = new URL(req.url || '', `http://${req.headers.host || 'localhost'}`);
        const token =
          url.searchParams.get('token') ||
          (req.headers['authorization'] || '').replace('Bearer ', '');

        if (token) {
          const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET) as {
            userId: string;
            role: string;
            merchantId?: string;
          };
          ws.userId = decoded.userId;
          ws.role = decoded.role;
          ws.merchantId = decoded.merchantId;

          // Register in authenticated user room
          if (!this.userClients.has(decoded.userId)) {
            this.userClients.set(decoded.userId, new Set());
          }
          this.userClients.get(decoded.userId)!.add(ws);

          if (decoded.role === 'ADMIN' || decoded.role === 'OMS_OPERATOR') {
            this.adminClients.add(ws);
          } else if (decoded.role === 'MERCHANT') {
            const supplierRoomKey = (decoded.merchantId || decoded.userId).toString();
            if (!this.supplierClients.has(supplierRoomKey)) {
              this.supplierClients.set(supplierRoomKey, new Set());
            }
            this.supplierClients.get(supplierRoomKey)!.add(ws);
          }

          logger.debug(
            { userId: decoded.userId, role: decoded.role, supplierRoom: decoded.merchantId },
            'WebSocket authenticated into scoped rooms'
          );

          // Durable Outbox replay on reconnect if client supplies lastEventTs
          const lastEventTsRaw = url.searchParams.get('lastEventTs');
          const lastEventTs = lastEventTsRaw ? Number(lastEventTsRaw) : 0;
          if (Number.isFinite(lastEventTs) && lastEventTs > 0) {
            void OutboxEventModel.find({
              createdAt: { $gt: new Date(lastEventTs) },
              $or: [
                { roomType: 'USER', roomKey: decoded.userId },
                ...(decoded.role === 'ADMIN' || decoded.role === 'OMS_OPERATOR' ? [{ roomType: 'ADMIN' }] : []),
                ...(decoded.role === 'MERCHANT'
                  ? [{ roomType: 'SUPPLIER', roomKey: (decoded.merchantId || decoded.userId).toString() }]
                  : []),
              ],
            })
              .sort({ createdAt: 1 })
              .limit(50)
              .lean()
              .then((events) => {
                events.forEach((ev) => {
                  if (ws.readyState === WebSocket.OPEN) {
                    ws.send(JSON.stringify({ event: ev.event, data: ev.payload, timestamp: ev.createdAt.getTime(), replayed: true }));
                  }
                });
              })
              .catch(() => {});
          }
        }
      } catch (err) {
        logger.debug('WebSocket connected anonymously or token invalid');
      }

      ws.on('message', (message: string) => {
        try {
          const parsed = JSON.parse(message.toString());
          if (parsed.type === 'PING') {
            ws.send(JSON.stringify({ type: 'PONG', timestamp: Date.now() }));
          }
        } catch {}
      });

      ws.on('close', () => {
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
      });
    });

    // Heartbeat ping/pong interval
    const interval = setInterval(() => {
      if (!this.wss) return;
      this.wss.clients.forEach((client) => {
        const authWs = client as AuthenticatedSocket;
        if (authWs.isAlive === false) return authWs.terminate();
        authWs.isAlive = false;
        authWs.ping();
      });
    }, 30000);

    this.wss.on('close', () => {
      clearInterval(interval);
    });

    logger.info('📡 Real-time WebSocket server initialized with dual-path support (/ws, /api/v1/ws)');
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
    this.emitToUser(userId, 'wallet:updated', {
      type: 'WALLET_BALANCE_UPDATED',
      balancePaise,
      balanceRupees: balancePaise / 100,
      transaction,
    });

    this.emitToAdmins('admin:wallet:activity', {
      userId,
      balancePaise,
      transaction,
    });
  }

  public emitCartUpdated(userId: string, cart: any): void {
    this.emitToUser(userId, 'cart:updated', {
      type: 'CART_UPDATED',
      cart,
    });
  }

  public emitNotificationsRead(userId: string, readNotificationIds: string[]): void {
    this.emitToUser(userId, 'notifications:read', {
      type: 'NOTIFICATIONS_READ',
      readNotificationIds,
    });
  }

  public emitNotificationsDismissed(userId: string, dismissedNotificationIds: string[]): void {
    this.emitToUser(userId, 'notifications:dismissed', {
      type: 'NOTIFICATIONS_DISMISSED',
      dismissedNotificationIds,
    });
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

  /**
   * Sends realtime events strictly to non-supplier customers (never leaks across suppliers).
   */
  public emitToCustomers(event: string, payload: any): void {
    const message = JSON.stringify({ event, data: payload, timestamp: Date.now() });
    this.userClients.forEach((clients) => {
      clients.forEach((ws) => {
        if (ws.readyState === WebSocket.OPEN && ws.role !== 'MERCHANT') {
          ws.send(message);
        }
      });
    });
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
    this.emitToAdmins('shipment:sent', {
      type: 'SHIPMENT_SENT',
      shipment,
    });
  }

  public emitShipmentReceived(supplierId: string, grn: any, shipment: any): void {
    const payload = {
      type: 'SHIPMENT_RECEIVED',
      grn,
      shipment,
    };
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
    this.emitToCustomers('stock:changed', {
      type: 'STOCK_CHANGED',
      storeId: payload.storeId,
      productId: payload.productId,
      availableStock: payload.availableStock,
    });
    this.emitToAdmins('stock:changed', {
      type: 'STOCK_CHANGED',
      ...payload,
    });
    if (payload.supplierId) {
      this.emitToSupplier(payload.supplierId, 'stock:changed', {
        type: 'STOCK_CHANGED',
        storeId: payload.storeId,
        productId: payload.productId,
        onHand: payload.onHand,
        availableStock: payload.availableStock,
      });
    }
  }

  public emitPriceChanged(payload: {
    productId: string;
    pricePaise: number;
    mrpPaise?: number;
    approvalStatus?: string;
  }): void {
    this.emitToCustomers('price:changed', { type: 'PRICE_CHANGED', ...payload });
    this.emitToAdmins('price:changed', { type: 'PRICE_CHANGED', ...payload });
  }

  /**
   * Emits customer order updates strictly to the owning Customer and Company OMS/Admin operators.
   * Suppliers NEVER receive customer order events under the Dark Store operating model.
   */
  public emitOrderUpdated(userId: string, order: any): void {
    const rawObj = typeof order?.toObject === 'function' ? order.toObject() : { ...(order || {}) };
    const { handoverOtpHash: _h, idempotencyKeys: _ik, ...userSafeOrder } = rawObj;
    const { handoverOtp: _otp, ...opsSafeOrder } = userSafeOrder;

    const userPayload = {
      type: 'ORDER_UPDATED',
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

    void OutboxEventModel.create({
      event: 'order:updated',
      roomType: 'USER',
      roomKey: userId.toString(),
      payload: userPayload,
      deliveredAt: new Date(),
    }).catch(() => {});
    this.emitToUser(userId, 'order:updated', userPayload);
    this.emitToAdmins('order:updated', opsPayload);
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
      payload,
      deliveredAt: new Date(),
    }).catch(() => {});
    this.emitToUser(userId, 'notification:new', payload);
  }
}

export const realtimeService = RealtimeService.getInstance();
