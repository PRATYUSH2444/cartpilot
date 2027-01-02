import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { SmartCartLogo } from '../../components/BrandMark';
import { LanguageSwitcher } from '../../components/ui/LanguageSwitcher';
import { API_BASE, getRoleHomePath } from '../../config/api';
import { DELIVERY_SLOTS } from '../../config/deliverySlots';
import { PRICING_CONFIG } from '../../config/pricingConfig';
import { OFFICIAL_COUPONS } from '../../config/couponConfig';
import {
  checkPincodeServiceability,
  DELIVERY_HUB_AREAS,
  PincodeCheckResult,
} from '../../config/deliveryAreasConfig';
import { LEGAL_POLICIES, LEGAL_POLICY_ORDER, LegalDocSlug } from '../../config/legalPolicies';
import { LANDING_FAQ_ENTRIES, STATIC_DISH_EXAMPLES, StaticDishExample } from './landingPresets';

interface LandingNavItem {
  id: 'how-it-works' | 'delivery-and-fees' | 'support';
  labelKey:
    | 'shopper:landing.howItWorks'
    | 'shopper:landing.deliveryAndOffers'
    | 'shopper:landing.contactAndSupport';
}

const NAV_ITEMS: LandingNavItem[] = [
  { id: 'how-it-works', labelKey: 'shopper:landing.howItWorks' },
  { id: 'delivery-and-fees', labelKey: 'shopper:landing.deliveryAndOffers' },
  { id: 'support', labelKey: 'shopper:landing.contactAndSupport' },
];

interface SupportReceipt {
  ticketId: string;
  emailSentToCustomer: boolean;
  copy: {
    name: string;
    contact: string;
    orderNumber: string;
    message: string;
    createdAt: string;
  };
}

const ThemeIcon: React.FC<{ isDark: boolean }> = ({ isDark }) =>
  isDark ? (
    <svg viewBox="0 0 24 24" className="w-[18px] h-[18px]" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="4" stroke="currentColor" strokeWidth="2" />
      <path
        d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  ) : (
    <svg viewBox="0 0 24 24" className="w-[18px] h-[18px]" fill="none" aria-hidden="true">
      <path
        d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );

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
      // ignore storage errors
    }
  }
}

function detectSignedInDestination(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const tabRole = window.sessionStorage.getItem('cartpilot_tab_role');
    if (tabRole && window.localStorage.getItem(`cartpilot_has_session_${tabRole}`) === 'true') {
      return getRoleHomePath(tabRole);
    }
    const roles: Array<'ADMIN' | 'OMS_OPERATOR' | 'MERCHANT' | 'CUSTOMER'> = [
      'CUSTOMER',
      'MERCHANT',
      'OMS_OPERATOR',
      'ADMIN',
    ];
    for (const r of roles) {
      if (window.localStorage.getItem(`cartpilot_has_session_${r}`) === 'true') {
        return getRoleHomePath(r);
      }
    }
    if (window.localStorage.getItem('cartpilot_has_session') === 'true') {
      const role = window.localStorage.getItem('cartpilot_user_role') || 'CUSTOMER';
      return getRoleHomePath(role);
    }
  } catch {
    return null;
  }
  return null;
}

