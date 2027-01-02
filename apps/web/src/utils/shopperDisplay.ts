import { formatIndianPhoneDisplay } from '@cartpilot/shared/phone';
import { DEFAULT_LANGUAGE, getIntlLocale } from '@cartpilot/shared/languages';
import i18n from '../i18n';

const PLACEHOLDER_CUSTOMER_REGEX = /^customer\s*#?\d{3,6}$/i;

export function getActiveIntlLocale(langOverride?: string | null): string {
  return getIntlLocale(langOverride || i18n.language || DEFAULT_LANGUAGE);
}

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

export function formatRupeesFromPaise(
  paise: number,
  decimals?: number,
  langOverride?: string | null
): string {
  const safePaise = Number(paise) || 0;
  const rupees = safePaise / 100;
  const digits = typeof decimals === 'number' ? decimals : Number.isInteger(rupees) ? 0 : 2;
  return new Intl.NumberFormat(getActiveIntlLocale(langOverride), {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: digits,
    maximumFractionDigits: Math.max(digits, 2),
  }).format(rupees);
}

export function formatRupeesAmount(
  rupees: number,
  decimals = 0,
  langOverride?: string | null
): string {
  const safe = Number(rupees) || 0;
  const digits = decimals > 0 || safe % 1 !== 0 ? decimals || 2 : 0;
  return new Intl.NumberFormat(getActiveIntlLocale(langOverride), {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: digits,
    maximumFractionDigits: Math.max(digits, 2),
  }).format(safe);
}

export function formatLocaleNumber(
  value: number,
  options?: Intl.NumberFormatOptions,
  langOverride?: string | null
): string {
  return new Intl.NumberFormat(getActiveIntlLocale(langOverride), options).format(
    Number(value) || 0
  );
}

export function formatLocaleDate(
  dateInput: string | Date | number,
  options?: Intl.DateTimeFormatOptions,
  langOverride?: string | null
): string {
  try {
    const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
    if (Number.isNaN(d.getTime())) return String(dateInput);
    return new Intl.DateTimeFormat(
      getActiveIntlLocale(langOverride),
      options || { day: '2-digit', month: 'short', year: 'numeric' }
    ).format(d);
  } catch {
    return String(dateInput);
  }
}

export function formatLocaleTime(
  dateInput: string | Date | number,
  options?: Intl.DateTimeFormatOptions,
  langOverride?: string | null
): string {
  try {
    const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
    if (Number.isNaN(d.getTime())) return String(dateInput);
    return new Intl.DateTimeFormat(
      getActiveIntlLocale(langOverride),
      options || { hour: '2-digit', minute: '2-digit' }
    ).format(d);
  } catch {
    return String(dateInput);
  }
}

export function formatLocaleDateTime(
  dateInput: string | Date | number,
  options?: Intl.DateTimeFormatOptions,
  langOverride?: string | null
): string {
  try {
    const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
    if (Number.isNaN(d.getTime())) return String(dateInput);
    return new Intl.DateTimeFormat(
      getActiveIntlLocale(langOverride),
      options || {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }
    ).format(d);
  } catch {
    return String(dateInput);
  }
}
