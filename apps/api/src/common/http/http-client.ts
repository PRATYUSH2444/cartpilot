import net from 'net';
import dns from 'dns/promises';
import { logger } from '../logging/logger.js';
import { BadRequestError } from '../errors/app-error.js';

function isBlockedIpv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts as [number, number];
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127)
  );
}

function isBlockedIp(rawHost: string): boolean {
  const host = rawHost.toLowerCase().replace(/^\[|\]$/g, '');
  const version = net.isIP(host);
  if (version === 4) {
    return isBlockedIpv4(host);
  }
  if (version === 6) {
    if (host.startsWith('::ffff:')) {
      const mapped = host.slice('::ffff:'.length);
      if (net.isIPv4(mapped)) return isBlockedIpv4(mapped);
      const hexGroups = mapped.split(':');
      if (
        hexGroups.length === 2 &&
        /^[0-9a-f]{1,4}$/i.test(hexGroups[0]!) &&
        /^[0-9a-f]{1,4}$/i.test(hexGroups[1]!)
      ) {
        const hi = parseInt(hexGroups[0]!, 16);
        const lo = parseInt(hexGroups[1]!, 16);
        const v4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
        return isBlockedIpv4(v4);
      }
      return true;
    }
    const collapsedZero = host
      .split(':')
      .every((g) => g === '' || /^0+$/.test(g.replace(/^0+/, '') || '0'));
    const endsOne = host === '::1' || /^([0:]+):0*1$/.test(host);
    return (
      collapsedZero ||
      endsOne ||
      host.startsWith('fc') ||
      host.startsWith('fd') ||
      host.startsWith('fe80')
    );
  }
  return false;
}

/**
 * Validates that an outbound webhook/relay URL targets a public external host
 * and does not access localhost, private LAN subnets, or cloud metadata IPs (SSRF protection).
 */
export function assertSafePublicUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new BadRequestError('Invalid webhook URL format');
  }

  if (process.env.NODE_ENV === 'production') {
    if (parsed.protocol !== 'https:') {
      throw new BadRequestError('Webhook URL must use https:// in production');
    }
  } else if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new BadRequestError('Webhook URL must use http:// or https://');
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === '0.0.0.0' ||
    host === 'metadata.google.internal'
  ) {
    throw new BadRequestError('Webhook URL targets a restricted internal host');
  }

  if (net.isIP(host) !== 0 && isBlockedIp(host)) {
    throw new BadRequestError(
      'Webhook URL cannot target private, loopback, or metadata IP addresses'
    );
  }

  return parsed;
}

/**
 * DNS-resolving SSRF guard: resolves A/AAAA records and rejects any private,
 * loopback, link-local, or CGNAT IP before initiating outbound traffic.
 */
export async function assertSafePublicUrlAsync(rawUrl: string): Promise<URL> {
  const parsed = assertSafePublicUrl(rawUrl);
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (net.isIP(host) === 0) {
    const records = await dns.lookup(host, { all: true }).catch(() => []);
    for (const rec of records) {
      if (isBlockedIp(rec.address)) {
        throw new BadRequestError(
          'Webhook hostname resolved to a restricted private or loopback IP'
        );
      }
    }
  }
  return parsed;
}

export interface HttpClientOptions extends RequestInit {
  /** Request timeout in milliseconds (default: 8000ms) */
  timeoutMs?: number;
  /** Number of retries on transient 5xx/network errors (default: 0 for non-idempotent) */
  retries?: number;
  /** Base backoff in ms before retry jitter (default: 250ms) */
  retryBaseMs?: number;
  /** Optional label for structured logging */
  serviceName?: string;
}

/**
 * Centralized outbound HTTP wrapper enforcing AbortSignal timeouts, bounded
 * retry-with-jitter for transient failures, and safe structured error logging.
 */
export async function httpRequest(url: string, options: HttpClientOptions = {}): Promise<Response> {
  const {
    timeoutMs = 8000,
    retries = 0,
    retryBaseMs = 250,
    serviceName = 'outbound-http',
    signal: callerSignal,
    ...fetchInit
  } = options;

  let lastError: unknown;
  const maxAttempts = Math.max(1, retries + 1);

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const timeoutSignal = AbortSignal.timeout(timeoutMs);
    const combinedSignal = callerSignal
      ? AbortSignal.any([callerSignal, timeoutSignal])
      : timeoutSignal;

    try {
      const response = await fetch(url, {
        redirect: 'error',
        ...fetchInit,
        signal: combinedSignal,
      });

      if (response.status >= 500 && attempt < maxAttempts) {
        const delayMs = retryBaseMs * attempt + Math.floor(Math.random() * 120);
        logger.warn(
          { serviceName, status: response.status, attempt, delayMs },
          'Transient 5xx from upstream service; retrying'
        );
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        continue;
      }

      return response;
    } catch (err: any) {
      lastError = err;
      const isTimeout = err?.name === 'TimeoutError' || err?.name === 'AbortError';
      if (attempt < maxAttempts && !callerSignal?.aborted) {
        const delayMs = retryBaseMs * attempt + Math.floor(Math.random() * 120);
        logger.warn(
          { serviceName, attempt, isTimeout, err: err?.message },
          'Outbound HTTP request error; retrying'
        );
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        continue;
      }
      logger.error(
        { serviceName, attempt, isTimeout, err: err?.message },
        'Outbound HTTP request failed'
      );
      throw err;
    }
  }

  throw lastError;
}
