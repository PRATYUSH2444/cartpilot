import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { checkPincodeServiceability } from '../../config/deliveryAreasConfig';
import { LEGAL_POLICIES, LEGAL_POLICY_ORDER } from '../../config/legalPolicies';
import { LandingPage } from './LandingPage';
import { LANDING_FAQ_ENTRIES, STATIC_DISH_EXAMPLES } from './landingPresets';
import { LegalPage } from '../legal/LegalPage';

describe('deliveryAreasConfig (pure shared pincode check)', () => {
  it('identifies served pincodes across Patna, Greater Noida, and Bengaluru', () => {
    const patna = checkPincodeServiceability('800001');
    expect(patna.status).toBe('served');
    if (patna.status === 'served') {
      expect(patna.hub.city).toBe('Patna');
      expect(patna.slots).toHaveLength(2);
    }

    const noida = checkPincodeServiceability('201308');
    expect(noida.status).toBe('served');
    if (noida.status === 'served') {
      expect(noida.hub.city).toBe('Greater Noida');
    }

    const blr = checkPincodeServiceability('560038');
    expect(blr.status).toBe('served');
    if (blr.status === 'served') {
      expect(blr.hub.city).toBe('Bengaluru');
    }
  });

  it('distinguishes invalid vs not-served pincodes without guessing', () => {
    expect(checkPincodeServiceability('123').status).toBe('invalid');
    expect(checkPincodeServiceability('000000').status).toBe('invalid');

    const mumbai = checkPincodeServiceability('400001');
    expect(mumbai.status).toBe('not_served');
    if (mumbai.status === 'not_served') {
      expect(mumbai.servedCities).toEqual(['Patna', 'Greater Noida', 'Bengaluru']);
    }
  });
});

describe('LandingPage AI-first experience & clean layout compliance', () => {
  it('highlights AI positioning, collapsible Contact & Support, minimal footer, and zero forbidden links', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>
    );

    // 1. Header & primary guest CTA
    expect(html).toContain('How it works');
    expect(html).toContain('Delivery &amp; offers');
    expect(html).toContain('Contact &amp; Support');
    expect(html).toContain('Start shopping');
    expect(html).toContain('href="/login"');

    // Restriction: no internal workspace / account links
    expect(html).not.toContain('href="/shopper');
    expect(html).not.toContain('href="/shop"');
    expect(html).not.toContain('href="/become-merchant');
    expect(html).not.toContain('href="/admin');
    expect(html).not.toContain('href="/oms');
    expect(html).not.toContain('href="/supplier');

    // 2. Hero AI positioning + compact pincode availability + 3 AI dish chips
    expect(html).toContain('AI-Powered Grocery Assistant');
    expect(html).toContain('Shop by dish, powered by AI. Delivered tomorrow.');
    expect(html).toContain('Check availability in your pincode');
    for (const dish of STATIC_DISH_EXAMPLES) {
      expect(html).toContain(dish.label);
    }

    // 3. Clean delivery & pricing essentials without sprawling operational pincode dumps
    expect(html).toContain('6:00 AM – 10:00 AM');
    expect(html).toContain('5:00 PM – 9:00 PM');
    expect(html).toContain('WELCOME');
    expect(html).toContain('FRESH50');
    expect(html).not.toContain('801503');
    expect(html).toContain('/assets/smartcart-wordmark.svg');
    expect(html).toContain('bg-[#FFD500]');
    expect(html).not.toContain('SMARTCART Central Facility Hub');

    // 4. Support: 5 FAQ in <details> + collapsible Contact & Support toggle & honeypot form
    const detailsCount = (html.match(/<details/g) || []).length;
    expect(detailsCount).toBe(5);
    for (const faq of LANDING_FAQ_ENTRIES) {
      expect(html).toContain(faq.question);
    }
    expect(html).toContain('id="contact-support-toggle"');
    expect(html).toContain('id="contact-support-panel"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('name="website"');

    // 5. Light/Dark theme toggle + Minimal clean footer without TODO boilerplate
    expect(html).toContain('id="landing-theme-toggle"');
    expect(html).toContain('overflow-x-clip');
    expect(html).toContain('scroll-mt-20');
    expect(html).toContain('AI Grocery Platform');
    expect(html).not.toContain('TODO:');
    for (const doc of LEGAL_POLICY_ORDER) {
      expect(html).toContain(`href="${doc.route}"`);
      expect(html).toContain(doc.navLabel);
      expect(LEGAL_POLICIES[doc.slug].effectiveNote).not.toMatch(/TODO|Draft/i);
      for (const sec of LEGAL_POLICIES[doc.slug].sections) {
        expect(sec.body).not.toContain('TODO:');
      }
    }

    // Honesty & clean UX checks (no splash boilerplate on public marketing page)
    expect(html).not.toMatch(/guaranteed/i);
    expect(html).not.toContain('Setting up your smart shopping experience');
  });

  it.each(['privacy', 'terms', 'refunds', 'shipping'] as const)(
    'renders standalone LegalPage for %s from single shared policy source',
    (slug) => {
      const html = renderToStaticMarkup(
        <MemoryRouter>
          <LegalPage doc={slug} />
        </MemoryRouter>
      );
      expect(html).toContain(LEGAL_POLICIES[slug].title);
      expect(html).toContain('1.');
      expect(html).toContain('Back to home');
      expect(html).toContain('/assets/smartcart-wordmark.svg');
    }
  );
});
