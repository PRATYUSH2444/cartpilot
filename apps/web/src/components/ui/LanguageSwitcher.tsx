import React, { useEffect, useRef, useState } from 'react';
import { Globe, Check, ChevronDown } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  ACTIVE_LANGUAGES,
  DEFAULT_LANGUAGE,
  SupportedLanguageCode,
  getLanguageConfig,
  normalizeLanguageCode,
} from '@cartpilot/shared/languages';
import i18n, { saveStoredLanguagePreference, syncDocumentLanguage } from '../../i18n';
import { useOptionalLanguage } from '../../context/LanguageContext';

export interface LanguageSwitcherProps {
  variant?: 'landing' | 'surface' | 'headerDark';
  compact?: boolean;
  borderless?: boolean;
  onLanguageChange?: (code: SupportedLanguageCode) => void;
}

const SHORT_CODES: Record<string, string> = {
  en: 'EN',
  hi: 'हिं',
  gu: 'ગુ',
};

export const LanguageSwitcher: React.FC<LanguageSwitcherProps> = ({
  variant = 'surface',
  compact = false,
  borderless = false,
  onLanguageChange,
}) => {
  const { t, i18n: reactI18n } = useTranslation('common');
  const langCtx = useOptionalLanguage();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const activeCode = normalizeLanguageCode(
    langCtx?.language || reactI18n.language || i18n.language,
    DEFAULT_LANGUAGE
  );
  const activeMeta = getLanguageConfig(activeCode);
  const shownLabel = compact
    ? SHORT_CODES[activeCode] || activeCode.toUpperCase()
    : activeMeta.nativeName;

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const handleSelect = async (code: SupportedLanguageCode) => {
    setOpen(false);
    if (langCtx) {
      await langCtx.setLanguage(code, { persist: true });
    } else {
      saveStoredLanguagePreference(code);
      syncDocumentLanguage(code);
      await i18n.changeLanguage(code);
    }
    onLanguageChange?.(code);
  };

  const buttonClasses =
    variant === 'landing'
      ? borderless
        ? 'inline-flex items-center justify-center gap-1 min-h-[42px] px-2.5 rounded-[10px] text-lp-text hover:bg-lp-surface-alt text-xs font-semibold transition-colors cursor-pointer'
        : 'inline-flex items-center justify-center gap-1.5 min-h-[44px] px-2.5 sm:px-3 rounded-xl border border-lp-line bg-lp-surface text-lp-text hover:bg-lp-surface-alt text-xs font-semibold transition-colors cursor-pointer'
      : variant === 'headerDark'
        ? 'inline-flex items-center justify-center gap-1.5 min-h-[44px] px-2.5 sm:px-3 rounded-[var(--r-control)] border border-white/15 bg-white/10 text-white hover:bg-white/15 text-xs font-semibold transition-colors cursor-pointer'
        : 'inline-flex items-center justify-center gap-1.5 min-h-[44px] px-2.5 sm:px-3 rounded-[var(--r-control)] border border-[var(--line)] bg-[var(--surface-2)] text-[var(--ink)] hover:bg-[var(--surface)] text-xs font-semibold transition-colors cursor-pointer';

  const menuClasses =
    variant === 'landing'
      ? 'bg-lp-surface border border-lp-line text-lp-text'
      : 'bg-[var(--surface)] border border-[var(--line)] text-[var(--ink)]';

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        data-testid="language-switcher-trigger"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`${shownLabel} — ${t('language.switcherAria', { defaultValue: 'Switch interface language' })}`}
        className={buttonClasses}
      >
        <Globe className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span className="whitespace-nowrap">{shownLabel}</span>
        <ChevronDown className="w-3.5 h-3.5 opacity-75 shrink-0" aria-hidden="true" />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label={t('language.label', { defaultValue: 'Language' })}
          className={`absolute right-0 mt-1.5 w-48 max-w-[calc(100vw-1rem)] rounded-[var(--r-card)] shadow-[var(--shadow-float)] py-1.5 z-[80] ${menuClasses}`}
        >
          {ACTIVE_LANGUAGES.map((lang) => {
            const selected = lang.code === activeCode;
            const itemHover =
              variant === 'landing' ? 'hover:bg-lp-surface-alt' : 'hover:bg-[var(--surface-2)]';
            return (
              <button
                key={lang.code}
                type="button"
                role="option"
                aria-selected={selected}
                data-testid={`language-option-${lang.code}`}
                onClick={() => void handleSelect(lang.code)}
                className={`w-full min-h-[44px] px-3.5 py-2 flex items-center justify-between gap-2 text-left text-sm cursor-pointer transition-colors ${itemHover}`}
              >
                <div className="min-w-0">
                  <div className={selected ? 'font-bold' : 'font-medium'}>{lang.nativeName}</div>
                  {lang.nativeName !== lang.englishName && (
                    <div className="text-[11px] opacity-70">{lang.englishName}</div>
                  )}
                </div>
                {selected && (
                  <Check
                    className="w-4 h-4 text-[var(--primary-text)] shrink-0"
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
