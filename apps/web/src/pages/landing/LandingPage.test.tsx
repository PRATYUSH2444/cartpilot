import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { checkPincodeServiceability, DELIVERY_HUB_AREAS } from '../../config/deliveryAreasConfig';
import {
  BUSINESS_DISCLOSURE_FIELDS,
  LEGAL_POLICIES,
  LEGAL_POLICY_ORDER,
} from '../../config/legalPolicies';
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

describe('Final LandingPage specification compliance', () => {
  it('renders all 6 sections, 5 FAQ <details>, honest disclosures, and zero forbidden links', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>
    );

    // 1. Header & single off-page guest CTA
    expect(html).toContain('How it works');
    expect(html).toContain('Delivery and fees');
    expect(html).toContain('Support');
    expect(html).toContain('Start shopping');
    expect(html).toContain('href="/login"');

    // Restriction: no links to /shopper, /shop, merchant, admin, or account screens
    expect(html).not.toContain('href="/shopper');
    expect(html).not.toContain('href="/shop"');
    expect(html).not.toContain('href="/become-merchant');
    expect(html).not.toContain('href="/admin');
    expect(html).not.toContain('href="/oms');
    expect(html).not.toContain('href="/supplier');

    // 2. Hero
    expect(html).toContain('Online grocery delivery, planned around your dinner.');
    expect(html).toContain('Patna, Greater Noida and Bengaluru');
    expect(html).toContain('Check delivery to your pincode');

    // 3. How it works + 3 static dish chips
    for (const dish of STATIC_DISH_EXAMPLES) {
      expect(html).toContain(dish.label);
    }

    // 4. Delivery & fees from shared configs
    for (const hub of DELIVERY_HUB_AREAS) {
      expect(html).toContain(hub.pincodes.join(', '));
    }
    expect(html).toContain('6:00 AM – 10:00 AM');
    expect(html).toContain('5:00 PM – 9:00 PM');
    expect(html).toContain('Handling fee: ₹5');
    expect(html).toContain('Delivery fee: ₹40 under ₹500');
    expect(html).toContain('WELCOME');
    expect(html).toContain('FRESH50');
    expect(html).toContain('4-digit delivery OTP');

    // 5. Support: 5 FAQ in <details> + contact form with honeypot
    const detailsCount = (html.match(/<details/g) || []).length;
    expect(detailsCount).toBe(5);
    for (const faq of LANDING_FAQ_ENTRIES) {
      expect(html).toContain(faq.question);
    }
    expect(html).toContain('name="website"');
    expect(html).toContain('Order number (optional)');

    // 6. Footer & 4 Legal policy links + transparent missing disclosures
    for (const doc of LEGAL_POLICY_ORDER) {
      expect(html).toContain(`href="${doc.route}"`);
      expect(html).toContain(doc.navLabel);
    }
    for (const field of BUSINESS_DISCLOSURE_FIELDS) {
      expect(html).toContain(field.label);
    }

    // Honesty checks
    expect(html).not.toMatch(/guaranteed/i);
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
      expect(html).toContain('Back to CartPilot');
    }
  );
});
