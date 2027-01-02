import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { RealtimeClient } from './realtimeClient';

class FakeWebSocket {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;
  static instances: FakeWebSocket[] = [];

  public readyState = FakeWebSocket.OPEN;
  public sent: string[] = [];
  public onopen: (() => void) | null = null;
  public onmessage: ((ev: { data: string }) => void) | null = null;
  public onerror: (() => void) | null = null;
  public onclose: ((ev: { code: number; reason?: string }) => void) | null = null;
  public url: string;
  public protocols?: string | string[];

  constructor(url: string, protocols?: string | string[]) {
    this.url = url;
    this.protocols = protocols;
    FakeWebSocket.instances.push(this);
    setTimeout(() => {
      this.readyState = FakeWebSocket.OPEN;
      this.onopen?.();
    }, 0);
  }

  send(payload: string) {
    this.sent.push(payload);
  }

  close(code = 1000, reason = '') {
    this.readyState = FakeWebSocket.CLOSED;
    this.onclose?.({ code, reason });
  }

  addEventListener() {}
}

describe('RealtimeClient', () => {
  const OriginalWebSocket = globalThis.WebSocket;

  beforeEach(() => {
    vi.useFakeTimers();
    FakeWebSocket.instances = [];
    (globalThis as any).WebSocket = FakeWebSocket;
  });

  afterEach(() => {
    vi.useRealTimers();
    (globalThis as any).WebSocket = OriginalWebSocket;
  });

  it('shares a single socket across multiple consumers and cleans up only after grace period', async () => {
    const client = new RealtimeClient();
    const releaseA = client.acquire('tok-1');
    const releaseB = client.acquire('tok-1');

    await vi.advanceTimersByTimeAsync(50);
    expect(FakeWebSocket.instances).toHaveLength(1);
    expect(client.getState()).toBe('LIVE');

    releaseA();
    await vi.advanceTimersByTimeAsync(200);
    expect(FakeWebSocket.instances[0].readyState).toBe(FakeWebSocket.OPEN);

    releaseB();
    await vi.advanceTimersByTimeAsync(150);
    expect(FakeWebSocket.instances[0].readyState).toBe(FakeWebSocket.CLOSED);
    expect(client.getState()).toBe('OFFLINE');
  });

  it('refreshes auth session on close code 4001 and re-subscribes active order rooms on reconnect', async () => {
    const client = new RealtimeClient();
    const refreshMock = vi.fn().mockResolvedValue(true);
    client.setRefreshHandler(refreshMock);

    const states: string[] = [];
    const unsubState = client.subscribeState((s) => states.push(s));
    const unsubOrder = client.subscribeOrder('65f000000000000000000001');
    const release = client.acquire('tok-expired');

    await vi.advanceTimersByTimeAsync(50);
    expect(FakeWebSocket.instances).toHaveLength(1);
    const firstSocket = FakeWebSocket.instances[0];
    expect(firstSocket.sent.some((s) => s.includes('"order:subscribe"'))).toBe(true);

    // Server closes with 4001 Token Expired
    firstSocket.close(4001, 'Session token expired');
    await vi.advanceTimersByTimeAsync(50);
    expect(refreshMock).toHaveBeenCalledTimes(1);

    // Exponential backoff reconnect opens socket #2 and re-subscribes order room
    await vi.advanceTimersByTimeAsync(3000);
    expect(FakeWebSocket.instances).toHaveLength(2);
    expect(FakeWebSocket.instances[1].sent.some((s) => s.includes('"order:subscribe"'))).toBe(true);
    expect(states).toContain('LIVE');
    expect(states).toContain('RECONNECTING');

    unsubOrder();
    unsubState();
    release();
    await vi.advanceTimersByTimeAsync(200);
  });
});
