import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import {
  LANDING_THEME_COLORS,
  normalizeLandingThemePreference,
  resolveLandingTheme,
} from '../../hooks/useLandingTheme';
import { LandingHeader } from '../../components/landing/LandingHeader';
import { LandingHero } from '../../components/landing/LandingHero';
import { HowItWorksSection } from '../../components/landing/HowItWorksSection';
import { DeliverySceneSection } from '../../components/landing/DeliverySceneSection';
import { PayAndControlSection } from '../../components/landing/PayAndControlSection';
import { LandingFaqSection } from '../../components/landing/LandingFaqSection';
import { LandingFooterSection } from '../../components/landing/LandingFooterSection';
import { PricingCalculatorSection } from '../../components/landing/PricingCalculatorSection';
import { WhereWeDeliverSection } from '../../components/landing/WhereWeDeliverSection';
import {
  HERO_DISH_PRESETS,
  LANDING_FAQ_ITEMS,
  type HeroDemoStatus,
} from '../../components/landing/landingPresets';
import {
  buildShopHandoffUrl,
  normalizeHandoffPincode,
  normalizeHandoffServings,
  parseShopHandoffSearch,
} from '../../utils/shopHandoff';
import { AuthProvider } from '../../context/AuthContext';
import { LocationProvider } from '../../context/LocationContext';
import { computePricing, PRICING_CONFIG } from '../../config/pricingConfig';
import { validateAndComputeCoupon } from '../../config/couponConfig';

function makeTestQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });
}

describe('useLandingTheme helpers', () => {
  it('defaults unknown values to system', () => {
    expect(normalizeLandingThemePreference(null)).toBe('system');
    expect(normalizeLandingThemePreference('sepia')).toBe('system');
    expect(normalizeLandingThemePreference('light')).toBe('light');
    expect(normalizeLandingThemePreference('dark')).toBe('dark');
  });

  it('resolves explicit and system themes deterministically with cobalt colors', () => {
    expect(resolveLandingTheme('light', 'dark')).toBe('light');
    expect(resolveLandingTheme('dark', 'light')).toBe('dark');
    expect(resolveLandingTheme('system', 'dark')).toBe('dark');
    expect(resolveLandingTheme('system', 'light')).toBe('light');
    expect(LANDING_THEME_COLORS.light).toBe('#F7F9FC');
    expect(LANDING_THEME_COLORS.dark).toBe('#0C111D');
  });
});

describe('shopHandoff utilities', () => {
  it('builds and parses /shop URLs with dish, servings, and pincode', () => {
    const url = buildShopHandoffUrl({
      tab: 'assistant',
      dish: 'Dal makhani',
      servings: 4,
      pincode: '560038',
    });
    expect(url).toBe('/shop?tab=assistant&dish=Dal+makhani&servings=4&pincode=560038');

    const parsed = parseShopHandoffSearch(url.split('?')[1]!);
    expect(parsed).toEqual({
      tab: 'assistant',
      dish: 'Dal makhani',
      servings: 4,
      pincode: '560038',
    });
  });

  it('clamps servings and rejects invalid pincodes cleanly', () => {
    expect(normalizeHandoffServings('25')).toBe(8);
    expect(normalizeHandoffServings('0')).toBe(1);
    expect(normalizeHandoffServings('abc')).toBe(2);
    expect(normalizeHandoffPincode('000000')).toBeUndefined();
    expect(normalizeHandoffPincode('56003')).toBeUndefined();
    expect(normalizeHandoffPincode(' 201308 ')).toBe('201308');
  });
});

describe('Pricing calculator parity with checkout pricing & coupons', () => {
  it('computes handling, delivery fee threshold, and WELCOME/FRESH50 accurately', () => {
    const welcome = validateAndComputeCoupon('WELCOME', 360, true);
    expect(welcome.isValid).toBe(true);
    expect(welcome.discountAmount).toBe(100);

    const billWithWelcome = computePricing({
      items: [
        {
          productId: 'p1',
          name: 'Basket',
          unitLabel: '1',
          price: 360,
          qty: 1,
          image: '',
        },
      ],
      couponDiscount: welcome.discountAmount,
      config: PRICING_CONFIG,
    });
    // 360 - 100 = 260 (< 500 threshold => ₹40 delivery) + ₹5 handling = ₹305
    expect(billWithWelcome.subtotal).toBe(260);
    expect(billWithWelcome.deliveryFee).toBe(40);
    expect(billWithWelcome.platformFee).toBe(5);
    expect(billWithWelcome.total).toBe(305);

    const fresh50 = validateAndComputeCoupon('FRESH50', 600, false);
    expect(fresh50.isValid).toBe(true);
    expect(fresh50.discountAmount).toBe(50);

    const billFreeDelivery = computePricing({
      items: [
        {
          productId: 'p1',
          name: 'Basket',
          unitLabel: '1',
          price: 600,
          qty: 1,
          image: '',
        },
      ],
      couponDiscount: fresh50.discountAmount,
      config: PRICING_CONFIG,
    });
    // 600 - 50 = 550 (>= 500 threshold => Free delivery) + ₹5 handling = ₹555
    expect(billFreeDelivery.deliveryFee).toBe(0);
    expect(billFreeDelivery.total).toBe(555);
  });
});

