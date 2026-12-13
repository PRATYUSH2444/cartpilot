import { test, expect, BrowserContext } from '@playwright/test';
import { loginAsShopper } from './helpers/auth';

const VIEWPORTS = [
  { name: 'Mobile Small (360x640)', width: 360, height: 640, type: 'mobile' },
  { name: 'Mobile Standard (390x844)', width: 390, height: 844, type: 'mobile' },
  { name: 'Tablet Portrait (768x1024)', width: 768, height: 1024, type: 'tablet' },
  { name: 'Tablet Landscape (1024x768)', width: 1024, height: 768, type: 'tablet-landscape' },
  { name: 'Laptop Standard (1280x800)', width: 1280, height: 800, type: 'laptop' },
  { name: 'Desktop Large (1920x1080)', width: 1920, height: 1080, type: 'desktop' },
];

test.describe.serial('Task S3: Responsive Shopper Shell & Quick-Commerce Core Matrix', () => {
  let context: BrowserContext;

  test.beforeAll(async ({ browser }) => {
    context = await browser.newContext();
    const page = await context.newPage();
    await loginAsShopper(page);
    await page.close();
  });

  test.afterAll(async () => {
    await context?.close();
  });

  for (const vp of VIEWPORTS) {
    test(`Viewport ${vp.name}: layout invariants, zero horizontal scroll, and responsive shell`, async () => {
      const page = await context.newPage();

      try {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await page.goto('/shopper');
        await expect(page).toHaveURL(/\/shopper/);
        await page.waitForTimeout(600);

        // Zero horizontal scroll invariant across all viewports
        const scrollCheck = await page.evaluate(() => ({
          scrollWidth: document.documentElement.scrollWidth,
          clientWidth: window.innerWidth,
          hasOverflow: document.documentElement.scrollWidth > window.innerWidth,
        }));
        expect(scrollCheck.hasOverflow).toBe(false);

        if (vp.type === 'mobile' || vp.type === 'tablet') {
          // Canonical 5-tab mobile/tablet bottom navigation bar (< 1024px)
          const bottomNav = page.locator('nav[aria-label="Bottom Navigation"]');
          await expect(bottomNav).toBeVisible();

          for (const tabId of ['tab-home', 'tab-browse', 'tab-chat', 'tab-cart', 'tab-account']) {
            await expect(page.locator(`[data-testid="${tabId}"]`)).toBeVisible();
          }

          const browseTabBox = await page.locator('[data-testid="tab-browse"]').boundingBox();
          expect(browseTabBox).not.toBeNull();
          if (browseTabBox) {
            expect(browseTabBox.height).toBeGreaterThanOrEqual(44);
          }

          // Navigate to Browse screen
          await page.locator('[data-testid="tab-browse"]').click();
          await expect(page.locator('[data-testid="browse-screen"]')).toBeVisible();

          // Navigate to Account screen and open Rules & Orders sheets
          await page.locator('[data-testid="tab-account"]').click();
          await page.locator('[data-testid="account-rules-card"]').click();
          const rulesSheet = page.locator('[data-testid="rules-sheet"]');
          await expect(rulesSheet).toBeVisible();
          await expect(rulesSheet.getByRole('heading', { name: /Spending Rules/i })).toBeVisible();
          await page.keyboard.press('Escape');
          await expect(rulesSheet).not.toBeVisible();

          await page.locator('[data-testid="account-orders-btn"]').click();
          const ordersSheet = page.locator('[data-testid="orders-sheet"]');
          await expect(ordersSheet).toBeVisible();
          await expect(
            ordersSheet.getByRole('heading', { name: /Your Orders & Delivery Tracking/i })
          ).toBeVisible();
          await page.keyboard.press('Escape');
          await expect(ordersSheet).not.toBeVisible();
        } else {
          // Desktop / Tablet Landscape (>= 1024px)
          await expect(page.locator('nav[aria-label="Bottom Navigation"]')).not.toBeVisible();

          // Navigate to Browse via desktop header
          const browseBtn = page.locator('[data-testid="header-browse-btn"]');
          await expect(browseBtn).toBeVisible();
          await browseBtn.click();
          await expect(page.locator('[data-testid="browse-screen"]')).toBeVisible();

          // Navigate to AI Chat and verify persistent Context Panel on >= 1100px
          await page.locator('[data-testid="header-chat-btn"]').click();
          if (vp.width >= 1100) {
            const contextPanel = page.locator('[data-testid="context-panel"]');
            await expect(contextPanel).toBeVisible();
          }
        }
      } finally {
        await page.close();
      }
    });
  }

  test('Quick-Commerce Catalog: vernacular alias search and product sheet', async () => {
    const page = await context.newPage();

    try {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto('/shopper');
      await expect(page).toHaveURL(/\/shopper/);

      await page.locator('[data-testid="header-browse-btn"]').click();
      const browseScreen = page.locator('[data-testid="browse-screen"]');
      await expect(browseScreen).toBeVisible();

      // Expand search input and verify vernacular alias queries
      await browseScreen.locator('[data-testid="browse-search-toggle"]').click();
      const searchInput = browseScreen.locator('[data-testid="browse-search-input"]');
      await expect(searchInput).toBeVisible();

      await searchInput.fill('tamatar');
      await page.waitForTimeout(400);
      await expect(browseScreen.getByText(/Tomato/i).first()).toBeVisible();

      await searchInput.fill('aloo');
      await page.waitForTimeout(400);
      await expect(browseScreen.getByText(/Potato/i).first()).toBeVisible();

      await searchInput.fill('');

      // Open Product Sheet from product tile
      const firstProductTile = browseScreen.locator('[data-testid="product-tile"]').first();
      await expect(firstProductTile).toBeVisible();
      await firstProductTile.click();

      const productSheet = page.locator('[data-testid="product-sheet"]');
      await expect(productSheet).toBeVisible();
      await expect(productSheet.getByText(/Vegetarian/i).first()).toBeVisible();

      await productSheet.getByRole('button', { name: 'Close' }).click();
      await expect(productSheet).not.toBeVisible();
    } finally {
      await page.close();
    }
  });
});
