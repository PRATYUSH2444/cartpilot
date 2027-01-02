import { connectRealtimeSocket, safeCloseSocket } from '../config/api';

export type RealtimeConnectionState = 'LIVE' | 'RECONNECTING' | 'OFFLINE';

export interface RealtimeMessageEnvelope {
  event?: string;
  type?: string;
  data?: any;
  payload?: any;
  timestamp?: number;
  replayed?: boolean;
  orderId?: string;
}

type MessageListener = (msg: RealtimeMessageEnvelope) => void;
type StateListener = (state: RealtimeConnectionState) => void;
type VoidListener = () => void;

const HEARTBEAT_INTERVAL_MS = 25_000;
const PONG_TIMEOUT_MS = 10_000;
const RELEASE_GRACE_MS = 120;

export class RealtimeClient {
  private ws: WebSocket | null = null;
  private state: RealtimeConnectionState = 'OFFLINE';
  private token: string | null = null;
  private lastEventTs = 0;
  private attempt = 0;
  private consumerCount = 0;
  private hasConnectedOnce = false;
  private isRefreshingAuth = false;

  private releaseTimer: ReturnType<typeof setTimeout> | null = null;
  private connectTimer: ReturnType<typeof setTimeout> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private pongTimer: ReturnType<typeof setTimeout> | null = null;

  private messageListeners = new Set<MessageListener>();
  private stateListeners = new Set<StateListener>();
  private reconnectListeners = new Set<VoidListener>();
  private orderSubscriptions = new Map<string, number>();

  private refreshSessionFn: (() => Promise<boolean>) | null = null;

  public setRefreshHandler(fn: (() => Promise<boolean>) | null): void {
    this.refreshSessionFn = fn;
  }

  public getState(): RealtimeConnectionState {
    return this.state;
  }

  public getLastEventTs(): number {
    return this.lastEventTs;
  }

  private setState(next: RealtimeConnectionState): void {
    if (this.state === next) return;
    this.state = next;
    this.stateListeners.forEach((cb) => {
      try {
        cb(next);
      } catch {}
    });
  }

