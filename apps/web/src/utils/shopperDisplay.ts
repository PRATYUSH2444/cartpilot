import { formatIndianPhoneDisplay } from '@cartpilot/shared/phone';

const PLACEHOLDER_CUSTOMER_REGEX = /^customer\s*#?\d{3,6}$/i;

/**
 * Returns a clean user-chosen name or null if only an auto-generated
 * placeholder such as "Customer 6244" or "Shopper" exists.
 */
export function getShopperDisplayName(rawName?: string | null): string | null {
  if (!rawName) return null;
  const trimmed = rawName.trim();
  if (!trimmed) return null;
  if (PLACEHOLDER_CUSTOMER_REGEX.test(trimmed)) return null;
  if (trimmed.toLowerCase() === 'shopper') return null;
  return trimmed;
}

export function formatShopperPhone(rawPhone?: string | null): string {
  if (!rawPhone) return '';
  return formatIndianPhoneDisplay(rawPhone);
}

export function formatRupeesFromPaise(paise: number, decimals?: number): string {
  const rupees = paise / 100;
  if (typeof decimals === 'number') {
    return `₹${rupees.toFixed(decimals)}`;
  }
  return `₹${Number.isInteger(rupees) ? rupees : rupees.toFixed(2)}`;
}
