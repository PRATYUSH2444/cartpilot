import { useState, useEffect } from 'react';
import { getActiveIntlLocale } from '../utils/shopperDisplay';
import { DEFAULT_LANGUAGE, normalizeLanguageCode } from '@cartpilot/shared/languages';
import i18n from '../i18n';

export interface LiveClockState {
  greeting: 'Good morning' | 'Good afternoon' | 'Good evening' | 'Welcome back';
  formattedDate: string; // e.g. "Today, 7 Nov 2026"
  formattedTime: string; // e.g. "4:15 PM"
  hour: number;
  rawDate: Date;
}

const TODAY_WORD: Record<string, string> = {
  en: 'Today',
  hi: 'आज',
  gu: 'આજે',
};

/**
 * Real-time clock and timezone-aware greeting hook.
 * Computes hours and dates strictly according to the specified store timezone (defaults to Asia/Kolkata).
 * Automatically updates every 5 seconds so midnight rollovers and 12:00 PM / 5:00 PM greeting
 * boundaries transition dynamically without requiring a page refresh.
 */
export function useLiveClock(timezone: string = 'Asia/Kolkata'): LiveClockState {
  const [clock, setClock] = useState<LiveClockState>(() => getClockState(new Date(), timezone));

  useEffect(() => {
    setClock(getClockState(new Date(), timezone));

    const interval = setInterval(() => {
      setClock(getClockState(new Date(), timezone));
    }, 5000);

    return () => clearInterval(interval);
  }, [timezone]);

  return clock;
}

function getClockState(now: Date, timezone: string): LiveClockState {
  const activeLocale = getActiveIntlLocale();
  const langCode = normalizeLanguageCode(i18n.language, DEFAULT_LANGUAGE);
  const todayWord = TODAY_WORD[langCode] || TODAY_WORD.en;

  let hour = now.getHours();
  try {
    const hourFormatter = new Intl.DateTimeFormat(activeLocale, {
      timeZone: timezone,
      hour: 'numeric',
      hour12: false,
    });
    const parsedHour = parseInt(hourFormatter.format(now), 10);
    if (!isNaN(parsedHour)) {
      hour = parsedHour;
    }
  } catch {
    hour = now.getHours();
  }

  let greeting: LiveClockState['greeting'] = 'Good morning';
  if (hour >= 5 && hour < 12) {
    greeting = 'Good morning';
  } else if (hour >= 12 && hour < 17) {
    greeting = 'Good afternoon';
  } else if (hour >= 17 && hour < 21) {
    greeting = 'Good evening';
  } else {
    greeting = 'Welcome back';
  }

  let formattedDate = '';
  try {
    const dayFormatter = new Intl.DateTimeFormat(activeLocale, {
      timeZone: timezone,
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
    formattedDate = `${todayWord}, ${dayFormatter.format(now)}`;
  } catch {
    formattedDate = `${todayWord}, ${now.getDate()}`;
  }

  let formattedTime = '';
  try {
    const timeFormatter = new Intl.DateTimeFormat(activeLocale, {
      timeZone: timezone,
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    });
    formattedTime = timeFormatter.format(now);
  } catch {
    formattedTime = now.toLocaleTimeString(activeLocale, { hour: '2-digit', minute: '2-digit' });
  }

  return {
    greeting,
    formattedDate,
    formattedTime,
    hour,
    rawDate: now,
  };
}
