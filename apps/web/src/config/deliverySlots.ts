/**
 * deliverySlots.ts
 * Authoritative, single source of truth for delivery slot definitions & next-day date computation across SMARTCART.
 */

import {
  DEFAULT_LANGUAGE,
  getIntlLocale,
  normalizeLanguageCode,
} from '@cartpilot/shared/languages';
import i18n from '../i18n';

export type SlotId = 'morning' | 'evening';

export interface DeliverySlotDefinition {
  id: SlotId;
  label: string; // "Morning Delivery" | "Evening Delivery"
  timeRange: string; // "6:00 AM – 10:00 AM" | "5:00 PM – 9:00 PM"
  startHour: number;
  endHour: number;
}

export const DELIVERY_SLOTS: DeliverySlotDefinition[] = [
  {
    id: 'morning',
    label: 'Morning Delivery',
    timeRange: '6:00 AM – 10:00 AM',
    startHour: 6,
    endHour: 10,
  },
  {
    id: 'evening',
    label: 'Evening Delivery',
    timeRange: '5:00 PM – 9:00 PM',
    startHour: 17,
    endHour: 21,
  },
];

const TOMORROW_WORD: Record<string, string> = {
  en: 'Tomorrow',
  hi: 'कल',
  gu: 'આવતીકાલે',
};

const SLOT_LABELS: Record<string, Record<SlotId, { label: string; timeRange: string }>> = {
  en: {
    morning: { label: 'Morning Delivery', timeRange: '6:00 AM – 10:00 AM' },
    evening: { label: 'Evening Delivery', timeRange: '5:00 PM – 9:00 PM' },
  },
  hi: {
    morning: { label: 'सुबह की डिलीवरी', timeRange: '6:00 AM – 10:00 AM' },
    evening: { label: 'शाम की डिलीवरी', timeRange: '5:00 PM – 9:00 PM' },
  },
  gu: {
    morning: { label: 'સવારની ડિલિવરી', timeRange: '6:00 AM – 10:00 AM' },
    evening: { label: 'સાંજની ડિલિવરી', timeRange: '5:00 PM – 9:00 PM' },
  },
};

export function getLocalizedSlotDefinition(slotId: SlotId, langOverride?: string | null) {
  const code = normalizeLanguageCode(langOverride || i18n.language, DEFAULT_LANGUAGE);
  return SLOT_LABELS[code]?.[slotId] || SLOT_LABELS.en[slotId];
}

/**
 * Computes the real NEXT-DAY delivery date in Indian Standard Time (IST, UTC+5:30).
 * Rule: Every order placed is delivered NEXT DAY. No same-day delivery option.
 */
export function getNextDayDeliveryDate(
  now: Date = new Date(),
  langOverride?: string | null
): {
  date: Date;
  isoDateString: string; // YYYY-MM-DD
  dayOfWeek: string;
  dayOfMonth: number;
  monthName: string;
  formattedDate: string;
} {
  const utcMillis = now.getTime() + now.getTimezoneOffset() * 60000;
  const istOffsetMillis = 5.5 * 60 * 60 * 1000;
  const istNow = new Date(utcMillis + istOffsetMillis);

  const nextDay = new Date(istNow);
  nextDay.setDate(nextDay.getDate() + 1);

  const code = normalizeLanguageCode(langOverride || i18n.language, DEFAULT_LANGUAGE);
  const intlLocale = getIntlLocale(code);

  const dayOfWeek = new Intl.DateTimeFormat(intlLocale, { weekday: 'short' }).format(nextDay);
  const monthName = new Intl.DateTimeFormat(intlLocale, { month: 'short' }).format(nextDay);
  const dayOfMonth = nextDay.getDate();
  const year = nextDay.getFullYear();
  const monthPadded = String(nextDay.getMonth() + 1).padStart(2, '0');
  const datePadded = String(dayOfMonth).padStart(2, '0');
  const tomorrow = TOMORROW_WORD[code] || TOMORROW_WORD.en;

  return {
    date: nextDay,
    isoDateString: `${year}-${monthPadded}-${datePadded}`,
    dayOfWeek,
    dayOfMonth,
    monthName,
    formattedDate: `${tomorrow}, ${dayOfWeek} ${dayOfMonth} ${monthName}`,
  };
}

/**
 * Formats full human-readable delivery slot string:
 * e.g. "Tomorrow, Sat 28 Nov · 6:00 AM – 10:00 AM"
 */
export function formatFullDeliverySlot(
  slotId: SlotId,
  now: Date = new Date(),
  langOverride?: string | null
): string {
  const slotDef = getLocalizedSlotDefinition(slotId, langOverride);
  const { formattedDate } = getNextDayDeliveryDate(now, langOverride);
  return `${formattedDate} · ${slotDef.timeRange}`;
}
