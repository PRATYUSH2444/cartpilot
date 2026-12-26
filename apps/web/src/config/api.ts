/**
 * Centralized API Client Configuration
 * Supports dynamic runtime / build-time override via VITE_API_URL.
 * Defaults to relative '/api/v1' so that both localhost and external LAN/mobile
 * devices on Wi-Fi (e.g., http://192.168.1.43:5173) are seamlessly proxied
 * through Vite to http://localhost:5000 without CORS or localhost resolution errors.
 */
export const API_BASE = (import.meta.env.VITE_API_URL as string) || '/api/v1';

/**
 * Returns true when Razorpay keyId represents a real Gateway key (Test `rzp_test_*` or Live `rzp_live_*`),
 * excluding local dev/unit placeholders.
 */
export function isRealRazorpayKey(keyId?: string | null): boolean {
  const clean = String(keyId || '').trim();
  if (!clean || /placeholder/i.test(clean)) return false;
  return clean.startsWith('rzp_live_') || clean.startsWith('rzp_test_');
}

export function loadRazorpayCheckoutScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined') return resolve(false);
    if ((window as any).Razorpay) return resolve(true);

    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://checkout.razorpay.com/v1/checkout.js"]'
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(Boolean((window as any).Razorpay)), {
        once: true,
      });
      existing.addEventListener('error', () => resolve(false), { once: true });
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(Boolean((window as any).Razorpay));
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export function getRoleHomePath(role?: string): string {
  switch (role) {
    case 'MERCHANT':
      return '/supplier';
    case 'OMS_OPERATOR':
      return '/oms';
    case 'ADMIN':
      return '/admin';
    default:
      return '/shopper';
  }
}

export function getWsUrl(_token?: string, lastEventTs?: number): string {
  let wsHost = typeof window !== 'undefined' ? window.location.host : 'localhost:5173';
  let wsProtocol =
    typeof window !== 'undefined' && window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const explicitWsUrl = import.meta.env.VITE_WS_URL as string | undefined;
  if (explicitWsUrl && explicitWsUrl.trim()) {
    const url = new URL(explicitWsUrl.trim());
    wsHost = url.host;
    wsProtocol = url.protocol;
  } else if (API_BASE && API_BASE.startsWith('http')) {
    const url = new URL(API_BASE);
    wsHost = url.host;
    wsProtocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  }
  const qs =
    typeof lastEventTs === 'number' && lastEventTs > 0
      ? `?lastEventTs=${encodeURIComponent(String(lastEventTs))}`
      : '';
  return `${wsProtocol}//${wsHost}/ws${qs}`;
}

/**
 * Opens a WebSocket passing the bearer JWT via Sec-WebSocket-Protocol
 * instead of URL query string so credentials never appear in proxies or access logs.
 */
export function connectRealtimeSocket(token?: string | null, lastEventTs?: number): WebSocket {
  const url = getWsUrl(undefined, lastEventTs);
  return token ? new WebSocket(url, ['cartpilot-ws', token]) : new WebSocket(url);
}

/**
 * Safely closes a WebSocket without triggering Chrome's
 * "WebSocket is closed before the connection is established" console error
 * during React StrictMode mount/unmount cycles.
 */
export function safeCloseSocket(ws: WebSocket | null): void {
  if (!ws) return;
  try {
    if (ws.readyState === WebSocket.OPEN) {
      ws.close();
    } else if (ws.readyState === WebSocket.CONNECTING) {
      ws.addEventListener(
        'open',
        () => {
          try {
            ws.close();
          } catch {}
        },
        { once: true }
      );
    }
  } catch {}
}

const CHUNK_RELOAD_KEY = 'cartpilot_chunk_reload_at';
const CHUNK_RELOAD_COOLDOWN_MS = 10000;

export function isChunkLoadError(err: unknown): boolean {
  const msg =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
        ? err
        : String((err as { message?: string })?.message || '');
  return (
    msg.includes('Failed to fetch dynamically imported module') ||
    msg.includes('Importing a module script failed') ||
    msg.includes('error loading dynamically imported module') ||
    msg.includes('Unable to preload CSS') ||
    msg.includes('Loading CSS chunk') ||
    msg.includes('ChunkLoadError')
  );
}

/**
 * Safely triggers at most one hard reload every 10 seconds when a stale browser tab
 * requests an old hashed chunk filename replaced by a newer Vercel deployment.
 */
export function triggerSafeChunkReload(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const last = Number(sessionStorage.getItem(CHUNK_RELOAD_KEY) || '0');
    if (Date.now() - last < CHUNK_RELOAD_COOLDOWN_MS) {
      return false;
    }
    sessionStorage.setItem(CHUNK_RELOAD_KEY, String(Date.now()));
  } catch {}
  window.location.reload();
  return true;
}

const GUEST_TOKEN_KEY = 'cartpilot_guest_token';
const GUEST_SESSION_ID_KEY = 'cartpilot_guest_session_id';

export function getExistingGuestToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(GUEST_TOKEN_KEY);
    return raw && raw.length >= 12 ? raw : null;
  } catch {
    return null;
  }
}

export function getOrCreateGuestToken(): string {
  const existing = getExistingGuestToken();
  if (existing) return existing;
  const generated =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? `guest_${crypto.randomUUID().replace(/-/g, '')}`
      : `guest_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
  try {
    localStorage.setItem(GUEST_TOKEN_KEY, generated);
  } catch {}
  return generated;
}

export function clearGuestToken(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(GUEST_TOKEN_KEY);
    localStorage.removeItem(GUEST_SESSION_ID_KEY);
  } catch {}
}