describe('LandingHeader, LandingHero, WhereWeDeliver & PricingCalculator SSR', () => {
  it('renders header navigation, theme switcher, pincode trigger, and /shop CTAs', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <div data-landing-theme="light">
          <LandingHeader
            themePreference="system"
            resolvedTheme="light"
            onThemeChange={() => {}}
            pincode="560038"
            localityLabel="Indiranagar"
            onPincodeClick={() => {}}
          />
        </div>
      </MemoryRouter>
    );

    expect(html).toContain('CartPilot');
    expect(html).toContain('How it works');
    expect(html).toContain('Delivery');
    expect(html).toContain('Pricing');
    expect(html).toContain('560038');
    expect(html).toContain('Indiranagar');
    expect(html).toContain('Log in');
    expect(html).toContain('/shop?tab=assistant&amp;pincode=560038');
    expect(html).toContain('aria-pressed="true"');
  });

  it.each<HeroDemoStatus>(['ready', 'loading', 'error', 'empty'])(
    'renders hero cleanly in %s demo state with /shop dish handoff links',
    (state) => {
      const qc = makeTestQueryClient();
      const html = renderToStaticMarkup(
        <QueryClientProvider client={qc}>
          <MemoryRouter>
            <div data-landing-theme={state === 'error' ? 'dark' : 'light'}>
              <LandingHero
                pincode="560038"
                localityLabel="Indiranagar"
                hubName="CartPilot Bengaluru Hub"
                onPincodeClick={() => {}}
                initialDemoState={state}
              />
            </div>
          </MemoryRouter>
        </QueryClientProvider>
      );

      expect(html).toContain('Say what’s cooking. We’ll fill the cart.');
      expect(html).toContain('Plan a meal');
      expect(html).toContain('Browse the store');
      expect(html).toContain('aria-live="polite"');
      expect(html).toContain('dish=Paneer+bhurji');
      expect(html).toContain('servings=2');
      expect(html).toContain('pincode=560038');

      if (state === 'ready') {
        expect(html).toContain(HERO_DISH_PRESETS[0].label);
        expect(html).toContain('Check your kitchen');
        expect(html).toContain('Out at hub, buy locally');
        expect(html).toContain('Add in the app');
      }
      if (state === 'loading') {
        expect(html).toContain('aria-busy="true"');
      }
      if (state === 'error') {
        expect(html).toContain('Could not load store preview');
        expect(html).toContain('Try again');
      }
      if (state === 'empty') {
        expect(html).toContain('No preset match');
        expect(html).toContain('Load Paneer bhurji');
      }
    }
  );

  it('renders WhereWeDeliverSection & PricingCalculatorSection cleanly', () => {
    const qc = makeTestQueryClient();
    const html = renderToStaticMarkup(
      <QueryClientProvider client={qc}>
        <AuthProvider>
          <LocationProvider>
            <MemoryRouter>
              <WhereWeDeliverSection activePincode="560038" />
              <PricingCalculatorSection />
            </MemoryRouter>
          </LocationProvider>
        </AuthProvider>
      </QueryClientProvider>
    );

    expect(html).toContain('Where we deliver');
    expect(html).toContain('Check pincode');
    expect(html).toContain('Clear pricing, before checkout');
    expect(html).toContain('WELCOME');
    expect(html).toContain('FRESH50');
    expect(html).toContain('₹305');
  });

  it('renders Step 3 sections (How it works, Delivery, Payment, FAQ, Footer) with honest claims', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <div data-landing-theme="light">
          <HowItWorksSection />
          <DeliverySceneSection />
          <PayAndControlSection />
          <LandingFaqSection />
          <LandingFooterSection pincode="560038" />
        </div>
      </MemoryRouter>
    );

    expect(html).toContain('From dish to doorstep in three steps');
    expect(html).toContain('Tomorrow morning or tomorrow evening.');
    expect(html).toContain('6:00 AM – 10:00 AM');
    expect(html).toContain('5:00 PM – 9:00 PM');
    expect(html).toContain('Pay your way, stay in control.');
    expect(html).toContain('Nothing is ordered until you say so.');
    expect(html).toContain('4-digit delivery OTP');
    expect(html).toContain('GST invoice');
    expect(html).toContain('Common questions');
    for (const faq of LANDING_FAQ_ITEMS) {
      expect(html).toContain(faq.question);
    }
    expect(html).toContain('What’s for dinner tomorrow?');
    expect(html).toContain('/become-merchant');
    expect(html).toContain('/privacy');
    expect(html).toContain('/terms');
    expect(html).not.toMatch(/10-minute delivery|guaranteed/i);
  });
});
