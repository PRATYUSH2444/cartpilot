export const INDIAN_MOBILE_10_REGEX = /^[6-9]\d{9}$/;
export const INDIAN_E164_REGEX = /^\+91[6-9]\d{9}$/;

/**
 * Attempts to normalize any common Indian mobile representation
 * ("8409826244", "08409826244", "918409826244", "+918409826244", "+91 84098-26244")
 * to canonical E.164 "+91XXXXXXXXXX". Returns null when invalid or non-Indian.
 */
export function tryNormalizeIndianPhone(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Reject characters outside digits, +, spaces, hyphens, parentheses, and dots
  if (/[^\d+\s\-().]/.test(trimmed)) return null;

  // Allow '+' only at index 0
  if (trimmed.indexOf('+', 1) !== -1) return null;

  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');

  if (hasPlus) {
    if (digits.length === 12 && digits.startsWith('91')) {
      const tail = digits.slice(2);
      return INDIAN_MOBILE_10_REGEX.test(tail) ? `+91${tail}` : null;
    }
    return null;
  }

  if (digits.length === 10 && INDIAN_MOBILE_10_REGEX.test(digits)) {
    return `+91${digits}`;
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    const tail = digits.slice(1);
    return INDIAN_MOBILE_10_REGEX.test(tail) ? `+91${tail}` : null;
  }
  if (digits.length === 12 && digits.startsWith('91')) {
    const tail = digits.slice(2);
    return INDIAN_MOBILE_10_REGEX.test(tail) ? `+91${tail}` : null;
  }

  return null;
}

/**
 * Normalizes an Indian mobile number to canonical E.164 "+91XXXXXXXXXX".
 * Throws a user-facing Error if not a valid 10-digit Indian mobile number.
 */
export function normalizeIndianPhone(raw) {
  const normalized = tryNormalizeIndianPhone(raw);
  if (!normalized) {
    throw new Error('Please enter a valid 10-digit Indian mobile number (+91)');
  }
  return normalized;
}

/**
 * Extracts the 10-digit national Indian mobile number from any valid format, or empty string.
 */
export function toIndian10Digits(raw) {
  const normalized = tryNormalizeIndianPhone(raw);
  return normalized ? normalized.slice(3) : '';
}

/**
 * Sanitizes live phone input / autofill into up to 10 national digits for +91 inputs.
 */
export function sanitizeIndianPhoneInput(raw) {
  if (typeof raw !== 'string') return '';
  let digits = raw.replace(/\D/g, '');
  if (digits.length > 10 && digits.startsWith('91')) {
    digits = digits.slice(2);
  }
  if (digits.length > 10 && digits.startsWith('0')) {
    digits = digits.slice(1);
  }
  return digits.slice(0, 10);
}

/**
 * Masks an Indian or generic phone string for logs or UI display.
 * - style 'log': "+91******6244"
 * - style 'display': "+91 ••••• •6244"
 */
export function maskIndianPhone(raw, style = 'log') {
  if (!raw || typeof raw !== 'string') return style === 'display' ? '+91 ••••• •••••' : '****';
  const normalized = tryNormalizeIndianPhone(raw);
  const tail4 = (normalized || raw.replace(/\D/g, '')).slice(-4);
  if (tail4.length < 4) return '****';
  if (style === 'display') {
    return `+91 ••••• •${tail4}`;
  }
  const clean = (normalized || raw).trim();
  const prefix = clean.startsWith('+91') ? '+91' : clean.slice(0, 3);
  return `${prefix}******${tail4}`;
}

/**
 * Formats "+918409826244" -> "+91 84098 26244" for readable UI presentation.
 */
export function formatIndianPhoneDisplay(raw) {
  const ten = toIndian10Digits(raw);
  if (!ten) return typeof raw === 'string' ? raw.trim() : '';
  return `+91 ${ten.slice(0, 5)} ${ten.slice(5)}`;
}
