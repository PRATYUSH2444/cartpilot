import React, { useEffect, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Check, Globe, Moon, Sun, AlertCircle } from 'lucide-react';
import {
  ACTIVE_LANGUAGES,
  SupportedLanguageCode,
  getLanguageConfig,
} from '@cartpilot/shared/languages';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { getRoleHomePath } from '../../config/api';
import { SmartCartLogo } from '../../components/BrandMark';
import { Button } from '../../components/ui';
import {
  ThemePreference,
  applyThemePreference,
  getStoredThemePreference,
  saveThemePreference,
  subscribeSystemThemeChange,
} from '../../lib/theme';

export const ChooseLanguagePage: React.FC = () => {
  const { user, token, isAuthenticated, isLoading } = useAuth();
  const { language, isSaving, previewLanguage, setLanguage } = useLanguage();
  const { t } = useTranslation(['common', 'auth']);
  const location = useLocation();
  const navigate = useNavigate();

  const searchParams = new URLSearchParams(location.search);
  const isEditMode = searchParams.get('edit') === '1';

  const [selectedCode, setSelectedCode] = useState<SupportedLanguageCode>(language);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [themePref, setThemePref] = useState<ThemePreference>(() => getStoredThemePreference());
  const [isDark, setIsDark] = useState<boolean>(() =>
    applyThemePreference(getStoredThemePreference())
  );

  useEffect(() => {
    setIsDark(applyThemePreference(themePref));
    saveThemePreference(themePref);
    if (themePref === 'system') {
      return subscribeSystemThemeChange(() => setIsDark(applyThemePreference('system')));
    }
    return undefined;
  }, [themePref]);

  const toggleTheme = () =>
    setThemePref((prev) => (prev === 'dark' || (prev === 'system' && isDark) ? 'light' : 'dark'));

  useEffect(() => {
    setSelectedCode(language);
  }, [language]);

  const fromState = (location.state as { from?: { pathname?: string; search?: string } } | null)
    ?.from;
  const fromPath = fromState?.pathname;
  const destination =
    fromPath && fromPath !== '/choose-language' && !fromPath.startsWith('/login')
      ? `${fromPath}${fromState?.search || ''}`
      : user
        ? getRoleHomePath(user.role)
        : '/shopper';

  // Rule: Show /choose-language only when preferredLanguage is unset (unless opened via ?edit=1)
  if (!isLoading && isAuthenticated && token && user?.preferredLanguage && !isEditMode) {
    return <Navigate to={destination} replace />;
  }

  const handlePreviewCard = (code: SupportedLanguageCode) => {
    setSelectedCode(code);
    setErrorMsg(null);
    void previewLanguage(code);
  };

  const handleContinue = async () => {
    setErrorMsg(null);
    const ok = await setLanguage(selectedCode, { persist: true });
    if (!ok) {
      setErrorMsg(t('common:language.saveFailed'));
      return;
    }
    navigate(destination, { replace: true });
  };

  const selectedMeta = getLanguageConfig(selectedCode);

  return (
    <div className="min-h-dvh w-full flex flex-col lg:flex-row bg-[var(--bg)] text-[var(--ink)]">
      {/* Desktop Showcase Column (>= 1024px) */}
      <aside className="hidden lg:flex lg:w-[44%] shrink-0 flex-col justify-between p-10 xl:p-12 border-r border-white/10 bg-[var(--header)] text-[var(--header-ink)]">
        <div className="flex items-center justify-between">
          <SmartCartLogo size="md" />
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={t('common:theme.toggleAria')}
            className="min-w-[44px] min-h-[44px] rounded-[var(--r-control)] border border-white/15 bg-white/10 text-white/85 hover:text-white hover:bg-white/15 flex items-center justify-center cursor-pointer transition-colors"
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>

        <div className="my-auto max-w-md space-y-6">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-xs font-semibold text-white/90">
            <Globe className="w-3.5 h-3.5 text-[var(--primary)]" />
            <span>{t('common:language.previewBanner')}</span>
          </div>

          <div className="space-y-3">
            <p className="text-3xl xl:text-4xl font-bold tracking-tight leading-[1.2] text-white">
              {selectedMeta.sampleTitle}
            </p>
            <p className="text-[15px] text-white/80 leading-relaxed">
              {selectedMeta.sampleSubtitle}
            </p>
          </div>
        </div>

        <p className="text-xs text-white/70">{t('common:language.changeAnytimeHint')}</p>
      </aside>

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="lg:hidden px-4 h-14 flex items-center justify-between border-b border-[var(--line)] bg-[var(--surface)] shrink-0">
          <SmartCartLogo size="sm" />
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={t('common:theme.toggleAria')}
            className="min-w-[44px] min-h-[44px] -mr-2 rounded-[var(--r-control)] text-[var(--mut)] hover:text-[var(--ink)] flex items-center justify-center cursor-pointer transition-colors"
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </header>

        <main className="flex-1 flex flex-col items-center justify-start pt-6 sm:pt-10 lg:justify-center lg:py-10 px-4 sm:px-6">
          <div className="w-full max-w-[460px] space-y-6">
            <div className="space-y-1.5">
              <span className="inline-block text-xs font-semibold text-[var(--info)]">
                {t('auth:chooseLangStepBadge')}
              </span>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--ink)]">
                {t('common:language.chooseTitle')}
              </h1>
              <p className="text-sm text-[var(--mut)] leading-relaxed">
                {t('common:language.chooseSubtitle')}
              </p>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="p-3 rounded-[var(--r-card)] bg-[var(--error-soft)] border border-[var(--error)]/30 text-xs font-medium text-[var(--error)] flex items-start gap-2"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div
              role="radiogroup"
              aria-label={t('common:language.label')}
              className="grid grid-cols-1 gap-3"
            >
              {ACTIVE_LANGUAGES.map((lang) => {
                const isSelected = selectedCode === lang.code;
                return (
                  <button
                    key={lang.code}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    data-testid={`choose-language-card-${lang.code}`}
                    onClick={() => handlePreviewCard(lang.code)}
                    className={`w-full p-4 rounded-[var(--r-card)] border text-left transition-colors cursor-pointer flex items-center justify-between gap-3 ${
                      isSelected
                        ? 'border-[var(--primary)] bg-[var(--primary-soft)]'
                        : 'border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--surface-2)]'
                    }`}
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-lg font-bold text-[var(--ink)] leading-snug">
                          {lang.nativeName}
                        </span>
                        {lang.nativeName !== lang.englishName && (
                          <span className="text-xs font-medium text-[var(--mut)]">
                            {lang.englishName}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[var(--ink-2)] leading-snug line-clamp-2">
                        {lang.sampleTitle}
                      </p>
                    </div>

                    <span
                      className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 border ${
                        isSelected
                          ? 'bg-[var(--primary)] border-[var(--primary)] text-[var(--on-primary)]'
                          : 'border-[var(--line)] bg-[var(--surface-2)]'
                      }`}
                      aria-hidden="true"
                    >
                      {isSelected && <Check className="w-3.5 h-3.5" />}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="space-y-2.5 pt-1">
              <Button
                type="button"
                variant="primary"
                size="lg"
                fullWidth
                loading={isSaving}
                onClick={() => void handleContinue()}
                data-testid="choose-language-continue-btn"
              >
                {t('common:continue')}
              </Button>
              <p className="text-xs text-center text-[var(--mut)]">
                {t('common:language.changeAnytimeHint')}
              </p>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
};
