import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  SmartCartAILoader,
  SmartCartButtonLoader,
  SmartCartCheckoutLoader,
  SmartCartCircularLoader,
  SmartCartPageTransition,
  SmartCartProductSkeleton,
  SmartCartSplash,
  SmartCartWordmarkAnimation,
} from './index';
import { Button, ProductGridSkeleton } from '../ui';

describe('SMARTCART loading UI system', () => {
  it('renders 9 SVG vector-traced letter paths and exact supplied wordmark asset', () => {
    const html = renderToStaticMarkup(<SmartCartWordmarkAnimation />);
    const pathMatches = html.match(/class="smartcart-glyph-path"/g) ?? [];
    expect(pathMatches).toHaveLength(9);
    expect(html).toContain('aria-label="SMARTCART"');
    expect(html).toContain('src="/assets/smartcart-wordmark.svg"');

    const stage1 = renderToStaticMarkup(<SmartCartWordmarkAnimation stage={1} />);
    const stage4 = renderToStaticMarkup(<SmartCartWordmarkAnimation stage={4} />);
    expect(stage1).toContain('fill="#FFFFFF"');
    expect(stage4).toContain('opacity-100');
  });

  it('renders SmartCartSplash with measured progress, #FFD500 brand surface, and 3 highlights', () => {
    const html = renderToStaticMarkup(
      <SmartCartSplash progress={58} statusText="Setting up your smart shopping experience..." />
    );
    expect(html).toContain('bg-[#FFD500]');
    expect(html).toContain('58%');
    expect(html).toContain('role="progressbar"');
    expect(html).toContain('aria-valuenow="58"');
    expect(html).toContain('Setting up your smart shopping experience...');
    expect(html).toContain('AI-Powered');
    expect(html).toContain('Fresh');
    expect(html).toContain('Quick');
  });

  it('renders honest indeterminate bar when SmartCartSplash progress is omitted (no fake %)', () => {
    const html = renderToStaticMarkup(
      <SmartCartSplash statusText="Preparing your experience..." />
    );
    expect(html).toContain('smartcart-indeterminate');
    expect(html).not.toContain('%');
    expect(html).not.toContain('aria-valuenow=');
  });

  it('clamps SmartCartSplash progress bounds cleanly', () => {
    const over = renderToStaticMarkup(<SmartCartSplash progress={140} />);
    const under = renderToStaticMarkup(<SmartCartSplash progress={-12} />);
    expect(over).toContain('100%');
    expect(under).toContain('0%');
  });

  it('renders SmartCartCircularLoader across sizes and optional label', () => {
    const sm = renderToStaticMarkup(<SmartCartCircularLoader size="sm" />);
    const lg = renderToStaticMarkup(<SmartCartCircularLoader size="lg" label="Loading..." />);
    expect(sm).toContain('width="18"');
    expect(sm).toContain('smartcart-spin');
    expect(lg).toContain('width="48"');
    expect(lg).toContain('Loading...');
    expect(lg).toContain('role="status"');
  });

  it('renders SmartCartAILoader with pale-yellow bubble and 3 staggered animated dots', () => {
    const html = renderToStaticMarkup(
      <SmartCartAILoader message="Finding fresh products for you..." />
    );
    const dotMatches = html.match(/smartcart-dot/g) ?? [];
    expect(dotMatches).toHaveLength(3);
    expect(html).toContain('Finding fresh products for you...');
    expect(html).toContain('animation-delay:0ms');
    expect(html).toContain('animation-delay:180ms');
    expect(html).toContain('animation-delay:360ms');
  });

  it('renders SmartCartButtonLoader and ui/Button loading state without breaking accessibility', () => {
    const inline = renderToStaticMarkup(
      <SmartCartButtonLoader label="Adding to Cart..." tone="onYellow" />
    );
    expect(inline).toContain('Adding to Cart...');
    expect(inline).toContain('smartcart-spin');

    const btn = renderToStaticMarkup(<Button loading>Saving...</Button>);
    expect(btn).toContain('disabled=""');
    expect(btn).toContain('aria-busy="true"');
    expect(btn).toContain('smartcart-spin');
    expect(btn).toContain('Saving...');
  });

  it('renders SmartCartCheckoutLoader with centered ring, status copy, and optional cancel action', () => {
    const html = renderToStaticMarkup(
      <SmartCartCheckoutLoader
        title="Processing your order..."
        subtitle="Confirming payment..."
        onCancel={() => undefined}
        cancelLabel="Cancel & unlock cart"
      />
    );
    expect(html).toContain('width="58"');
    expect(html).toContain('smartcart-spin');
    expect(html).toContain('Processing your order...');
    expect(html).toContain('Confirming payment...');
    expect(html).toContain('Cancel &amp; unlock cart');
  });

  it('renders exact SmartCartProductSkeleton count via direct import and ProductGridSkeleton', () => {
    const direct = renderToStaticMarkup(<SmartCartProductSkeleton count={4} />);
    const alias = renderToStaticMarkup(<ProductGridSkeleton count={6} />);
    expect(direct.match(/aspect-square smartcart-shimmer/g) ?? []).toHaveLength(4);
    expect(alias.match(/aspect-square smartcart-shimmer/g) ?? []).toHaveLength(6);
  });

  it('renders SmartCartPageTransition container cleanly', () => {
    const html = renderToStaticMarkup(
      <SmartCartPageTransition>
        <div>Content</div>
      </SmartCartPageTransition>
    );
    expect(html).toContain('smartcart-page-enter');
    expect(html).toContain('Content');
  });
});
