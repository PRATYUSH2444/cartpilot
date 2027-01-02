import { test, expect } from '@playwright/test';

const VIEWPORTS = [
  { name: 'mobile-360', width: 360, height: 640 },
  { name: 'tablet-768', width: 768, height: 1024 },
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
          return {
            overflow: document.documentElement.scrollWidth > window.innerWidth,
            scrollWidth: document.documentElement.scrollWidth,
            innerWidth: window.innerWidth,
            loadedFamiliesCount: loadedFamilies.length,
          };
        });

        expect(
          layoutStats.overflow,
          `${lang} at ${vp.name}: scrollWidth=${layoutStats.scrollWidth} > innerWidth=${layoutStats.innerWidth}`
        ).toBe(false);
        expect(layoutStats.loadedFamiliesCount).toBeGreaterThan(0);
      }
    });
  }
});
