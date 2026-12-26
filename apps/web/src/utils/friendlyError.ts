export interface FriendlyErrorInput {
  code?: string;
  message?: string;
  details?: {
    waitSeconds?: number;
    retryAfterSeconds?: number;
    hasActiveOtp?: boolean;
  };
}

const DEFAULT_FALLBACK = "Something didn't go through. Please try again.";

function extractRawMessageAndCode(input: unknown): {
  code: string;
  raw: string;
  waitSeconds?: number;
} {
  if (!input) return { code: '', raw: '' };

  if (typeof input === 'string') {
    return { code: '', raw: input.trim() };
  }

  if (input instanceof Error) {
    return { code: '', raw: (input.message || '').trim() };
  }

  if (typeof input === 'object') {
    const obj = input as Record<string, unknown>;
    const nested =
      obj.error && typeof obj.error === 'object' ? (obj.error as Record<string, unknown>) : null;
    const code = String(nested?.code || obj.code || '').trim();
    const raw = String(
      nested?.message ||
        (typeof obj.error === 'string' ? obj.error : '') ||
        obj.message ||
        obj.reason ||
        ''
    ).trim();
    const details = (nested?.details || obj.details) as Record<string, unknown> | undefined;
    const rawWait = Number(
      details?.waitSeconds ?? details?.retryAfterSeconds ?? obj.retryAfterSeconds
    );
    return {
      code,
      raw,
      waitSeconds: Number.isFinite(rawWait) && rawWait > 0 ? Math.ceil(rawWait) : undefined,
    };
  }

  return { code: '', raw: '' };
}

