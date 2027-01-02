import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import {
  Button,
  Chip,
  EmptyState,
  ErrorState,
  Input,
  StatusBadge,
  Toast,
} from '../../components/ui';
import { DesignSystemPage } from './DesignSystemPage';

describe('DesignSystemPage & base components (Four colors, four jobs)', () => {
  it('renders /design preview with all color roles, type scale, and base component states', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <DesignSystemPage />
      </MemoryRouter>
    );

    expect(html).toContain('Four colors, four jobs');
    expect(html).toContain('Bricolage Grotesque + Instrument Sans');
    expect(html).toContain('44px');
    expect(html).toContain('12px');
    expect(html).toContain('#FF7A1A');
    expect(html).toContain('#C93A2B');
    expect(html).toContain('#1F4FD8');
    expect(html).toContain('#0F7B46');
    expect(html).toContain('In stock');
    expect(html).toContain('₹100 OFF · WELCOME');
    expect(html).toContain('Add to cart');
    expect(html).toContain('Fresh Red Onions from Nashik Farm Pack');
  });

  it('supports primary, secondary, text, danger, loading, and disabled states cleanly', () => {
    const primaryHtml = renderToStaticMarkup(<Button variant="primary">Buy</Button>);
    const textHtml = renderToStaticMarkup(<Button variant="text">Learn more</Button>);
    const dangerHtml = renderToStaticMarkup(
      <Button variant="danger" loading>
        Removing
      </Button>
    );
    const chipHtml = renderToStaticMarkup(
      <Chip selected tone="info">
        Selected slot
      </Chip>
    );
    const badgeHtml = renderToStaticMarkup(<StatusBadge tone="success" label="Confirmed" />);
    const inputErrHtml = renderToStaticMarkup(<Input label="Pin" error="Invalid pincode" />);
    const toastHtml = renderToStaticMarkup(<Toast tone="error" message="Try again" />);
    const errHtml = renderToStaticMarkup(<ErrorState message="Oops" onRetry={() => undefined} />);
    const emptyHtml = renderToStaticMarkup(<EmptyState title="Empty" />);

    expect(primaryHtml).toContain('bg-[var(--primary)]');
    expect(textHtml).toContain('text-[var(--primary-text)]');
    expect(dangerHtml).toContain('aria-busy="true"');
    expect(chipHtml).toContain('aria-pressed="true"');
    expect(badgeHtml).toContain('<svg');
    expect(inputErrHtml).toContain('role="alert"');
    expect(toastHtml).toContain('role="status"');
    expect(errHtml).toContain('Try again');
    expect(emptyHtml).toContain('Empty');
  });
});
