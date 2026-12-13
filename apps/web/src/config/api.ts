/**
 * Centralized API Client Configuration
 * Supports dynamic runtime / build-time override via VITE_API_URL.
 * Defaults to relative '/api/v1' so that both localhost and external LAN/mobile
 * devices on Wi-Fi (e.g., http://192.168.1.43:5173) are seamlessly proxied
 * through Vite to http://localhost:5000 without CORS or localhost resolution errors.
 */
export const API_BASE = (import.meta.env.VITE_API_URL as string) || '/api/v1';

/**
 * Resolves Clerk Publishable Key safely.
 * Prevents loading Clerk development instances (pk_test_...) on deployed
 * non-localhost production origins where Clerk enforces strict dev limits.
 */
function resolveClerkPublishableKey(): string | undefined {
  const raw = (import.meta.env.VITE_CLERK_PUBLISHABLE_KEY as string | undefined)?.trim();
  if (!raw || raw.includes('YourClerkPublishableKeyHere')) {
    return undefined;
  }

  if (raw.startsWith('pk_test_') && typeof window !== 'undefined') {
    const host = window.location.hostname;
    const isLocalHost =
      host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host.endsWith('.local');
    const allowDevInProd = import.meta.env.VITE_ALLOW_DEV_CLERK === 'true';
    if (!isLocalHost && !allowDevInProd) {
      return undefined;
    }
  }

  return raw;
}

export const CLERK_PUBLISHABLE_KEY = resolveClerkPublishableKey();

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
