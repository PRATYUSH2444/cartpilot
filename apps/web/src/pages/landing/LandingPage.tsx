import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { API_BASE, getRoleHomePath } from '../../config/api';
import { DELIVERY_SLOTS } from '../../config/deliverySlots';
import { PRICING_CONFIG } from '../../config/pricingConfig';
import { OFFICIAL_COUPONS } from '../../config/couponConfig';
import {
  checkPincodeServiceability,
  DELIVERY_HUB_AREAS,
  PincodeCheckResult,
} from '../../config/deliveryAreasConfig';
import {
  BUSINESS_DISCLOSURE_FIELDS,
  LEGAL_POLICIES,
  LEGAL_POLICY_ORDER,
  LegalDocSlug,
} from '../../config/legalPolicies';
import { LANDING_FAQ_ENTRIES, STATIC_DISH_EXAMPLES, StaticDishExample } from './landingPresets';

interface LandingNavItem {
  id: 'how-it-works' | 'delivery-and-fees' | 'support';
  label: string;
}

const NAV_ITEMS: LandingNavItem[] = [
  { id: 'how-it-works', label: 'How it works' },
  { id: 'delivery-and-fees', label: 'Delivery and fees' },
  { id: 'support', label: 'Support' },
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
  const [signedInHome, setSignedInHome] = useState<string | null>(null);
  const [activeNav, setActiveNav] = useState<LandingNavItem['id']>('how-it-works');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Hero instant pincode check (pure shared config, zero API calls)
  const [pincodeInput, setPincodeInput] = useState('');
  const [pincodeResult, setPincodeResult] = useState<PincodeCheckResult | null>(null);

  // Static dish switcher in How it works
  const [selectedDishId, setSelectedDishId] = useState<StaticDishExample['id']>('paneer-bhurji');

  // Public Support form state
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

  // Read auth presence client-side without touching initial SSR or issuing network calls
  useEffect(() => {
    document.documentElement.setAttribute('data-landing-final', 'true');
    setSignedInHome(detectSignedInDestination());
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

  // Sync accessible <dialog> element and URL popstate cleanly
  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (activePolicySlug) {
      if (typeof dlg.showModal === 'function' && !dlg.open) {
        dlg.showModal();
      }
    } else if (dlg.open) {
      dlg.close();
    }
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

  const ctaLabel = signedInHome ? 'Open app' : 'Start shopping';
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

  return (
    <div
      data-landing-final="true"
      className="min-h-dvh bg-lp-bg text-lp-text font-lp-body antialiased overflow-x-hidden"
    >
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2.5 focus:rounded-xl focus:bg-lp-primary focus:text-lp-on-primary focus:text-sm font-semibold"
      >
        Skip to content
      </a>

      {/* 1. HEADER */}
      <header className="sticky top-0 z-30 bg-lp-bg border-b border-lp-line">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-10 h-16 flex items-center justify-between gap-4">
          <a
            href="#top"
            className="inline-flex items-center gap-2.5 min-h-[44px] text-lp-text font-lp-heading font-bold text-lg tracking-tight shrink-0"
          >
            <span
              className="w-8 h-8 rounded-lg bg-lp-text text-lp-bg flex items-center justify-center shrink-0"
              aria-hidden="true"
            >
              <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none">
                <path
                  d="M4 6h2.2l2.1 9.2a1.5 1.5 0 0 0 1.46 1.18h7.56a1.5 1.5 0 0 0 1.45-1.12L20.5 8.5H7.2"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </span>
            <span>CartPilot</span>
          </a>

          <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-6">
            {NAV_ITEMS.map((item) => {
              const active = activeNav === item.id;
              return (
                <a
                  key={item.id}
                  href={`#${item.id}`}
                  aria-current={active ? 'true' : undefined}
                  className={`min-h-[44px] inline-flex items-center text-sm transition-colors duration-200 motion-reduce:transition-none whitespace-nowrap ${
                    active
                      ? 'font-semibold text-lp-text underline underline-offset-4'
                      : 'font-medium text-lp-muted hover:text-lp-text'
                  }`}
                >
                  {item.label}
                </a>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <Link
              to={ctaTarget}
              className="inline-flex items-center justify-center min-h-[44px] px-4 rounded-xl bg-lp-primary hover:bg-lp-primary-hover text-lp-on-primary text-sm font-semibold transition-colors duration-200 motion-reduce:transition-none whitespace-nowrap"
            >
              {ctaLabel}
            </Link>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-expanded={mobileMenuOpen}
              aria-controls="landing-mobile-menu"
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              className="md:hidden inline-flex items-center justify-center w-11 h-11 rounded-xl border border-lp-line bg-lp-surface text-lp-text"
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
            className="md:hidden border-t border-lp-line bg-lp-bg px-4 py-3 flex flex-col gap-1"
          >
            {NAV_ITEMS.map((item) => (
              <a
                key={item.id}
                href={`#${item.id}`}
                onClick={() => setMobileMenuOpen(false)}
                className="min-h-[44px] px-3 rounded-xl flex items-center text-sm font-medium text-lp-text hover:bg-lp-surface"
              >
                {item.label}
              </a>
            ))}
          </nav>
        )}
      </header>

      <main id="main-content">
        {/* 2. HERO: One-line promise, short subtext, Start shopping, Instant pincode check */}
        <section id="top" className="py-10 sm:py-14 lg:py-16">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-10 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
            <div className="lg:col-span-7 space-y-5">
              <h1 className="font-lp-heading font-bold tracking-[-0.03em] text-[2rem] sm:text-[2.75rem] lg:text-[3.125rem] leading-[1.08] text-lp-text">
                Online grocery delivery, planned around your dinner.
              </h1>

              <p className="text-base sm:text-lg text-lp-muted leading-relaxed max-w-xl">
                Type a dish in English or Hinglish. CartPilot builds your grocery list from local
                hubs for next-day delivery in Patna, Greater Noida and Bengaluru.
              </p>

              <div className="pt-1 flex flex-wrap items-center gap-3">
                <Link
                  to={ctaTarget}
                  className="inline-flex items-center justify-center min-h-[48px] px-6 rounded-xl bg-lp-primary hover:bg-lp-primary-hover text-lp-on-primary font-semibold text-base transition-colors duration-200 motion-reduce:transition-none"
                >
                  {ctaLabel}
                </Link>
                <a
                  href="#how-it-works"
                  className="inline-flex items-center justify-center min-h-[48px] px-4 rounded-xl border border-lp-line bg-lp-surface hover:bg-lp-surface-alt text-lp-text font-medium text-sm transition-colors duration-200 motion-reduce:transition-none"
                >
                  See how it works
                </a>
              </div>
            </div>

            {/* Instant Pincode Check (shared config, no API) */}
            <div className="lg:col-span-5">
              <div className="p-5 sm:p-6 rounded-2xl bg-lp-surface border border-lp-line space-y-4">
                <div className="space-y-1">
                  <p className="font-lp-heading font-semibold text-base text-lp-text">
                    Check delivery to your pincode
                  </p>
                  <p className="text-xs text-lp-muted">
                    Instant check for Patna, Greater Noida, and Bengaluru.
                  </p>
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
                    placeholder="e.g. 800001"
                    className="flex-1 min-w-0 min-h-[44px] px-3.5 rounded-xl border border-lp-line bg-lp-bg text-sm text-lp-text placeholder:text-lp-muted focus:outline-none focus:border-lp-delivery tabular-nums"
                  />
                  <button
                    type="submit"
                    className="min-h-[44px] px-4 rounded-xl bg-lp-text text-lp-bg text-sm font-semibold hover:opacity-90 transition-opacity shrink-0"
                  >
                    Check
                  </button>
                </form>

                <div className="flex flex-wrap gap-1.5 text-xs">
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
                        className="min-h-[32px] px-2.5 rounded-lg bg-lp-delivery-soft text-lp-delivery font-medium tabular-nums hover:opacity-85 transition-opacity"
                      >
                        {pin} ({hub.regionLabel})
                      </button>
                    );
                  })}
                </div>

                <div aria-live="polite">
                  {pincodeResult?.status === 'invalid' && (
                    <p className="text-xs font-medium text-lp-offer" role="alert">
                      {pincodeResult.message}
                    </p>
                  )}

                  {pincodeResult?.status === 'served' && (
                    <div className="p-3.5 rounded-xl bg-lp-delivery-soft border border-lp-delivery/25 space-y-1 text-xs">
                      <p className="font-semibold text-lp-delivery">
                        We deliver to {pincodeResult.pincode} · {pincodeResult.hub.hubName} (
                        {pincodeResult.hub.city})
                      </p>
                      <p className="text-lp-text tabular-nums">
                        Tomorrow: {pincodeResult.slots[0]?.timeRange} and{' '}
                        {pincodeResult.slots[1]?.timeRange}
                      </p>
                    </div>
                  )}

                  {pincodeResult?.status === 'not_served' && (
                    <div className="p-3.5 rounded-xl bg-lp-surface-alt border border-lp-line space-y-1 text-xs">
                      <p className="font-semibold text-lp-text">
                        We don’t deliver to {pincodeResult.pincode} yet.
                      </p>
                      <p className="text-lp-muted">
                        Currently serving selected pincodes in{' '}
                        {pincodeResult.servedCities.join(', ')}.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 3. HOW IT WORKS: Three steps + static 3-dish switcher (no prices, no API) */}
        <section id="how-it-works" className="py-12 border-t border-lp-line">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-10 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
            <div className="lg:col-span-5 space-y-5">
              <h2 className="font-lp-heading font-bold text-2xl sm:text-3xl text-lp-text">
                How it works
              </h2>

              <ol className="space-y-4 text-sm">
                <li className="flex gap-3">
                  <span className="w-7 h-7 rounded-lg bg-lp-primary text-lp-on-primary font-bold flex items-center justify-center shrink-0 tabular-nums">
                    1
                  </span>
                  <div>
                    <p className="font-semibold text-lp-text">Say the dish</p>
                    <p className="text-lp-muted">
                      Type a meal in English or Hinglish and choose how many people you’re cooking
                      for.
                    </p>
                  </div>
                </li>
                <li className="flex gap-3">
                  <span className="w-7 h-7 rounded-lg bg-lp-primary text-lp-on-primary font-bold flex items-center justify-center shrink-0 tabular-nums">
                    2
                  </span>
                  <div>
                    <p className="font-semibold text-lp-text">Review ingredients and packs</p>
                    <p className="text-lp-muted">
                      Untick staples you already have in your kitchen and see anything marked for a
                      local shop.
                    </p>
                  </div>
                </li>
                <li className="flex gap-3">
                  <span className="w-7 h-7 rounded-lg bg-lp-primary text-lp-on-primary font-bold flex items-center justify-center shrink-0 tabular-nums">
                    3
                  </span>
                  <div>
                    <p className="font-semibold text-lp-text">Pick a tomorrow slot and pay</p>
                    <p className="text-lp-muted">
                      Choose Morning or Evening delivery and confirm yourself. Nothing orders
                      automatically.
                    </p>
                  </div>
                </li>
              </ol>
            </div>

            {/* Static 3-dish example card */}
            <div className="lg:col-span-7">
              <div className="rounded-2xl bg-lp-surface border border-lp-line p-5 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-lp-line pb-3.5">
                  <div>
                    <p className="font-lp-heading font-semibold text-base text-lp-text">
                      {activeDish.label}
                    </p>
                    <p className="text-xs text-lp-muted">
                      Static ingredient list example · {activeDish.serves}
                    </p>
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
                          className={`min-h-[38px] px-3 rounded-full text-xs font-medium border transition-colors duration-150 motion-reduce:transition-none ${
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

                <ul className="divide-y divide-lp-line text-sm">
                  {activeDish.items.map((item) => (
                    <li key={item.name} className="py-2.5 flex items-center justify-between gap-3">
                      <span className="font-medium text-lp-text">{item.name}</span>
                      <span className="text-xs text-lp-muted tabular-nums shrink-0">
                        {item.quantity} · {item.note}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </section>

        {/* 4. DELIVERY AND FEES */}
        <section id="delivery-and-fees" className="py-12 border-t border-lp-line">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-10 space-y-8">
            <div className="max-w-2xl space-y-2">
              <h2 className="font-lp-heading font-bold text-2xl sm:text-3xl text-lp-text">
                Delivery and fees
              </h2>
              <p className="text-sm sm:text-base text-lp-muted">
                Every fee, slot, coupon, and served pincode below comes directly from CartPilot’s
                live checkout configuration.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Slots & Served Areas (Blue delivery accent) */}
              <div className="rounded-2xl bg-lp-surface border border-lp-line p-5 sm:p-6 space-y-4">
                <h3 className="font-lp-heading font-semibold text-base text-lp-delivery">
                  Next-day slots &amp; serviceable pincodes
                </h3>

                <p className="text-sm text-lp-text tabular-nums">
                  {DELIVERY_SLOTS.map((s) => `${s.label}: ${s.timeRange}`).join(' · ')}
                </p>

                <dl className="space-y-2.5 text-xs sm:text-sm border-t border-lp-line pt-3.5">
                  {DELIVERY_HUB_AREAS.map((hub) => (
                    <div key={hub.storeId}>
                      <dt className="font-semibold text-lp-text">
                        {hub.city} ({hub.hubName})
                      </dt>
                      <dd className="text-lp-muted tabular-nums">{hub.pincodes.join(', ')}</dd>
                    </div>
                  ))}
                </dl>
              </div>

              {/* Fees, Coupons & Payment Methods (Tomato offer accent) */}
              <div className="rounded-2xl bg-lp-surface border border-lp-line p-5 sm:p-6 space-y-4">
                <h3 className="font-lp-heading font-semibold text-base text-lp-text">
                  Fees, coupons &amp; payment
                </h3>

                <ul className="space-y-2 text-sm text-lp-text tabular-nums">
                  <li>Handling fee: ₹{PRICING_CONFIG.platformFee} per order</li>
                  <li>
                    Delivery fee: ₹{PRICING_CONFIG.deliveryFee} under ₹
                    {PRICING_CONFIG.freeDeliveryThreshold}; free from ₹
                    {PRICING_CONFIG.freeDeliveryThreshold}
                  </li>
                  <li>
                    Payment methods: Razorpay (UPI, cards, NetBanking), CartPilot Wallet, Cash on
                    Delivery
                  </li>
                  <li>Handover confirmation: 4-digit delivery OTP + GST invoice</li>
                </ul>

                <div className="pt-3 border-t border-lp-line space-y-2">
                  <p className="text-xs font-semibold text-lp-offer">Official single-use coupons</p>
                  <div className="flex flex-wrap gap-2 text-xs tabular-nums">
                    {welcomeCoupon && (
                      <span className="px-2.5 py-1 rounded-lg bg-lp-offer-soft text-lp-offer font-semibold">
                        {welcomeCoupon.code}: ₹{welcomeCoupon.discountAmount} off ₹
                        {welcomeCoupon.minCartValue}+ (first order)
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
              </div>
            </div>
          </div>
        </section>

        {/* 5. SUPPORT: 5 FAQ (<details>) + Public Contact Form */}
        <section id="support" className="py-12 border-t border-lp-line">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-10 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
            {/* FAQ Accordion (<details>) */}
            <div className="lg:col-span-6 space-y-4">
              <h2 className="font-lp-heading font-bold text-2xl sm:text-3xl text-lp-text">
                Support &amp; questions
              </h2>

              <div className="divide-y divide-lp-line rounded-2xl bg-lp-surface border border-lp-line">
                {LANDING_FAQ_ENTRIES.map((faq) => (
                  <details key={faq.id} className="group p-4 sm:p-5">
                    <summary className="cursor-pointer list-none font-lp-heading font-semibold text-sm sm:text-base text-lp-text flex items-center justify-between gap-3 min-h-[28px]">
                      <span>{faq.question}</span>
                      <span
                        aria-hidden="true"
                        className="text-lp-muted text-lg leading-none group-open:rotate-45 transition-transform duration-150 motion-reduce:transition-none"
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

            {/* Public Support Contact Form (Honeypot + rate-limited SupportTicket) */}
            <div className="lg:col-span-6">
              <div className="rounded-2xl bg-lp-surface border border-lp-line p-5 sm:p-6 space-y-4">
                <div>
                  <h3 className="font-lp-heading font-semibold text-lg text-lp-text">
                    Contact support
                  </h3>
                  <p className="text-xs text-lp-muted mt-0.5">
                    No login required. Never share your OTP, password, or card details here.
                  </p>
                </div>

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
                        <strong className="text-lp-text">Contact:</strong> {supReceipt.copy.contact}
                      </p>
                      {supReceipt.copy.orderNumber && (
                        <p>
                          <strong className="text-lp-text">Order number:</strong>{' '}
                          {supReceipt.copy.orderNumber}
                        </p>
                      )}
                      <p>
                        <strong className="text-lp-text">Message:</strong> {supReceipt.copy.message}
                      </p>
                    </div>
                    <button
                      type="button"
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
                      disabled={supSubmitting}
                      className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl bg-lp-primary hover:bg-lp-primary-hover text-lp-on-primary text-sm font-semibold transition-colors duration-200 motion-reduce:transition-none disabled:opacity-60"
                    >
                      {supSubmitting ? 'Sending…' : 'Send message'}
                    </button>
                  </form>
                )}
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* 6. FOOTER: About, Business & Compliance Disclosures, Legal Policy Links */}
      <footer className="border-t border-lp-line bg-lp-surface py-10">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-10 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
            <div className="md:col-span-5 space-y-1.5">
              <p className="font-lp-heading font-bold text-base text-lp-text">CartPilot</p>
              <p className="text-xs sm:text-sm text-lp-muted leading-relaxed">
                AI-assisted online grocery store delivering meal ingredients next day from regional
                dark-store hubs in Patna, Greater Noida, and Bengaluru.
              </p>
            </div>

            <div className="md:col-span-7 space-y-2">
              <p className="text-xs font-semibold text-lp-text">
                Operator &amp; regulatory disclosure (pending pre-launch verification)
              </p>
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5 text-xs text-lp-muted">
                {BUSINESS_DISCLOSURE_FIELDS.map((field) => (
                  <div key={field.label}>
                    <dt className="inline font-medium text-lp-text">{field.label}: </dt>
                    <dd className="inline">{field.value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>

          <div className="pt-5 border-t border-lp-line flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 text-xs">
            <p className="text-lp-muted">
              Policies read in-page here or directly at their static URLs.
            </p>
            <nav aria-label="Legal policies" className="flex flex-wrap gap-x-5 gap-y-2">
              {LEGAL_POLICY_ORDER.map((doc) => (
                <a
                  key={doc.slug}
                  href={doc.route}
                  onClick={(e) => openPolicyDialog(e, doc.slug)}
                  className="min-h-[36px] inline-flex items-center font-medium text-lp-text hover:text-lp-delivery underline underline-offset-4"
                >
                  {doc.navLabel}
                </a>
              ))}
            </nav>
          </div>
        </div>
      </footer>

      {/* Accessible in-page <dialog> for Privacy, Terms, Refunds & Cancellation, Shipping */}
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
        className="w-[min(92vw,42rem)] max-h-[85dvh] rounded-2xl bg-lp-surface text-lp-text border border-lp-line p-0 backdrop:bg-black/50"
      >
        {activePolicy && (
          <div className="p-6 space-y-5 overflow-y-auto max-h-[85dvh]">
            <div className="flex items-start justify-between gap-4 border-b border-lp-line pb-3.5">
              <div>
                <h2
                  id="legal-dialog-title"
                  className="font-lp-heading font-bold text-xl text-lp-text"
                >
                  {activePolicy.title}
                </h2>
                <p className="text-xs text-lp-muted mt-0.5">{activePolicy.effectiveNote}</p>
              </div>
              <button
                type="button"
                onClick={closePolicyDialog}
                aria-label="Close policy dialog"
                className="min-h-[40px] min-w-[40px] px-3 rounded-xl border border-lp-line bg-lp-bg text-xs font-semibold text-lp-text"
              >
                Close
              </button>
            </div>

            <div className="space-y-4 text-sm text-lp-muted leading-relaxed">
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
