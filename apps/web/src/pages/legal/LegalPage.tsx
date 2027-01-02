import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { SmartCartLogo } from '../../components/BrandMark';
import { LanguageSwitcher } from '../../components/ui/LanguageSwitcher';
import {
  BUSINESS_DISCLOSURE_FIELDS,
  LEGAL_POLICIES,
  LEGAL_POLICY_ORDER,
  LegalDocSlug,
} from '../../config/legalPolicies';

interface LegalPageProps {
  doc: LegalDocSlug;
}

function getInitialLandingDark(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const saved = window.localStorage.getItem('cartpilot_theme');
    if (saved === 'dark') return true;
    if (saved === 'light') return false;
    return Boolean(window.matchMedia?.('(prefers-color-scheme: dark)').matches);
  } catch {
    return false;
  }
}

function applyLandingTheme(isDark: boolean, persist = false) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.setAttribute('data-landing-final', 'true');
  root.setAttribute('data-landing-theme', isDark ? 'dark' : 'light');
  root.style.colorScheme = isDark ? 'dark' : 'light';
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', isDark ? '#12100F' : '#FBF9F7');
  if (persist) {
    try {
      window.localStorage.setItem('cartpilot_theme', isDark ? 'dark' : 'light');
    } catch {
      // ignore
    }
  }
}

export const LegalPage: React.FC<LegalPageProps> = ({ doc }) => {
  const policy = LEGAL_POLICIES[doc];
  const [isDark, setIsDark] = useState<boolean>(getInitialLandingDark);

  useEffect(() => {
    applyLandingTheme(isDark, false);
  }, [isDark]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const prevTitle = document.title;
    document.title = `${policy.title} — SMARTCART`;
    return () => {
      document.title = prevTitle;
    };
  }, [policy.title]);

  const handleToggleTheme = () => {
    setIsDark((prev) => {
      const next = !prev;
      applyLandingTheme(next, true);
      return next;
    });
  };

  return (
    <div
      data-landing-final="true"
      data-landing-theme={isDark ? 'dark' : 'light'}
      className="min-h-dvh bg-lp-bg text-lp-text font-lp-body px-4 py-8 sm:px-6 lg:px-10 overflow-x-clip"
    >
      <div className="max-w-3xl mx-auto space-y-6">
        <header className="flex items-center justify-between border-b border-lp-line pb-4 gap-3 flex-wrap">
          <Link
            to="/"
            className="inline-flex items-center gap-3 text-sm font-semibold text-lp-text hover:text-lp-delivery transition-colors min-h-[44px]"
          >
            <span aria-hidden="true">←</span>
            <SmartCartLogo size="xs" />
            <span>Back to home</span>
          </Link>

          <div className="flex items-center gap-4 flex-wrap">
            <nav
              aria-label="Policy documents"
              className="flex items-center gap-4 flex-wrap text-xs sm:text-sm"
            >
              {LEGAL_POLICY_ORDER.map((item) => {
                const active = item.slug === policy.slug;
                return (
                  <Link
                    key={item.slug}
                    to={item.route}
                    aria-current={active ? 'page' : undefined}
                    className={`min-h-[40px] inline-flex items-center transition-colors ${
                      active
                        ? 'font-bold text-lp-delivery underline'
                        : 'text-lp-muted hover:text-lp-text'
                    }`}
                  >
                    {item.navLabel}
                  </Link>
                );
              })}
            </nav>

            <LanguageSwitcher variant="landing" compact />
            <button
              type="button"
              onClick={handleToggleTheme}
              aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
              className="inline-flex items-center justify-center w-10 h-10 rounded-xl border border-lp-line bg-lp-surface text-lp-text hover:bg-lp-surface-alt transition-colors"
            >
              {isDark ? (
                <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" aria-hidden="true">
                  <circle cx="12" cy="12" r="4" stroke="currentColor" strokeWidth="2" />
                  <path
                    d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                </svg>
              ) : (
                <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" aria-hidden="true">
                  <path
                    d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              )}
            </button>
          </div>
        </header>

        <article className="p-6 sm:p-8 rounded-2xl bg-lp-surface border border-lp-line space-y-6">
          <div className="space-y-1.5">
            <h1 className="font-lp-heading text-2xl sm:text-3xl font-bold text-lp-text">
              {policy.title}
            </h1>
            <p className="text-xs text-lp-muted">{policy.effectiveNote}</p>
          </div>

          <div className="space-y-5 text-sm text-lp-muted leading-relaxed">
            {policy.sections.map((sec) => (
              <section key={sec.heading} className="space-y-1.5">
                <h2 className="font-lp-heading text-base font-bold text-lp-text">{sec.heading}</h2>
                <p>{sec.body}</p>
              </section>
            ))}
          </div>

          <aside className="pt-5 border-t border-lp-line space-y-2 text-xs text-lp-muted">
            <p className="font-semibold text-lp-text">Platform Information</p>
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {BUSINESS_DISCLOSURE_FIELDS.map((field) => (
                <div key={field.label}>
                  <dt className="font-medium text-lp-text">{field.label}</dt>
                  <dd>{field.value}</dd>
                </div>
              ))}
            </dl>
          </aside>
        </article>
      </div>
    </div>
  );
};
