import { test, expect } from '@playwright/test';

const VIEWPORTS = [
  { name: 'mobile-360', width: 360, height: 640 },
  { name: 'tablet-768', width: 768, height: 1024 },
  { name: 'laptop-1024', width: 1024, height: 768 },
  { name: 'desktop-1440', width: 1440, height: 900 },
] as const;

test.describe('Phase 7 — Multilingual Rendering & Zero-Overflow Responsive Checks', () => {
  for (const vp of VIEWPORTS) {
    test(`Landing page switches across en, hi, and gu with fonts loaded and zero overflow at ${vp.name}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto('/');
      await expect(page).toHaveTitle(/SMARTCART/i);

      // Verify marketing landing page renders directly without any splash screen overlay
      await expect(
        page.getByRole('status', { name: /Loading (?:SMARTCART|CartPilot)/i })
      ).toHaveCount(0);
      await expect(page.locator('h1')).toBeVisible({ timeout: 5000 });

      for (const lang of ['en', 'hi', 'gu'] as const) {
        const trigger = page.getByTestId('language-switcher-trigger').first();
        await expect(trigger).toBeVisible({ timeout: 5000 });
        await trigger.click();
        const option = page.getByTestId(`language-option-${lang}`);
        await expect(option).toBeVisible({ timeout: 5000 });
        await option.click();

        const expectedHtmlLang = lang === 'en' ? 'en-IN' : `${lang}-IN`;
        await expect
          .poll(async () => page.evaluate(() => document.documentElement.lang), { timeout: 5000 })
          .toBe(expectedHtmlLang);

        const layoutStats = await page.evaluate(async () => {
          await document.fonts.ready;
          const loadedFamilies = Array.from(document.fonts)
            .filter((f) => f.status === 'loaded')
            .map((f) => f.family);
          const headerItems = Array.from(
            document.querySelectorAll('header a, header button')
          ).filter((el) => {
            const style = window.getComputedStyle(el);
            return (
              style.display !== 'none' &&
              style.visibility !== 'hidden' &&
              el.getClientRects().length > 0
            );
          });
          const clippedHeaderItem = headerItems.find((el) => {
            const r = el.getBoundingClientRect();
            return r.left < -1 || r.right > window.innerWidth + 1;
          });
          return {
            overflow: document.documentElement.scrollWidth > window.innerWidth,
            scrollWidth: document.documentElement.scrollWidth,
            innerWidth: window.innerWidth,
            loadedFamiliesCount: loadedFamilies.length,
            clippedHeaderTag: clippedHeaderItem
              ? clippedHeaderItem.getAttribute('aria-label') ||
                clippedHeaderItem.textContent?.trim() ||
                'item'
              : null,
          };
        });

        expect(
          layoutStats.clippedHeaderTag,
          `${lang} at ${vp.name}: header item clipped (${layoutStats.clippedHeaderTag})`
        ).toBeNull();
        expect(
          layoutStats.overflow,
          `${lang} at ${vp.name}: scrollWidth=${layoutStats.scrollWidth} > innerWidth=${layoutStats.innerWidth}`
        ).toBe(false);
        expect(layoutStats.loadedFamiliesCount).toBeGreaterThan(0);
      }
    });
  }
});
