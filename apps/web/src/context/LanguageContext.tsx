import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import {
  DEFAULT_LANGUAGE,
  SupportedLanguageCode,
  getIntlLocale,
  normalizeLanguageCode,
} from '@cartpilot/shared/languages';
import i18n, {
  getStoredLanguagePreference,
  resolveInitialLanguage,
  saveStoredLanguagePreference,
  syncDocumentLanguage,
} from '../i18n';
import { API_BASE } from '../config/api';
import { useAuth } from './AuthContext';

interface LanguageContextValue {
  language: SupportedLanguageCode;
  intlLocale: string;
  hasExplicitUserPreference: boolean;
  isSaving: boolean;
  previewLanguage: (code: SupportedLanguageCode) => Promise<void>;
  setLanguage: (code: SupportedLanguageCode, options?: { persist?: boolean }) => Promise<boolean>;
  applyServerLanguage: (code: string | null | undefined) => Promise<void>;
  formatCurrency: (paise: number, decimals?: number) => string;
  formatRupees: (rupees: number, decimals?: number) => string;
  formatDate: (date: string | number | Date, options?: Intl.DateTimeFormatOptions) => string;
  formatTime: (date: string | number | Date, options?: Intl.DateTimeFormatOptions) => string;
  formatNumber: (value: number, options?: Intl.NumberFormatOptions) => string;
}

const LanguageContext = createContext<LanguageContextValue | undefined>(undefined);

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, token, authFetch, setUserProfile } = useAuth();
  useTranslation();

  const [language, setLanguageState] = useState<SupportedLanguageCode>(() =>
    resolveInitialLanguage(user?.preferredLanguage)
  );
  const [isSaving, setIsSaving] = useState(false);

  const applyClientLanguage = useCallback(async (code: SupportedLanguageCode) => {
    setLanguageState(code);
    syncDocumentLanguage(code);
    if (i18n.language !== code) {
      await i18n.changeLanguage(code);
    }
  }, []);

  // Reconcile language on auth session change: DB preference > localStorage > browser > en
  useEffect(() => {
    const dbLang = user?.preferredLanguage;
    if (dbLang) {
      const normalized = normalizeLanguageCode(dbLang, DEFAULT_LANGUAGE);
      saveStoredLanguagePreference(normalized);
      void applyClientLanguage(normalized);
      return;
    }

    // If user is authenticated cleanly without DB preference, keep existing local/browser preview active
    const resolved = resolveInitialLanguage(null);
    void applyClientLanguage(resolved);
  }, [user?.id, user?.preferredLanguage, applyClientLanguage]);

  const previewLanguage = useCallback(
    async (code: SupportedLanguageCode) => {
      const normalized = normalizeLanguageCode(code, DEFAULT_LANGUAGE);
      await applyClientLanguage(normalized);
    },
    [applyClientLanguage]
  );

  const applyServerLanguage = useCallback(
    async (code: string | null | undefined) => {
      if (!code) return;
      const normalized = normalizeLanguageCode(code, DEFAULT_LANGUAGE);
      saveStoredLanguagePreference(normalized);
      await applyClientLanguage(normalized);
      if (user) {
        setUserProfile({ ...user, preferredLanguage: normalized });
      }
    },
    [user, applyClientLanguage, setUserProfile]
  );

  const setLanguage = useCallback(
    async (code: SupportedLanguageCode, options?: { persist?: boolean }): Promise<boolean> => {
      const normalized = normalizeLanguageCode(code, DEFAULT_LANGUAGE);
      const shouldPersist = options?.persist ?? true;
      const previous = language;

      saveStoredLanguagePreference(normalized);
      await applyClientLanguage(normalized);

      if (!shouldPersist || !token || !user) {
        return true;
      }

      setIsSaving(true);
      try {
        const res = await authFetch(`${API_BASE}/me/preferences`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ preferredLanguage: normalized }),
        });
        if (!res.ok) {
          saveStoredLanguagePreference(previous);
          await applyClientLanguage(previous);
          return false;
        }
        setUserProfile({ ...user, preferredLanguage: normalized });
        return true;
      } catch {
        saveStoredLanguagePreference(previous);
        await applyClientLanguage(previous);
        return false;
      } finally {
        setIsSaving(false);
      }
    },
    [language, token, user, authFetch, applyClientLanguage, setUserProfile]
  );

  const intlLocale = getIntlLocale(language);

  const formatCurrency = useCallback(
    (paise: number, decimals = 0) => {
      const rupees = (Number(paise) || 0) / 100;
      const fractionDigits = decimals > 0 || paise % 100 !== 0 ? Math.max(decimals, 2) : 0;
      return new Intl.NumberFormat(intlLocale, {
        style: 'currency',
        currency: 'INR',
        minimumFractionDigits: fractionDigits,
        maximumFractionDigits: fractionDigits,
      }).format(rupees);
    },
    [intlLocale]
  );

  const formatRupees = useCallback(
    (rupees: number, decimals = 0) => {
      const val = Number(rupees) || 0;
      const fractionDigits = decimals > 0 ? decimals : val % 1 === 0 ? 0 : 2;
      return new Intl.NumberFormat(intlLocale, {
        style: 'currency',
        currency: 'INR',
        minimumFractionDigits: fractionDigits,
        maximumFractionDigits: fractionDigits,
      }).format(val);
    },
    [intlLocale]
  );

  const formatDate = useCallback(
    (date: string | number | Date, options?: Intl.DateTimeFormatOptions) => {
      try {
        return new Intl.DateTimeFormat(
          intlLocale,
          options || { day: '2-digit', month: 'short', year: 'numeric' }
        ).format(new Date(date));
      } catch {
        return String(date);
      }
    },
    [intlLocale]
  );

  const formatTime = useCallback(
    (date: string | number | Date, options?: Intl.DateTimeFormatOptions) => {
      try {
        return new Intl.DateTimeFormat(
          intlLocale,
          options || { hour: '2-digit', minute: '2-digit' }
        ).format(new Date(date));
      } catch {
        return String(date);
      }
    },
    [intlLocale]
  );

  const formatNumber = useCallback(
    (value: number, options?: Intl.NumberFormatOptions) =>
      new Intl.NumberFormat(intlLocale, options).format(Number(value) || 0),
    [intlLocale]
  );

  const hasExplicitUserPreference = Boolean(
    user?.preferredLanguage || getStoredLanguagePreference()
  );

  return (
    <LanguageContext.Provider
      value={{
        language,
        intlLocale,
        hasExplicitUserPreference,
        isSaving,
        previewLanguage,
        setLanguage,
        applyServerLanguage,
        formatCurrency,
        formatRupees,
        formatDate,
        formatTime,
        formatNumber,
      }}
    >
      {children}
    </LanguageContext.Provider>
  );
};

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    throw new Error('useLanguage must be used within a LanguageProvider');
  }
  return ctx;
}

export function useOptionalLanguage(): LanguageContextValue | undefined {
  return useContext(LanguageContext);
}
