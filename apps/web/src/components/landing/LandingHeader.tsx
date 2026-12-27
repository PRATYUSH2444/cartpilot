import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { MapPin, Menu, Monitor, Moon, Sun, X } from 'lucide-react';
import { LandingThemePreference, ResolvedLandingTheme } from '../../hooks/useLandingTheme';
import { buildShopHandoffUrl, savePendingShopHandoff } from '../../utils/shopHandoff';

interface LandingHeaderProps {
  themePreference: LandingThemePreference;
  resolvedTheme: ResolvedLandingTheme;
  onThemeChange: (next: LandingThemePreference) => void;
  pincode: string | null;
  localityLabel: string | null;
  onPincodeClick: () => void;
}

const THEME_OPTIONS: {
  id: LandingThemePreference;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'light', label: 'Light', Icon: Sun },
  { id: 'dark', label: 'Dark', Icon: Moon },
  { id: 'system', label: 'System', Icon: Monitor },
];

const NAV_LINKS = [
  { href: '#how-it-works', label: 'How it works' },
  { href: '#delivery', label: 'Delivery' },
  { href: '#pricing', label: 'Pricing' },
];

export const LandingHeader: React.FC<LandingHeaderProps> = ({
  themePreference,
  onThemeChange,
  pincode,
  localityLabel,
  onPincodeClick,
}) => {
  const [isScrolled, setIsScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onScroll = () => {
      setIsScrolled(window.scrollY > 12);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const pincodeText = pincode
    ? localityLabel
      ? `${pincode} · ${localityLabel}`
      : `Pincode ${pincode}`
    : 'Set pincode';

  const planMealHref = buildShopHandoffUrl({ tab: 'assistant', pincode });
  const handlePlanMealClick = () => {
    if (pincode) {
      savePendingShopHandoff({ tab: 'assistant', pincode });
    }
  };

  return (
    <header
      className={`sticky top-0 z-30 bg-lp-bg transition-[border-color,padding] duration-150 border-b ${
        isScrolled ? 'border-lp-line py-2.5' : 'border-transparent py-3.5'
      }`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 xl:px-12 flex items-center justify-between gap-3 xl:gap-5">
        {/* Brand mark & wordmark */}
        <a
          href="#top"
          className="inline-flex items-center gap-2.5 min-h-[44px] rounded-lg focus-visible:outline-2 focus-visible:outline-lp-primary shrink-0"
          aria-label="CartPilot home"
        >
          <span
            className="w-9 h-9 rounded-xl bg-lp-primary text-lp-on-primary flex items-center justify-center shrink-0"
            aria-hidden="true"
          >
            <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none">
              <path
                d="M4 6h2.2l2.1 9.2a1.5 1.5 0 0 0 1.46 1.18h7.56a1.5 1.5 0 0 0 1.45-1.12L20.5 8.5H7.2"
                stroke="currentColor"
                strokeWidth="2.1"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="10.2" cy="19.5" r="1.4" fill="currentColor" />
              <circle cx="17.2" cy="19.5" r="1.4" fill="currentColor" />
            </svg>
          </span>
          <span className="font-lp-heading font-bold text-lg tracking-tight text-lp-text">
            CartPilot
          </span>
        </a>

        {/* Primary desktop navigation */}
        <nav
          aria-label="Primary navigation"
          className="hidden lg:flex items-center gap-5 xl:gap-7 whitespace-nowrap"
        >
          {NAV_LINKS.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="text-sm font-medium text-lp-muted hover:text-lp-primary transition-colors min-h-[44px] inline-flex items-center whitespace-nowrap"
            >
              {item.label}
            </a>
          ))}
        </nav>

        {/* Right controls */}
        <div className="hidden md:flex items-center gap-2 xl:gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onPincodeClick}
            className="inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-xl border border-lp-line bg-lp-surface hover:bg-lp-surface-alt text-xs font-medium text-lp-text transition-colors max-w-[165px] xl:max-w-[205px]"
            aria-label={`Delivery pincode: ${pincodeText}`}
          >
            <MapPin className="w-3.5 h-3.5 text-lp-primary shrink-0" aria-hidden="true" />
            <span className="truncate">{pincodeText}</span>
          </button>

          {/* 3-option Theme Switch */}
          <div
            role="group"
            aria-label="Color theme"
            className="inline-flex items-center p-1 rounded-xl border border-lp-line bg-lp-surface shrink-0"
          >
            {THEME_OPTIONS.map(({ id, label, Icon }) => {
              const active = themePreference === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onThemeChange(id)}
                  aria-pressed={active}
                  aria-label={`${label} theme`}
                  title={`${label} theme`}
                  className={`inline-flex items-center justify-center gap-1.5 min-h-[36px] min-w-[36px] px-2.5 2xl:px-3 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-lp-surface-alt text-lp-text font-semibold'
                      : 'text-lp-muted hover:text-lp-text'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span className="hidden 2xl:inline">{label}</span>
                </button>
              );
            })}
          </div>

          <Link
            to="/login"
            className="inline-flex items-center justify-center min-h-[44px] px-3 rounded-xl text-sm font-medium text-lp-primary hover:bg-lp-surface-alt transition-colors whitespace-nowrap shrink-0"
          >
            Log in
          </Link>

          <Link
            to={planMealHref}
            onClick={handlePlanMealClick}
            className="inline-flex items-center justify-center min-h-[44px] px-4 rounded-xl bg-lp-primary hover:bg-lp-primary-hover text-lp-on-primary text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            Plan a meal
          </Link>
        </div>

        {/* Mobile actions */}
        <div className="flex md:hidden items-center gap-2">
          <Link
            to={planMealHref}
            onClick={handlePlanMealClick}
            className="inline-flex items-center justify-center min-h-[44px] px-3.5 rounded-xl bg-lp-primary hover:bg-lp-primary-hover text-lp-on-primary text-sm font-semibold transition-colors"
          >
            Plan a meal
          </Link>
          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-expanded={mobileOpen}
            aria-controls="landing-mobile-nav"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="inline-flex items-center justify-center w-11 h-11 rounded-xl border border-lp-line bg-lp-surface text-lp-text hover:bg-lp-surface-alt transition-colors"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Accessible mobile menu */}
      {mobileOpen && (
        <div
          id="landing-mobile-nav"
          className="md:hidden border-t border-lp-line bg-lp-bg px-4 py-4 space-y-3"
        >
          <nav aria-label="Mobile navigation" className="flex flex-col gap-1">
            {NAV_LINKS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className="min-h-[44px] px-3 rounded-xl flex items-center text-sm font-medium text-lp-text hover:bg-lp-surface transition-colors"
              >
                {item.label}
              </a>
            ))}
          </nav>

          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              onPincodeClick();
            }}
            className="w-full min-h-[44px] px-3 rounded-xl border border-lp-line bg-lp-surface flex items-center justify-between text-sm font-medium text-lp-text"
          >
            <span className="inline-flex items-center gap-2 truncate">
              <MapPin className="w-4 h-4 text-lp-primary shrink-0" aria-hidden="true" />
              <span className="truncate">{pincodeText}</span>
            </span>
            <span className="text-xs text-lp-muted shrink-0">Change</span>
          </button>

          <div
            role="group"
            aria-label="Color theme"
            className="grid grid-cols-3 gap-1 p-1 rounded-xl border border-lp-line bg-lp-surface"
          >
            {THEME_OPTIONS.map(({ id, label, Icon }) => {
              const active = themePreference === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onThemeChange(id)}
                  aria-pressed={active}
                  className={`min-h-[44px] rounded-lg inline-flex items-center justify-center gap-1.5 text-xs font-medium transition-colors ${
                    active
                      ? 'bg-lp-surface-alt text-lp-text font-semibold'
                      : 'text-lp-muted hover:text-lp-text'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>

          <Link
            to="/login"
            onClick={() => setMobileOpen(false)}
            className="w-full min-h-[44px] px-4 rounded-xl border border-lp-line-strong bg-lp-surface flex items-center justify-center text-sm font-medium text-lp-primary hover:bg-lp-surface-alt transition-colors"
          >
            Log in with phone
          </Link>
        </div>
      )}
    </header>
  );
};