  private clearTimers(): void {
    if (this.connectTimer) {
      clearTimeout(this.connectTimer);
      this.connectTimer = null;
    }
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.pongTimer) {
      clearTimeout(this.pongTimer);
      this.pongTimer = null;
    }
  }

  private teardownSocket(): void {
    this.clearTimers();
    if (this.ws) {
      const target = this.ws;
      this.ws = null;
      target.onopen = null;
      target.onmessage = null;
      target.onerror = null;
      target.onclose = null;
      safeCloseSocket(target);
    }
  }

  private resetPongTimer(): void {
    if (this.pongTimer) {
      clearTimeout(this.pongTimer);
      this.pongTimer = null;
    }
  }

  private startHeartbeat(): void {
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    this.heartbeatTimer = setInterval(() => {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
      try {
        this.ws.send(JSON.stringify({ type: 'PING' }));
        this.resetPongTimer();
        this.pongTimer = setTimeout(() => {
          // Stale connection detected: force close to trigger backoff reconnect + outbox resync
          if (this.ws && this.ws.readyState === WebSocket.OPEN) {
            try {
              this.ws.close(4000, 'Heartbeat timeout');
            } catch {}
          }
        }, PONG_TIMEOUT_MS);
      } catch {}
    }, HEARTBEAT_INTERVAL_MS);
  }

  private computeReconnectDelayMs(): number {
    const exp = Math.min(30_000, 1000 * Math.pow(2, Math.min(this.attempt, 5)));
    const jitter = Math.floor(Math.random() * 600);
    return exp + jitter;
  }

  private openSocket(): void {
    if (this.consumerCount <= 0) {
      this.setState('OFFLINE');
      return;
    }
    if (
      this.ws &&
      (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }

    this.setState('RECONNECTING');
    let socket: WebSocket;
    try {
      socket = connectRealtimeSocket(this.token, this.lastEventTs);
    } catch {
      this.setState('OFFLINE');
      return;
    }
    this.ws = socket;

    socket.onopen = () => {
      if (this.ws !== socket) return;
      const isReconnect = this.hasConnectedOnce;
      this.hasConnectedOnce = true;
      this.attempt = 0;
      this.setState('LIVE');
      this.startHeartbeat();

      // Restore per-order room subscriptions across reconnects
      if (this.token && this.orderSubscriptions.size > 0) {
        this.orderSubscriptions.forEach((count, orderId) => {
          if (count > 0 && socket.readyState === WebSocket.OPEN) {
            try {
              socket.send(JSON.stringify({ type: 'order:subscribe', orderId }));
            } catch {}
          }
        });
      }

      if (isReconnect) {
        this.reconnectListeners.forEach((cb) => {
          try {
            cb();
          } catch {}
        });
      }
    };

    socket.onmessage = (event) => {
      this.resetPongTimer();
      try {
        const msg: RealtimeMessageEnvelope = JSON.parse(event.data);
        if (typeof msg.timestamp === 'number' && msg.timestamp > this.lastEventTs) {
          this.lastEventTs = msg.timestamp;
        }
        if (msg.type === 'PONG') {
          return;
        }
        this.messageListeners.forEach((listener) => {
          try {
            listener(msg);
          } catch {}
        });
      } catch {}
    };

    socket.onerror = () => {
      if (this.ws !== socket) return;
      this.setState('RECONNECTING');
    };

    socket.onclose = (ev) => {
      if (this.ws !== socket) return;
      this.ws = null;
      this.clearTimers();

      if (this.consumerCount <= 0) {
        this.setState('OFFLINE');
        return;
      }

      this.setState('RECONNECTING');
      this.attempt += 1;

      const scheduleReconnect = () => {
        if (this.consumerCount <= 0 || this.retryTimer) return;
        const delay = this.computeReconnectDelayMs();
        this.retryTimer = setTimeout(() => {
          this.retryTimer = null;
          this.openSocket();
        }, delay);
      };

      if (ev.code === 4001 && this.refreshSessionFn && !this.isRefreshingAuth) {
        this.isRefreshingAuth = true;
        void this.refreshSessionFn()
          .catch(() => false)
          .finally(() => {
            this.isRefreshingAuth = false;
            scheduleReconnect();
          });
      } else {
        scheduleReconnect();
      }
    };
  }

  public acquire(token?: string | null): () => void {
    this.consumerCount += 1;
    if (this.releaseTimer) {
      clearTimeout(this.releaseTimer);
      this.releaseTimer = null;
    }

    const nextToken = token || null;
    const tokenChanged = nextToken !== this.token;
    this.token = nextToken;

    if (tokenChanged) {
      this.teardownSocket();
      this.attempt = 0;
    }

    if (!this.ws && !this.connectTimer) {
      this.connectTimer = setTimeout(() => {
        this.connectTimer = null;
        this.openSocket();
      }, 30);
    }

    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.consumerCount = Math.max(0, this.consumerCount - 1);
      if (this.consumerCount === 0) {
        this.releaseTimer = setTimeout(() => {
          this.releaseTimer = null;
          if (this.consumerCount === 0) {
            this.teardownSocket();
            this.hasConnectedOnce = false;
            this.setState('OFFLINE');
          }
        }, RELEASE_GRACE_MS);
      }
    };
  }

  public subscribe(listener: MessageListener): () => void {
    this.messageListeners.add(listener);
    return () => {
      this.messageListeners.delete(listener);
    };
  }

  public subscribeState(listener: StateListener): () => void {
    this.stateListeners.add(listener);
    listener(this.state);
    return () => {
      this.stateListeners.delete(listener);
    };
  }

  public subscribeReconnect(listener: VoidListener): () => void {
    this.reconnectListeners.add(listener);
    return () => {
      this.reconnectListeners.delete(listener);
    };
  }

  public subscribeOrder(orderId: string): () => void {
    if (!orderId) return () => {};
    const prevCount = this.orderSubscriptions.get(orderId) || 0;
    this.orderSubscriptions.set(orderId, prevCount + 1);
    if (prevCount === 0 && this.token && this.ws?.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(JSON.stringify({ type: 'order:subscribe', orderId }));
      } catch {}
    }

    let unsubscribed = false;
    return () => {
      if (unsubscribed) return;
      unsubscribed = true;
      const cur = this.orderSubscriptions.get(orderId) || 0;
      if (cur <= 1) {
        this.orderSubscriptions.delete(orderId);
        if (this.token && this.ws?.readyState === WebSocket.OPEN) {
          try {
            this.ws.send(JSON.stringify({ type: 'order:unsubscribe', orderId }));
          } catch {}
        }
      } else {
        this.orderSubscriptions.set(orderId, cur - 1);
      }
    };
  }
}

export const realtimeClient = new RealtimeClient();
