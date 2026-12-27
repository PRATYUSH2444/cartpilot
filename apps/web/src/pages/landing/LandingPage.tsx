import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { LandingHeader } from '../../components/landing/LandingHeader';
import { LandingHero } from '../../components/landing/LandingHero';
import { LANDING_FAQ_ITEMS, type HeroDemoStatus } from '../../components/landing/landingPresets';
import { useLandingTheme } from '../../hooks/useLandingTheme';
import { useLocation } from '../../context/LocationContext';
import { buildShopHandoffUrl, savePendingShopHandoff } from '../../utils/shopHandoff';

const HowItWorksSection = lazy(() => import('../../components/landing/HowItWorksSection'));
const DeliverySceneSection = lazy(() => import('../../components/landing/DeliverySceneSection'));
const WhereWeDeliverSection = lazy(() =>
  import('../../components/landing/WhereWeDeliverSection').then((m) => ({
    default: m.WhereWeDeliverSection,
  }))
);
const PricingCalculatorSection = lazy(() =>
  import('../../components/landing/PricingCalculatorSection').then((m) => ({
    default: m.PricingCalculatorSection,
  }))
);
const PayAndControlSection = lazy(() => import('../../components/landing/PayAndControlSection'));
const LandingFaqSection = lazy(() => import('../../components/landing/LandingFaqSection'));
const LandingFooterSection = lazy(() => import('../../components/landing/LandingFooterSection'));

interface LandingPageProps {
  initialDemoState?: HeroDemoStatus;
}