export function extractOtpCooldownSeconds(input: unknown): number | undefined {
  const { raw, waitSeconds } = extractRawMessageAndCode(input);
  if (waitSeconds && waitSeconds > 0) return waitSeconds;
  const match = raw.match(/\bwait\s+(\d+)\s+second/i);
  if (match?.[1]) {
    const parsed = Number(match[1]);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return undefined;
}

function humanizePlurals(text: string): string {
  return text
    .replace(/(\d+)\s+second\(s\)/gi, (_, n) => `${n} ${Number(n) === 1 ? 'second' : 'seconds'}`)
    .replace(/(\d+)\s+minute\(s\)/gi, (_, n) => `${n} ${Number(n) === 1 ? 'minute' : 'minutes'}`)
    .replace(/(\d+)\s+attempt\(s\)/gi, (_, n) => `${n} ${Number(n) === 1 ? 'try' : 'tries'}`)
    .replace(/\(s\)/gi, 's');
}

/**
 * Converts raw API/network/runtime errors into calm, human-friendly consumer messages.
 */
export function toFriendlyError(input: unknown, fallback: string = DEFAULT_FALLBACK): string {
  const { code, raw, waitSeconds } = extractRawMessageAndCode(input);
  const cleanFallback = humanizePlurals(fallback || DEFAULT_FALLBACK);
  const text = raw.replace(/\s*\(\d{3}\)\s*/g, ' ').trim();

  if (!text && !code) return cleanFallback;

  // 1. OTP cooldown (an active code was already sent recently)
  if (
    code === 'OTP_COOLDOWN_ACTIVE' ||
    /please wait \d+ second.*before requesting a new/i.test(text)
  ) {
    const secs = waitSeconds ?? extractOtpCooldownSeconds(text);
    return secs
      ? `Your code is already on its way. Enter it below, or try again in ${secs}s.`
      : 'Your code is already on its way. Please check your SMS or try again in a moment.';
  }

  // 2. OTP wrong attempt with remaining tries
  const attemptMatch = text.match(/(\d+)\s+attempt(?:\(s\)|s)?\s+remaining/i);
  if (attemptMatch?.[1]) {
    const left = Number(attemptMatch[1]);
    return `That code didn't match. Please try again (${left} ${left === 1 ? 'try' : 'tries'} left).`;
  }

  // 3. Account/OTP temporary lockouts
  if (/15 minutes/i.test(text) || /too many incorrect/i.test(text)) {
    return 'Too many incorrect tries for now. Please wait 15 minutes before trying again.';
  }

  // 4. Stock / inventory availability errors (never show raw store IDs or "Requested: X, Available: Y")
  const reserveStockMatch = text.match(
    /insufficient stock for\s+"([^"]+)"(?:\s+at store\s+[^\s.]+)?\.?\s*requested:\s*(\d+),?\s*available:\s*(\d+)/i
  );
  if (reserveStockMatch) {
    const [, itemName, , availStr] = reserveStockMatch;
    const avail = Number(availStr);
    if (avail <= 0) {
      return `${itemName} is out of stock at your nearby store right now. Remove it or pick it up locally to continue.`;
    }
    return `Only ${avail} ${avail === 1 ? 'pack' : 'packs'} of ${itemName} available at your nearby store.`;
  }

  const cartStockMatch = text.match(
    /requested quantity\s*\(\d+\)\s*exceeds available stock\s*\((\d+)\)\s*for\s+(.+)/i
  );
  if (cartStockMatch) {
    const [, availStr, rawItemName] = cartStockMatch;
    const avail = Number(availStr);
    const cleanName = (rawItemName || 'This item').replace(/\.$/, '').trim();
    if (avail <= 0) {
      return `${cleanName} is out of stock at your nearby store right now.`;
    }
    return `Only ${avail} ${avail === 1 ? 'pack' : 'packs'} of ${cleanName} available right now.`;
  }

  if (code === 'INSUFFICIENT_STOCK' || /insufficient stock/i.test(text)) {
    return 'Some items are out of stock at your nearby store. Please review your cart before placing the order.';
  }

  // 4b. Rate limits
  if (code === 'OTP_PHONE_RATE_LIMIT_EXCEEDED' || code === 'OTP_IP_RATE_LIMIT_EXCEEDED') {
    return "You've requested several codes recently. Check your SMS inbox or try again in a little while.";
  }
  if (
    code === 'RATE_LIMIT_EXCEEDED' ||
    code === 'AUTH_RATE_LIMIT_EXCEEDED' ||
    code === 'TOO_MANY_REQUESTS' ||
    /too many (requests|authentication|location)/i.test(text)
  ) {
    return "You're moving a little fast — please pause for a moment and try again.";
  }

  // 5. Expired / invalid OTP
  if (/invalid or expired otp|invalid verification code|expired verification code/i.test(text)) {
    return "That code didn't work or has expired. Tap Resend for a fresh one.";
  }

  // 6. Auth / session / token errors
  if (
    code === 'UNAUTHORIZED' ||
    /authentication token|refresh token|session has been revoked|access token|jwt|unauthorized|please sign in/i.test(
      text
    )
  ) {
    return 'Please sign in to continue.';
  }

  // 7. SMS carrier issues
  if (/twilio|sms otp carrier|unable to dispatch verification code/i.test(text)) {
    return "We couldn't send an SMS right now. Please check your number and try again shortly.";
  }

  // 8. Payment / verification
  if (/razorpay|payment verification failed|signature/i.test(text)) {
    return "Payment couldn't be confirmed just yet. No worries — if anything was debited, it settles or refunds automatically.";
  }

  // 9. Network / server / JSON errors (never expose runtime internals to shoppers)
  if (
    /failed to fetch|networkerror|load failed|cannot reach|backend server|authentication server|econnrefused|unexpected response|internal server|network error|syntaxerror|unexpected token|typeerror|abort/i.test(
      text
    )
  ) {
    return 'Having trouble connecting right now. Please check your internet and try again.';
  }

  // 10. Clean technical phrasing from otherwise useful server/validation messages
  const friendly = humanizePlurals(text)
    .replace(/^Failed to\s+/i, "Couldn't ")
    .replace(/^Invalid administrator credentials$/i, "That email or password didn't match.")
    .replace(/^Invalid email or password$/i, "That email or password didn't match.")
    .replace(/^Invalid credentials$/i, "That email or password didn't match.")
    .replace(/^Catalog unavailable$/i, 'Store items are taking a moment to load.')
    .replace(/^Could not retrieve\s+/i, "Couldn't find ");

  if (/something went wrong/i.test(friendly) && text.length < 40) {
    return cleanFallback;
  }

  return friendly || cleanFallback;
}
