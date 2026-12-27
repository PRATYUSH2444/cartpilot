import React from 'react';
import { renderToString } from 'react-dom/server';
import { StaticRouter, Routes, Route } from 'react-router-dom';
import { LandingPage } from './pages/landing/LandingPage';
import { LegalPage } from './pages/legal/LegalPage';
import { LANDING_FAQ_ENTRIES } from './pages/landing/landingPresets';
import { LEGAL_POLICIES, LegalDocSlug } from './config/legalPolicies';

export function renderPublicRoute(url: string): string {
  return renderToString(
    <React.StrictMode>
      <StaticRouter location={url}>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/privacy" element={<LegalPage doc="privacy" />} />
          <Route path="/terms" element={<LegalPage doc="terms" />} />
          <Route path="/refunds" element={<LegalPage doc="refunds" />} />
          <Route path="/shipping" element={<LegalPage doc="shipping" />} />
        </Routes>
      </StaticRouter>
    </React.StrictMode>
  );
}

export function getPublicRouteHeadMeta(url: string): {
  title: string;
  description: string;
  canonical: string;
  jsonLdScripts: string;
} {
  if (url === '/') {
    const orgLd = {
      '@context': 'https://schema.org',
      '@type': 'Organization',
      name: 'SMARTCART',
      url: 'https://cartpilot-nine.vercel.app/',
      logo: 'https://cartpilot-nine.vercel.app/icon-512.png',
      areaServed: ['Patna', 'Greater Noida', 'Bengaluru'],
    };
    const websiteLd = {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: 'SMARTCART',
      url: 'https://cartpilot-nine.vercel.app/',
    };
    const faqLd = {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: LANDING_FAQ_ENTRIES.map((entry) => ({
        '@type': 'Question',
        name: entry.question,
        acceptedAnswer: {
          '@type': 'Answer',
          text: entry.answer,
        },
      })),
    };

    const jsonLdScripts = [orgLd, websiteLd, faqLd]
      .map((item) => `<script type="application/ld+json">${JSON.stringify(item)}</script>`)
      .join('\n    ');

    return {
      title: 'SMARTCART — AI-Powered Grocery Shopping & Meal Planning',
      description:
        'Shop groceries with SMARTCART AI. Describe any Indian meal or grocery list in English or Hinglish, match local hub stock automatically, and get next-day delivery.',
      canonical: 'https://cartpilot-nine.vercel.app/',
      jsonLdScripts,
    };
  }

  const slug = url.replace('/', '') as LegalDocSlug;
  const doc = LEGAL_POLICIES[slug];
  return {
    title: `${doc.title} — SMARTCART`,
    description: doc.summary,
    canonical: `https://cartpilot-nine.vercel.app/${slug}`,
    jsonLdScripts: '',
  };
}