export const LandingPage: React.FC<LandingPageProps> = ({ initialDemoState }) => {
  const { preference, resolvedTheme, setPreference } = useLandingTheme();
  const { currentLocation, serviceability } = useLocation();
  const mainRef = useRef<HTMLElement>(null);
  const [pincodeFocusTick, setPincodeFocusTick] = useState(0);
  const [confirmedHub, setConfirmedHub] = useState<{
    pincode: string;
    hubName: string | null;
  } | null>(null);
  const [demoStickySummary, setDemoStickySummary] = useState<{
    dish: string;
    servings: number;
    packCount: number;
    totalPaise: number;
  } | null>(null);
  const [isPastHeroReceipt, setIsPastHeroReceipt] = useState<boolean>(false);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof IntersectionObserver === 'undefined') return;
    const target = document.getElementById('hero-receipt-footer');
    if (!target) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) {
          setIsPastHeroReceipt(!entry.isIntersecting && entry.boundingClientRect.top < 0);
        }
      },
      { threshold: 0.1 }
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [demoStickySummary]);

  const activePincode = confirmedHub?.pincode ?? currentLocation?.pincode ?? null;
  const activeLocality = currentLocation?.label ?? null;
  const activeHubName =
    confirmedHub?.hubName ??
    serviceability?.storeName ??
    serviceability?.nearestStore?.name ??
    null;

  // Manage SEO title, canonical link, and FAQPage structured data strictly for the landing route
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const prevTitle = document.title;
    document.title = 'CartPilot — Say what’s cooking. We’ll fill the cart.';

    const canonicalHref = `${window.location.origin}/`;
    let canonicalEl = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    const createdCanonical = !canonicalEl;
    if (!canonicalEl) {
      canonicalEl = document.createElement('link');
      canonicalEl.setAttribute('rel', 'canonical');
      document.head.appendChild(canonicalEl);
    }
    const prevCanonical = canonicalEl.getAttribute('href');
    canonicalEl.setAttribute('href', canonicalHref);

    const faqSchema = {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: LANDING_FAQ_ITEMS.map((item) => ({
        '@type': 'Question',
        name: item.question,
        acceptedAnswer: {
          '@type': 'Answer',
          text: item.answer,
        },
      })),
    };

    const ldScript = document.createElement('script');
    ldScript.type = 'application/ld+json';
    ldScript.id = 'cartpilot-landing-faq-jsonld';
    ldScript.text = JSON.stringify(faqSchema);
    document.head.appendChild(ldScript);

    return () => {
      document.title = prevTitle;
      ldScript.remove();
      if (createdCanonical) {
        canonicalEl?.remove();
      } else if (canonicalEl && prevCanonical !== null) {
        canonicalEl.setAttribute('href', prevCanonical);
      }
    };
  }, []);

  const handlePincodeClick = () => {
    const el = document.getElementById('where-we-deliver');
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    setPincodeFocusTick((t) => t + 1);
  };

  const stickyAddHref = demoStickySummary
    ? buildShopHandoffUrl({
        tab: 'assistant',
        dish: demoStickySummary.dish,
        servings: demoStickySummary.servings,
        pincode: activePincode,
      })
    : '/shop?tab=assistant';

  return (
    <div
      data-landing-theme={resolvedTheme}
      className={`min-h-dvh bg-lp-bg text-lp-text font-lp-body antialiased overflow-x-hidden selection:bg-lp-primary selection:text-lp-on-primary ${
        demoStickySummary ? 'pb-20 md:pb-0' : ''
      }`}
    >
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2.5 focus:rounded-xl focus:bg-lp-primary focus:text-lp-on-primary focus:text-sm focus:font-semibold"
      >
        Skip to content
      </a>

      <LandingHeader
        themePreference={preference}
        resolvedTheme={resolvedTheme}
        onThemeChange={setPreference}
        pincode={activePincode}
        localityLabel={activeLocality}
        onPincodeClick={handlePincodeClick}
      />

      <main id="main-content" ref={mainRef}>
        <LandingHero
          pincode={activePincode}
          localityLabel={activeLocality}
          hubName={activeHubName}
          onPincodeClick={handlePincodeClick}
          onDemoInteraction={setDemoStickySummary}
          initialDemoState={initialDemoState}
        />

        <Suspense
          fallback={
            <div
              className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 xl:px-12 py-12"
              aria-hidden="true"
            >
              <div className="h-48 rounded-2xl bg-lp-surface-alt/50 animate-pulse" />
            </div>
          }
        >
          <HowItWorksSection />
          <DeliverySceneSection />
          <WhereWeDeliverSection
            activePincode={activePincode}
            onPincodeConfirmed={(pincode, hubName) => setConfirmedHub({ pincode, hubName })}
            focusTrigger={pincodeFocusTick}
          />
          <PricingCalculatorSection />
          <PayAndControlSection />
          <LandingFaqSection />
          <LandingFooterSection pincode={activePincode} />
        </Suspense>
      </main>

      {/* Mobile-only compact sticky bar shown after hero demo interaction once scrolled past hero */}
      {demoStickySummary && isPastHeroReceipt && (
        <div className="md:hidden fixed bottom-0 inset-x-0 z-30 border-t border-lp-line bg-lp-surface px-4 py-2.5 shadow-lp-card">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-lp-text truncate">
                {demoStickySummary.dish} · {demoStickySummary.servings}p
              </p>
              <p className="text-xs text-lp-muted tabular-nums">
                {demoStickySummary.totalPaise > 0
                  ? `₹${Math.round(demoStickySummary.totalPaise / 100)} · ${demoStickySummary.packCount} packs`
                  : `${demoStickySummary.packCount} packs matched`}
              </p>
            </div>
            <Link
              to={stickyAddHref}
              onClick={() =>
                savePendingShopHandoff({
                  tab: 'assistant',
                  dish: demoStickySummary.dish,
                  servings: demoStickySummary.servings,
                  pincode: activePincode ?? undefined,
                })
              }
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 rounded-xl bg-lp-primary hover:bg-lp-primary-hover text-lp-on-primary text-xs font-semibold shrink-0 transition-colors"
            >
              <span>Add in the app</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>
      )}
    </div>
  );
};

export default LandingPage;