export const LandingPage: React.FC = () => {
  const { t } = useTranslation(['shopper', 'common']);
  const [signedInHome, setSignedInHome] = useState<string | null>(null);
  const [isDark, setIsDark] = useState<boolean>(getInitialLandingDark);
  const [activeNav, setActiveNav] = useState<LandingNavItem['id']>('how-it-works');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Hero compact pincode check (pure shared config, zero API calls)
  const [pincodeInput, setPincodeInput] = useState('');
  const [pincodeResult, setPincodeResult] = useState<PincodeCheckResult | null>(null);

  // Interactive AI Meal-to-Cart showcase in Hero
  const [selectedDishId, setSelectedDishId] = useState<StaticDishExample['id']>('paneer-bhurji');

  // Collapsible Contact & Support card state
  const [supportOpen, setSupportOpen] = useState(false);
  const [supName, setSupName] = useState('');
  const [supContact, setSupContact] = useState('');
  const [supOrderNumber, setSupOrderNumber] = useState('');
  const [supMessage, setSupMessage] = useState('');
  const [supHoneypot, setSupHoneypot] = useState('');
  const [supSubmitting, setSupSubmitting] = useState(false);
  const [supError, setSupError] = useState<string | null>(null);
  const [supReceipt, setSupReceipt] = useState<SupportReceipt | null>(null);

  // In-page Policy <dialog> state (Back and Esc close it cleanly)
  const [activePolicySlug, setActivePolicySlug] = useState<LegalDocSlug | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    setSignedInHome(detectSignedInDestination());
  }, []);

  useEffect(() => {
    applyLandingTheme(isDark, false);
  }, [isDark]);

  // Listen to OS theme changes only when user hasn't set an explicit preference
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => {
      try {
        if (!window.localStorage.getItem('cartpilot_theme')) {
          setIsDark(e.matches);
        }
      } catch {
        setIsDark(e.matches);
      }
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Scroll-spy highlighting active nav section
  useEffect(() => {
    if (typeof window === 'undefined' || typeof IntersectionObserver === 'undefined') return;
    const sections = NAV_ITEMS.map((item) => document.getElementById(item.id)).filter(
      Boolean
    ) as HTMLElement[];
    if (sections.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setActiveNav(entry.target.id as LandingNavItem['id']);
          }
        }
      },
      { rootMargin: '-25% 0px -60% 0px', threshold: 0.05 }
    );

    for (const sec of sections) observer.observe(sec);
    return () => observer.disconnect();
  }, []);

  // Sync accessible <dialog>, scroll-lock background cleanly, and keep URL popstate in sync
  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (activePolicySlug) {
      if (typeof dlg.showModal === 'function' && !dlg.open) {
        dlg.showModal();
      }
      document.documentElement.style.overflow = 'hidden';
      return () => {
        document.documentElement.style.overflow = '';
      };
    }
    if (dlg.open) {
      dlg.close();
    }
    document.documentElement.style.overflow = '';
  }, [activePolicySlug]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onPopState = () => {
      const path = window.location.pathname.replace('/', '') as LegalDocSlug;
      if (path in LEGAL_POLICIES) {
        setActivePolicySlug(path);
      } else {
        setActivePolicySlug(null);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    if (!mobileMenuOpen || typeof document === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen]);

  const handleToggleTheme = () => {
    setIsDark((prev) => {
      const next = !prev;
      applyLandingTheme(next, true);
      return next;
    });
  };

  const openPolicyDialog = (e: React.MouseEvent, slug: LegalDocSlug) => {
    e.preventDefault();
    setActivePolicySlug(slug);
    if (typeof window !== 'undefined') {
      window.history.pushState({ legalDoc: slug }, '', LEGAL_POLICIES[slug].route);
    }
  };

  const closePolicyDialog = () => {
    setActivePolicySlug(null);
    if (typeof window !== 'undefined' && window.location.pathname !== '/') {
      window.history.pushState({}, '', '/');
    }
  };

  const scrollToSection = (e: React.MouseEvent, targetId: 'top' | LandingNavItem['id']) => {
    e.preventDefault();
    setMobileMenuOpen(false);
    if (targetId === 'support') {
      setSupportOpen(true);
    }
    if (targetId !== 'top') {
      setActiveNav(targetId);
    }
    const el = document.getElementById(targetId);
    if (el && typeof el.scrollIntoView === 'function') {
      const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
    }
  };

  const ctaLabel = signedInHome ? t('shopper:landing.openApp') : t('shopper:landing.startShopping');
  const ctaTarget = signedInHome ?? '/login';

  const activeDish =
    STATIC_DISH_EXAMPLES.find((d) => d.id === selectedDishId) ?? STATIC_DISH_EXAMPLES[0];

  const handlePincodeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPincodeResult(checkPincodeServiceability(pincodeInput));
  };

  const handleSupportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSupError(null);

    const cleanName = supName.trim();
    const cleanContact = supContact.trim();
    const cleanMessage = supMessage.trim();

    if (cleanName.length < 2) {
      setSupError('Please enter your name.');
      return;
    }
    const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanContact);
    const phoneOk = /^(?:\+?91[\s-]?)?[6-9]\d{9}$/.test(cleanContact.replace(/[\s-]/g, ''));
    if (!emailOk && !phoneOk) {
      setSupError('Enter a valid 10-digit Indian mobile number or email address.');
      return;
    }
    if (cleanMessage.length < 5) {
      setSupError('Please describe your question or issue.');
      return;
    }

    setSupSubmitting(true);
    try {
      const res = await fetch(`${API_BASE}/support/public`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: cleanName,
          contact: cleanContact,
          orderNumber: supOrderNumber.trim() || undefined,
          message: cleanMessage,
          website: supHoneypot,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success || !json?.data) {
        setSupError(
          json?.error?.message || 'Could not send your message right now. Please try again.'
        );
        return;
      }
      setSupReceipt(json.data as SupportReceipt);
      setSupName('');
      setSupContact('');
      setSupOrderNumber('');
      setSupMessage('');
      setSupHoneypot('');
    } catch {
      setSupError('Network error sending your message. Please try again.');
    } finally {
      setSupSubmitting(false);
    }
  };

  const activePolicy = activePolicySlug ? LEGAL_POLICIES[activePolicySlug] : null;
  const welcomeCoupon = OFFICIAL_COUPONS[0];
  const freshCoupon = OFFICIAL_COUPONS[1];
  const morningSlot = DELIVERY_SLOTS[0]?.timeRange ?? '6:00 AM – 10:00 AM';
  const eveningSlot = DELIVERY_SLOTS[1]?.timeRange ?? '5:00 PM – 9:00 PM';

  return (
    <div
      data-landing-final="true"
      data-landing-theme={isDark ? 'dark' : 'light'}
      className="min-h-dvh bg-lp-bg text-lp-text font-lp-body antialiased overflow-x-clip"
    >
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2.5 focus:rounded-xl focus:bg-lp-primary focus:text-lp-on-primary focus:text-sm font-semibold"
      >
        Skip to content
      </a>

      {/* 1. HEADER */}
      <header className="sticky top-0 z-30 bg-lp-bg/95 backdrop-blur-md border-b border-lp-line">
        <div className="max-w-6xl mx-auto px-3 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-2 sm:gap-4">
          <a
            href="#top"
            onClick={(e) => scrollToSection(e, 'top')}
            aria-label="SMARTCART home"
            className="inline-flex items-center min-h-[44px] shrink-0"
          >
            <SmartCartLogo size="xs" className="sm:hidden" />
            <SmartCartLogo size="sm" className="hidden sm:inline-flex" />
          </a>

          <nav
            aria-label="Primary navigation"
            className="hidden lg:flex items-center gap-6 xl:gap-8"
          >
            {NAV_ITEMS.map((item) => {
              const active = activeNav === item.id;
              return (
                <a
                  key={item.id}
                  href={`#${item.id}`}
                  onClick={(e) => scrollToSection(e, item.id)}
                  aria-current={active ? 'true' : undefined}
                  className={`relative min-h-[44px] inline-flex items-center text-sm transition-colors duration-200 motion-reduce:transition-none whitespace-nowrap ${
                    active
                      ? 'font-semibold text-lp-text'
                      : 'font-medium text-lp-muted hover:text-lp-text'
                  }`}
                >
                  <span>{t(item.labelKey)}</span>
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 bottom-1.5 h-0.5 rounded-full bg-lp-primary"
                    />
                  )}
                </a>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <div className="inline-flex items-center rounded-xl border border-lp-line bg-lp-surface p-0.5 shrink-0">
              <LanguageSwitcher variant="landing" compact borderless />
              <span className="hidden sm:block h-5 w-px bg-lp-line mx-0.5" aria-hidden="true" />
              <button
                id="landing-theme-toggle"
                type="button"
                onClick={handleToggleTheme}
                aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
                title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
                className="hidden sm:inline-flex items-center justify-center w-11 h-[42px] rounded-[10px] text-lp-text hover:bg-lp-surface-alt transition-colors duration-200 motion-reduce:transition-none cursor-pointer"
              >
                <ThemeIcon isDark={isDark} />
              </button>
            </div>

            <Link
              to={ctaTarget}
              className="hidden sm:inline-flex items-center justify-center min-h-[44px] px-4 rounded-xl bg-lp-primary hover:bg-lp-primary-hover text-lp-on-primary text-sm font-semibold transition-colors duration-200 motion-reduce:transition-none whitespace-nowrap"
            >
              {ctaLabel}
            </Link>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-expanded={mobileMenuOpen}
              aria-controls="landing-mobile-menu"
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              className="lg:hidden inline-flex items-center justify-center w-11 h-11 rounded-xl border border-lp-line bg-lp-surface text-lp-text hover:bg-lp-surface-alt transition-colors cursor-pointer shrink-0"
            >
              <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" aria-hidden="true">
                {mobileMenuOpen ? (
                  <path
                    d="M6 6l12 12M18 6L6 18"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                ) : (
                  <path
                    d="M4 7h16M4 12h16M4 17h16"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                )}
              </svg>
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <nav
            id="landing-mobile-menu"
            aria-label="Mobile navigation"
            className="lg:hidden border-t border-lp-line bg-lp-surface px-4 py-3.5 space-y-2 shadow-lg"
          >
            <div className="flex flex-col gap-1">
              {NAV_ITEMS.map((item) => {
                const active = activeNav === item.id;
                return (
                  <a
                    key={item.id}
                    href={`#${item.id}`}
                    onClick={(e) => scrollToSection(e, item.id)}
                    aria-current={active ? 'true' : undefined}
                    className={`min-h-[44px] px-3 rounded-xl flex items-center justify-between text-sm transition-colors ${
                      active
                        ? 'font-semibold text-lp-text bg-lp-surface-alt'
                        : 'font-medium text-lp-muted hover:text-lp-text hover:bg-lp-bg'
                    }`}
                  >
                    <span>{t(item.labelKey)}</span>
                    <span aria-hidden="true" className="text-xs opacity-60">
                      →
                    </span>
                  </a>
                );
              })}
            </div>

            <div className="sm:hidden pt-2 border-t border-lp-line flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={handleToggleTheme}
                aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
                className="flex-1 min-h-[44px] px-3 rounded-xl border border-lp-line bg-lp-bg text-lp-text hover:bg-lp-surface-alt inline-flex items-center justify-between text-sm font-medium transition-colors cursor-pointer"
              >
                <span>{isDark ? 'Light mode' : 'Dark mode'}</span>
                <ThemeIcon isDark={isDark} />
              </button>

              <Link
                to={ctaTarget}
                onClick={() => setMobileMenuOpen(false)}
                className="flex-1 inline-flex items-center justify-center min-h-[44px] px-4 rounded-xl bg-lp-primary hover:bg-lp-primary-hover text-lp-on-primary text-sm font-semibold transition-colors whitespace-nowrap"
              >
                {ctaLabel}
              </Link>
            </div>
          </nav>
        )}
      </header>

      <main id="main-content">
        {/* 2. HERO: Above-the-fold proportional fit across mobile & 100% laptop */}
        <section id="top" className="scroll-mt-20 py-6 sm:py-9 lg:py-11">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-7 lg:gap-10 items-start">
            <div className="lg:col-span-6 space-y-4 sm:space-y-5">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-lp-surface border border-lp-line text-xs font-semibold text-lp-text">
                <svg
                  viewBox="0 0 24 24"
                  className="w-3.5 h-3.5 text-lp-delivery shrink-0"
                  fill="none"
                  aria-hidden="true"
                >
                  <path
                    d="M12 3l1.9 5.3L19.2 10l-5.3 1.9L12 17.2l-1.9-5.3L4.8 10l5.3-1.7L12 3z"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinejoin="round"
                  />
                </svg>
                <span>{t('shopper:landing.heroEyebrow')}</span>
              </div>

              <div className="space-y-3">
                <h1 className="font-lp-heading font-bold tracking-[-0.03em] text-[1.875rem] sm:text-[2.375rem] lg:text-[2.65rem] leading-[1.08] text-lp-text">
                  {t('shopper:landing.heroTitle')}
                </h1>

                <p className="text-sm sm:text-base text-lp-muted leading-relaxed max-w-xl">
                  {t('shopper:landing.heroSubtitle')}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <Link
                  to={ctaTarget}
                  className="inline-flex items-center justify-center min-h-[46px] px-5 rounded-xl bg-lp-primary hover:bg-lp-primary-hover text-lp-on-primary font-semibold text-sm sm:text-base transition-colors duration-200 motion-reduce:transition-none"
                >
                  {ctaLabel}
                </Link>
                <a
                  href="#how-it-works"
                  onClick={(e) => scrollToSection(e, 'how-it-works')}
                  className="inline-flex items-center justify-center min-h-[46px] px-4 rounded-xl border border-lp-line bg-lp-surface hover:bg-lp-surface-alt text-lp-text font-medium text-sm transition-colors duration-200 motion-reduce:transition-none"
                >
                  {t('shopper:landing.browseStoreCta')}
                </a>
              </div>

              {/* Compact Pincode Availability Check (zero clutter, zero API calls) */}
              <div className="p-3.5 rounded-2xl bg-lp-surface border border-lp-line space-y-2.5 max-w-xl">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-lp-text">
                    {t('shopper:landing.checkPincodePrompt')}
                  </p>
                  <div className="flex flex-wrap gap-1.5 text-[11px]">
                    {DELIVERY_HUB_AREAS.map((hub) => {
                      const pin = hub.pincodes[0];
                      return (
                        <button
                          key={hub.storeId}
                          type="button"
                          onClick={() => {
                            setPincodeInput(pin);
                            setPincodeResult(checkPincodeServiceability(pin));
                          }}
                          className="min-h-[26px] px-2 rounded-md bg-lp-delivery-soft text-lp-delivery font-medium tabular-nums hover:opacity-85 transition-opacity"
                        >
                          {hub.regionLabel}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <form onSubmit={handlePincodeSubmit} className="flex gap-2" noValidate>
                  <label htmlFor="hero-pincode-input" className="sr-only">
                    Enter 6-digit pincode
                  </label>
                  <input
                    id="hero-pincode-input"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={pincodeInput}
                    onChange={(e) => setPincodeInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="6-digit pincode (e.g. 800001)"
                    className="flex-1 min-w-0 min-h-[44px] px-3.5 rounded-xl border border-lp-line bg-lp-bg text-sm text-lp-text placeholder:text-lp-muted focus:outline-none focus:border-lp-delivery tabular-nums"
                  />
                  <button
                    type="submit"
                    className="min-h-[44px] px-4 rounded-xl bg-lp-text text-lp-bg text-sm font-semibold hover:opacity-90 transition-opacity shrink-0"
                  >
                    Check
                  </button>
                </form>

                <div aria-live="polite">
                  {pincodeResult?.status === 'invalid' && (
                    <p className="text-xs font-medium text-lp-offer" role="alert">
                      {pincodeResult.message}
                    </p>
                  )}

                  {pincodeResult?.status === 'served' && (
                    <div className="p-2.5 rounded-xl bg-lp-delivery-soft border border-lp-delivery/25 space-y-0.5 text-xs">
                      <p className="font-semibold text-lp-delivery">
                        We deliver to {pincodeResult.pincode} · {pincodeResult.hub.city}
                      </p>
                      <p className="text-lp-text tabular-nums">
                        Next-day slots: {pincodeResult.slots[0]?.timeRange} &amp;{' '}
                        {pincodeResult.slots[1]?.timeRange}
                      </p>
                    </div>
                  )}

                  {pincodeResult?.status === 'not_served' && (
                    <div className="p-2.5 rounded-xl bg-lp-surface-alt border border-lp-line space-y-0.5 text-xs">
                      <p className="font-semibold text-lp-text">
                        We don’t deliver to {pincodeResult.pincode} yet.
                      </p>
                      <p className="text-lp-muted">
                        Currently available in select areas of{' '}
                        {pincodeResult.servedCities.join(', ')}.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Interactive AI Meal-to-Cart Showcase */}
            <div className="lg:col-span-6">
              <div className="rounded-2xl bg-lp-surface border border-lp-line p-4 sm:p-5 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-lp-line pb-3">
                  <div className="flex items-center gap-2.5">
                    <span
                      className="w-8 h-8 rounded-lg bg-lp-delivery-soft text-lp-delivery flex items-center justify-center shrink-0"
                      aria-hidden="true"
                    >
                      <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none">
                        <path
                          d="M12 3l1.9 5.3L19.2 10l-5.3 1.9L12 17.2l-1.9-5.3L4.8 10l5.3-1.7L12 3z"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </span>
                    <div>
                      <p className="font-lp-heading font-semibold text-sm text-lp-text">
                        SMARTCART AI Planner
                      </p>
                      <p className="text-[11px] text-lp-muted">
                        Interactive preview · English &amp; Hinglish
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5" role="group" aria-label="Sample dishes">
                    {STATIC_DISH_EXAMPLES.map((dish) => {
                      const active = dish.id === activeDish.id;
                      return (
                        <button
                          key={dish.id}
                          type="button"
                          onClick={() => setSelectedDishId(dish.id)}
                          aria-pressed={active}
                          className={`min-h-[32px] px-3 rounded-full text-xs font-medium border transition-colors duration-150 motion-reduce:transition-none ${
                            active
                              ? 'border-lp-text bg-lp-text text-lp-bg font-semibold'
                              : 'border-lp-line bg-lp-bg text-lp-text hover:bg-lp-surface-alt'
                          }`}
                        >
                          {dish.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Prompt bubble */}
                <div className="flex justify-end">
                  <p className="inline-block px-3.5 py-2 rounded-2xl rounded-tr-sm bg-lp-text text-lp-bg text-xs sm:text-sm font-medium">
                    “{activeDish.promptExample}”
                  </p>
                </div>

                {/* Grounded AI Ingredient Match List */}
                <div className="rounded-xl bg-lp-bg border border-lp-line p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-lp-text">
                      Matched ingredients · {activeDish.label}
                    </span>
                    <span className="text-lp-muted">{activeDish.serves}</span>
                  </div>

                  <ul className="divide-y divide-lp-line text-sm">
                    {activeDish.items.map((item) => (
                      <li
                        key={item.name}
                        className="py-1.5 flex items-center justify-between gap-3 text-xs sm:text-sm"
                      >
                        <span className="font-medium text-lp-text">{item.name}</span>
                        <span className="flex items-center gap-2 shrink-0 tabular-nums">
                          <span className="text-lp-muted">{item.quantity}</span>
                          <span
                            className={`px-2 py-0.5 rounded-md text-[11px] font-medium ${
                              item.note === 'From hub'
                                ? 'bg-lp-delivery-soft text-lp-delivery'
                                : 'bg-lp-surface text-lp-muted border border-lp-line'
                            }`}
                          >
                            {item.note}
                          </span>
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>

                <p className="text-xs text-lp-muted">
                  AI never orders automatically—you untick kitchen basics and confirm every item at
                  checkout.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* 3. HOW IT WORKS */}
        <section id="how-it-works" className="scroll-mt-20 py-10 sm:py-12 border-t border-lp-line">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-7">
            <div className="max-w-2xl space-y-1.5">
              <h2 className="font-lp-heading font-bold text-2xl sm:text-3xl text-lp-text">
                How intelligent shopping works
              </h2>
              <p className="text-sm sm:text-base text-lp-muted">
                Skip searching item by item. SMARTCART AI bridges natural cooking prompts and real
                store inventory.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              <article className="rounded-2xl bg-lp-surface border border-lp-line p-5 sm:p-6 space-y-3">
                <div
                  className="w-10 h-10 rounded-xl bg-lp-primary text-lp-on-primary flex items-center justify-center"
                  aria-hidden="true"
                >
                  <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none">
                    <path
                      d="M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H9l-5 3V6z"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinejoin="round"
                    />
                  </svg>
                </div>
                <h3 className="font-lp-heading font-semibold text-base text-lp-text">
                  1. Ask in plain words
                </h3>
                <p className="text-sm text-lp-muted leading-relaxed">
                  Type a meal, serving count, or rough list in English or Hinglish. SMARTCART AI
                  understands what actually goes into the dish.
                </p>
              </article>

              <article className="rounded-2xl bg-lp-surface border border-lp-line p-5 sm:p-6 space-y-3">
                <div
                  className="w-10 h-10 rounded-xl bg-lp-delivery-soft text-lp-delivery flex items-center justify-center"
                  aria-hidden="true"
                >
                  <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none">
                    <path
                      d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinejoin="round"
                    />
                    <path
                      d="M12 12l8-4.5M12 12v9M12 12L4 7.5"
                      stroke="currentColor"
                      strokeWidth="2"
                    />
                  </svg>
                </div>
                <h3 className="font-lp-heading font-semibold text-base text-lp-text">
                  2. Grounded in real stock
                </h3>
                <p className="text-sm text-lp-muted leading-relaxed">
                  Every ingredient maps to verified local store packs and live availability—marking
                  what’s already in your pantry or out of stock.
                </p>
              </article>

              <article className="rounded-2xl bg-lp-surface border border-lp-line p-5 sm:p-6 space-y-3">
                <div
                  className="w-10 h-10 rounded-xl bg-lp-offer-soft text-lp-offer flex items-center justify-center"
                  aria-hidden="true"
                >
                  <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none">
                    <path
                      d="M9 12l2 2 4-4"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2" />
                  </svg>
                </div>
                <h3 className="font-lp-heading font-semibold text-base text-lp-text">
                  3. Approve &amp; schedule
                </h3>
                <p className="text-sm text-lp-muted leading-relaxed">
                  Edit quantities, pick tomorrow’s delivery window, apply offers, and confirm
                  payment only when you are completely ready.
                </p>
              </article>
            </div>
          </div>
        </section>

        {/* 4. DELIVERY & OFFERS */}
        <section
          id="delivery-and-fees"
          className="scroll-mt-20 py-10 sm:py-12 border-t border-lp-line"
        >
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-7">
            <div className="max-w-2xl space-y-1.5">
              <h2 className="font-lp-heading font-bold text-2xl sm:text-3xl text-lp-text">
                Transparent delivery &amp; offers
              </h2>
              <p className="text-sm sm:text-base text-lp-muted">
                Clear next-day slots, simple pricing, and multiple checkout choices—without hidden
                surprises.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              <div className="rounded-2xl bg-lp-surface border border-lp-line p-5 sm:p-6 space-y-2.5">
                <div className="flex items-center gap-2.5 text-lp-delivery">
                  <svg
                    viewBox="0 0 24 24"
                    className="w-5 h-5 shrink-0"
                    fill="none"
                    aria-hidden="true"
                  >
                    <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2" />
                    <path
                      d="M12 7v5l3 2"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                    />
                  </svg>
                  <h3 className="font-lp-heading font-semibold text-base text-lp-text">
                    Next-day time slots
                  </h3>
                </div>
                <p className="text-sm text-lp-muted leading-relaxed tabular-nums">
                  Choose Morning ({morningSlot}) or Evening ({eveningSlot}) delivery across selected
                  areas in Patna, Greater Noida, and Bengaluru.
                </p>
              </div>

              <div className="rounded-2xl bg-lp-surface border border-lp-line p-5 sm:p-6 space-y-3">
                <div className="flex items-center gap-2.5 text-lp-offer">
                  <svg
                    viewBox="0 0 24 24"
                    className="w-5 h-5 shrink-0"
                    fill="none"
                    aria-hidden="true"
                  >
                    <path
                      d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinejoin="round"
                    />
                    <circle cx="7" cy="7" r="1.5" fill="currentColor" />
                  </svg>
                  <h3 className="font-lp-heading font-semibold text-base text-lp-text">
                    Simple pricing &amp; coupons
                  </h3>
                </div>
                <p className="text-sm text-lp-muted leading-relaxed tabular-nums">
                  Free delivery at ₹{PRICING_CONFIG.freeDeliveryThreshold}+ (₹
                  {PRICING_CONFIG.deliveryFee} under ₹{PRICING_CONFIG.freeDeliveryThreshold}, ₹
                  {PRICING_CONFIG.platformFee} handling).
                </p>
                <div className="flex flex-wrap gap-1.5 text-xs tabular-nums">
                  {welcomeCoupon && (
                    <span className="px-2.5 py-1 rounded-lg bg-lp-offer-soft text-lp-offer font-semibold">
                      {welcomeCoupon.code}: ₹{welcomeCoupon.discountAmount} off ₹
                      {welcomeCoupon.minCartValue}+
                    </span>
                  )}
                  {freshCoupon && (
                    <span className="px-2.5 py-1 rounded-lg bg-lp-offer-soft text-lp-offer font-semibold">
                      {freshCoupon.code}: ₹{freshCoupon.discountAmount} off ₹
                      {freshCoupon.minCartValue}+
                    </span>
                  )}
                </div>
              </div>

              <div className="rounded-2xl bg-lp-surface border border-lp-line p-5 sm:p-6 space-y-2.5">
                <div className="flex items-center gap-2.5 text-lp-text">
                  <svg
                    viewBox="0 0 24 24"
                    className="w-5 h-5 shrink-0"
                    fill="none"
                    aria-hidden="true"
                  >
                    <path
                      d="M12 2l7 4v6c0 5-3.5 9-7 10-3.5-1-7-5-7-10V6l7-4z"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinejoin="round"
                    />
                    <path
                      d="M9 12l2 2 4-4"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                    />
                  </svg>
                  <h3 className="font-lp-heading font-semibold text-base text-lp-text">
                    Flexible checkout
                  </h3>
                </div>
                <p className="text-sm text-lp-muted leading-relaxed">
                  Pay via Razorpay UPI, cards, NetBanking, SMARTCART Wallet, or Cash on Delivery,
                  protected with OTP handover verification.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* 5. FAQ + SMOOTH COLLAPSIBLE CONTACT & SUPPORT */}
        <section id="support" className="scroll-mt-20 py-10 sm:py-12 border-t border-lp-line">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
            {/* FAQ Accordion (<details>) */}
            <div className="lg:col-span-6 space-y-4">
              <h2 className="font-lp-heading font-bold text-2xl sm:text-3xl text-lp-text">
                Questions &amp; answers
              </h2>

              <div className="divide-y divide-lp-line rounded-2xl bg-lp-surface border border-lp-line">
                {LANDING_FAQ_ENTRIES.map((faq) => (
                  <details key={faq.id} className="group p-4 sm:p-5">
                    <summary className="cursor-pointer list-none font-lp-heading font-semibold text-sm sm:text-base text-lp-text flex items-center justify-between gap-3 min-h-[28px]">
                      <span>{faq.question}</span>
                      <span
                        aria-hidden="true"
                        className="text-lp-muted text-lg leading-none group-open:rotate-45 transition-transform duration-200 motion-reduce:transition-none"
                      >
                        +
                      </span>
                    </summary>
                    <p className="mt-2.5 text-xs sm:text-sm text-lp-muted leading-relaxed">
                      {faq.answer}
                    </p>
                  </details>
                ))}
              </div>
            </div>

            {/* Smooth Expandable / Collapsible Contact & Support Card */}
            <div className="lg:col-span-6">
              <div className="rounded-2xl bg-lp-surface border border-lp-line overflow-hidden transition-shadow duration-200">
                <button
                  id="contact-support-toggle"
                  type="button"
                  onClick={() => setSupportOpen((prev) => !prev)}
                  aria-expanded={supportOpen}
                  aria-controls="contact-support-panel"
                  className="w-full p-5 sm:p-6 flex items-center justify-between gap-4 text-left hover:bg-lp-surface-alt/50 transition-colors duration-200 motion-reduce:transition-none focus:outline-none focus-visible:ring-2 focus-visible:ring-lp-primary"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <span
                      className="w-11 h-11 rounded-xl bg-lp-primary/15 text-lp-text flex items-center justify-center shrink-0"
                      aria-hidden="true"
                    >
                      <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none">
                        <path
                          d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10z"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </span>
                    <div className="min-w-0">
                      <h3 className="font-lp-heading font-semibold text-base sm:text-lg text-lp-text">
                        Contact &amp; Support
                      </h3>
                      <p className="text-xs text-lp-muted mt-0.5 leading-snug">
                        Questions, order help, or feedback · No login required
                      </p>
                    </div>
                  </div>

                  <span className="inline-flex items-center gap-2 shrink-0 text-xs font-semibold text-lp-text px-3 py-1.5 rounded-xl border border-lp-line bg-lp-bg whitespace-nowrap">
                    <span>{supportOpen ? 'Close' : 'Message us'}</span>
                    <svg
                      viewBox="0 0 24 24"
                      className={`w-4 h-4 transition-transform duration-300 ease-out motion-reduce:transition-none ${
                        supportOpen ? 'rotate-180' : 'rotate-0'
                      }`}
                      fill="none"
                      aria-hidden="true"
                    >
                      <path
                        d="M6 9l6 6 6-6"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </span>
                </button>

                {/* Smooth CSS Grid expand/collapse transition */}
                <div
                  id="contact-support-panel"
                  aria-hidden={!supportOpen}
                  className={`grid transition-[grid-template-rows,opacity,visibility] duration-300 ease-out motion-reduce:transition-none ${
                    supportOpen
                      ? 'grid-rows-[1fr] opacity-100 visible'
                      : 'grid-rows-[0fr] opacity-0 invisible pointer-events-none'
                  }`}
                >
                  <div className="overflow-hidden">
                    <div className="px-5 pb-5 sm:px-6 sm:pb-6 pt-4 border-t border-lp-line space-y-4">
                      <p className="text-xs text-lp-muted">
                        Our team reviews every ticket directly. Never share your OTP, password, or
                        card details here.
                      </p>

                      {supReceipt ? (
                        <div
                          role="status"
                          className="p-4 rounded-xl bg-lp-delivery-soft border border-lp-delivery/25 space-y-2.5 text-xs sm:text-sm"
                        >
                          <p className="font-semibold text-lp-delivery">
                            Ticket created: {supReceipt.ticketId}
                          </p>
                          <p className="text-lp-muted">
                            {supReceipt.emailSentToCustomer
                              ? 'A copy of this inquiry has also been sent to your email.'
                              : 'Save your ticket number above for follow-up.'}
                          </p>
                          <div className="p-3 rounded-lg bg-lp-surface border border-lp-line space-y-1 text-xs">
                            <p>
                              <strong className="text-lp-text">Name:</strong> {supReceipt.copy.name}
                            </p>
                            <p>
                              <strong className="text-lp-text">Contact:</strong>{' '}
                              {supReceipt.copy.contact}
                            </p>
                            {supReceipt.copy.orderNumber && (
                              <p>
                                <strong className="text-lp-text">Order number:</strong>{' '}
                                {supReceipt.copy.orderNumber}
                              </p>
                            )}
                            <p>
                              <strong className="text-lp-text">Message:</strong>{' '}
                              {supReceipt.copy.message}
                            </p>
                          </div>
                          <button
                            type="button"
                            tabIndex={supportOpen ? 0 : -1}
                            onClick={() => setSupReceipt(null)}
                            className="min-h-[40px] px-3.5 rounded-lg border border-lp-line bg-lp-surface text-xs font-semibold text-lp-text"
                          >
                            Send another message
                          </button>
                        </div>
                      ) : (
                        <form onSubmit={handleSupportSubmit} className="space-y-3" noValidate>
                          {/* Hidden honeypot */}
                          <div
                            className="sr-only"
                            aria-hidden="true"
                            style={{ position: 'absolute', left: '-9999px' }}
                          >
                            <label htmlFor="support-website">Website</label>
                            <input
                              id="support-website"
                              name="website"
                              type="text"
                              tabIndex={-1}
                              autoComplete="off"
                              value={supHoneypot}
                              onChange={(e) => setSupHoneypot(e.target.value)}
                            />
                          </div>

                          <div>
                            <label
                              htmlFor="support-name"
                              className="block text-xs font-semibold text-lp-text mb-1"
                            >
                              Name
                            </label>
                            <input
                              id="support-name"
                              type="text"
                              required
                              disabled={!supportOpen}
                              maxLength={120}
                              value={supName}
                              onChange={(e) => setSupName(e.target.value)}
                              placeholder="Your full name"
                              className="w-full min-h-[44px] px-3.5 rounded-xl border border-lp-line bg-lp-bg text-sm text-lp-text focus:outline-none focus:border-lp-delivery"
                            />
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <label
                                htmlFor="support-contact"
                                className="block text-xs font-semibold text-lp-text mb-1"
                              >
                                Mobile or email
                              </label>
                              <input
                                id="support-contact"
                                type="text"
                                required
                                disabled={!supportOpen}
                                maxLength={160}
                                value={supContact}
                                onChange={(e) => setSupContact(e.target.value)}
                                placeholder="10-digit mobile or email"
                                className="w-full min-h-[44px] px-3.5 rounded-xl border border-lp-line bg-lp-bg text-sm text-lp-text focus:outline-none focus:border-lp-delivery"
                              />
                            </div>

                            <div>
                              <label
                                htmlFor="support-order"
                                className="block text-xs font-semibold text-lp-text mb-1"
                              >
                                Order number (optional)
                              </label>
                              <input
                                id="support-order"
                                type="text"
                                disabled={!supportOpen}
                                maxLength={40}
                                value={supOrderNumber}
                                onChange={(e) => setSupOrderNumber(e.target.value)}
                                placeholder="e.g. CP-1042"
                                className="w-full min-h-[44px] px-3.5 rounded-xl border border-lp-line bg-lp-bg text-sm text-lp-text focus:outline-none focus:border-lp-delivery"
                              />
                            </div>
                          </div>

                          <div>
                            <label
                              htmlFor="support-message"
                              className="block text-xs font-semibold text-lp-text mb-1"
                            >
                              Message
                            </label>
                            <textarea
                              id="support-message"
                              required
                              disabled={!supportOpen}
                              rows={3}
                              maxLength={1000}
                              value={supMessage}
                              onChange={(e) => setSupMessage(e.target.value)}
                              placeholder="How can we help?"
                              className="w-full p-3.5 rounded-xl border border-lp-line bg-lp-bg text-sm text-lp-text focus:outline-none focus:border-lp-delivery"
                            />
                          </div>

                          {supError && (
                            <p role="alert" className="text-xs font-medium text-lp-offer">
                              {supError}
                            </p>
                          )}

                          <button
                            type="submit"
                            disabled={!supportOpen || supSubmitting}
                            className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl bg-lp-primary hover:bg-lp-primary-hover text-lp-on-primary text-sm font-semibold transition-colors duration-200 motion-reduce:transition-none disabled:opacity-60"
                          >
                            {supSubmitting ? 'Sending…' : 'Send message'}
                          </button>
                        </form>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* 6. MINIMAL, CLEAN FOOTER */}
      <footer className="border-t border-lp-line bg-lp-surface py-10">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-8">
            <div className="max-w-sm space-y-2.5">
              <div className="flex items-center gap-2.5 flex-wrap">
                <SmartCartLogo size="sm" />
                <span className="px-2 py-0.5 rounded-full bg-lp-bg border border-lp-line text-[11px] font-medium text-lp-muted">
                  AI Grocery Platform
                </span>
              </div>
              <p className="text-xs sm:text-sm text-lp-muted leading-relaxed">
                Intelligent AI-powered grocery shopping for Indian kitchens—turn any dish into a
                verified local cart with next-day delivery.
              </p>
            </div>

            <div className="flex flex-wrap gap-10 sm:gap-14 text-xs sm:text-sm">
              <div className="space-y-2.5">
                <p className="font-lp-heading font-semibold text-lp-text">Explore</p>
                <nav aria-label="Footer navigation" className="flex flex-col gap-1.5">
                  <a
                    href="#how-it-works"
                    onClick={(e) => scrollToSection(e, 'how-it-works')}
                    className="text-lp-muted hover:text-lp-text transition-colors py-0.5"
                  >
                    How AI works
                  </a>
                  <a
                    href="#delivery-and-fees"
                    onClick={(e) => scrollToSection(e, 'delivery-and-fees')}
                    className="text-lp-muted hover:text-lp-text transition-colors py-0.5"
                  >
                    Delivery &amp; offers
                  </a>
                  <a
                    href="#support"
                    onClick={(e) => scrollToSection(e, 'support')}
                    className="text-lp-muted hover:text-lp-text transition-colors py-0.5"
                  >
                    Contact &amp; Support
                  </a>
                  <Link
                    to={ctaTarget}
                    className="font-medium text-lp-text hover:text-lp-delivery transition-colors py-0.5"
                  >
                    {ctaLabel}
                  </Link>
                </nav>
              </div>

              <div className="space-y-2.5">
                <p className="font-lp-heading font-semibold text-lp-text">Legal</p>
                <nav aria-label="Legal policies" className="flex flex-col gap-1.5">
                  {LEGAL_POLICY_ORDER.map((doc) => (
                    <a
                      key={doc.slug}
                      href={doc.route}
                      onClick={(e) => openPolicyDialog(e, doc.slug)}
                      className="text-lp-muted hover:text-lp-text transition-colors py-0.5"
                    >
                      {doc.navLabel}
                    </a>
                  ))}
                </nav>
              </div>
            </div>
          </div>

          <div className="pt-6 border-t border-lp-line flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-lp-muted">
            <p>© 2026 SMARTCART · AI-Powered Grocery Shopping</p>
            <p>Serving Patna, Greater Noida &amp; Bengaluru</p>
          </div>
        </div>
      </footer>

      {/* Accessible in-page <dialog> with themed scrollbar, crisp Close button, and darkened backdrop */}
      <dialog
        ref={dialogRef}
        onCancel={(e) => {
          e.preventDefault();
          closePolicyDialog();
        }}
        onClick={(e) => {
          if (e.target === dialogRef.current) closePolicyDialog();
        }}
        aria-labelledby="legal-dialog-title"
        className="w-[calc(100%-1.5rem)] sm:w-[min(92vw,42rem)] max-h-[85dvh] rounded-2xl bg-lp-surface text-lp-text border border-lp-line shadow-2xl p-0 overflow-hidden m-auto backdrop:bg-black/75 backdrop:backdrop-blur-sm"
      >
        {activePolicy && (
          <div className="flex flex-col max-h-[85dvh]">
            <div className="shrink-0 flex items-start justify-between gap-4 px-5 py-4 sm:px-6 border-b border-lp-line bg-lp-surface">
              <div className="min-w-0">
                <h2
                  id="legal-dialog-title"
                  className="font-lp-heading font-bold text-lg sm:text-xl text-lp-text"
                >
                  {activePolicy.title}
                </h2>
                <p className="text-xs text-lp-muted mt-0.5">{activePolicy.effectiveNote}</p>
              </div>
              <button
                type="button"
                onClick={closePolicyDialog}
                aria-label="Close policy dialog"
                className="shrink-0 min-h-[40px] px-3.5 rounded-xl border border-lp-line bg-lp-bg hover:bg-lp-surface-alt text-xs font-semibold text-lp-text inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <svg viewBox="0 0 24 24" className="w-3.5 h-3.5" fill="none" aria-hidden="true">
                  <path
                    d="M6 6l12 12M18 6L6 18"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                  />
                </svg>
                <span>Close</span>
              </button>
            </div>

            <div className="lp-dialog-scroll flex-1 overflow-y-auto overscroll-contain px-5 py-4 sm:px-6 sm:py-5 space-y-4 text-sm text-lp-muted leading-relaxed">
              {activePolicy.sections.map((sec) => (
                <section key={sec.heading} className="space-y-1">
                  <h3 className="font-lp-heading font-semibold text-sm text-lp-text">
                    {sec.heading}
                  </h3>
                  <p>{sec.body}</p>
                </section>
              ))}
            </div>
          </div>
        )}
      </dialog>
    </div>
  );
};

export default LandingPage;
