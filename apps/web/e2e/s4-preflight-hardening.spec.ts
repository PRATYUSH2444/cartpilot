import { test, expect, BrowserContext } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import * as path from 'path';
import * as fs from 'fs';
import { loginAsShopper } from './helpers/auth';

const VIEWPORTS = [
  { slug: '360x640', name: 'Mobile Small (360x640)', width: 360, height: 640, type: 'mobile' },
  { slug: '390x844', name: 'Mobile Standard (390x844)', width: 390, height: 844, type: 'mobile' },
  {
    slug: '768x1024',
    name: 'Tablet Portrait (768x1024)',
    width: 768,
    height: 1024,
    type: 'tablet',
  },
  {
    slug: '1024x768',
    name: 'Tablet Landscape (1024x768)',
    width: 1024,
    height: 768,
    type: 'tablet-landscape',
  },
  {
    slug: '1280x800',
    name: 'Laptop Standard (1280x800)',
    width: 1280,
    height: 800,
    type: 'laptop',
  },
  {
    slug: '1920x1080',
    name: 'Desktop Large (1920x1080)',
    width: 1920,
    height: 1080,
    type: 'desktop',
  },
];

test.describe.serial('Task S4 Preflight Hardening Suite (S3.1)', () => {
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

  // Preflight 1a: Touch Targets (>= 44x44 px) on Mobile Viewports
  for (const mobileVp of VIEWPORTS.filter((v) => v.type === 'mobile')) {
    test(`Preflight 1a [Touch Targets]: Viewport ${mobileVp.name} interactive controls measure >= 44x44px`, async () => {
      const page = await context.newPage();
      try {
        await page.setViewportSize({ width: mobileVp.width, height: mobileVp.height });
        await page.goto('/shopper');
        await expect(page).toHaveURL(/\/shopper/);
        await page.waitForTimeout(500);

        for (const tabKey of ['tab-home', 'tab-browse', 'tab-chat', 'tab-cart', 'tab-account']) {
          const tabBtn = page.locator(`[data-testid="${tabKey}"]`);
          await expect(tabBtn).toBeVisible();
          const box = await tabBtn.boundingBox();
          expect(box, `Tab button ${tabKey} bounding box must exist`).not.toBeNull();
          if (box) {
            expect(box.width, `Tab ${tabKey} width`).toBeGreaterThanOrEqual(44);
            expect(box.height, `Tab ${tabKey} height`).toBeGreaterThanOrEqual(44);
          }
        }

        await page.locator('[data-testid="tab-chat"]').click();
        await page.locator('textarea[placeholder*="Ask for"]').fill('Fresh vegetables');
        const sendBtn = page.locator('button[aria-label="Send message"]');
        await expect(sendBtn).toBeVisible();
        const sendBox = await sendBtn.boundingBox();
        expect(sendBox).not.toBeNull();
        if (sendBox) {
          expect(sendBox.width, 'Composer send button width').toBeGreaterThanOrEqual(44);
          expect(sendBox.height, 'Composer send button height').toBeGreaterThanOrEqual(44);
        }

        // Open Limits Sheet via Account tab
        await page.locator('[data-testid="tab-account"]').click();
        await page.locator('[data-testid="account-row-limits"]').click();
        const rulesSheet = page.locator('[data-testid="rules-sheet"]');
        await expect(rulesSheet).toBeVisible();

        const saveLimitsBtn = rulesSheet.locator('button:has-text("Save limits")');
        await expect(saveLimitsBtn).toBeVisible();
        const saveBox = await saveLimitsBtn.boundingBox();
        expect(saveBox).not.toBeNull();
        if (saveBox) {
          expect(saveBox.height, 'Save limits button height').toBeGreaterThanOrEqual(44);
        }

        await page.keyboard.press('Escape');
        await expect(rulesSheet).not.toBeVisible();
      } finally {
        await page.close();
      }
    });
  }

  // Preflight 1b: Accessibility (axe-core) Checks across Workspace & Sheets
  test('Preflight 1b [Accessibility]: 0 serious or critical violations across workspace and sheets', async () => {
    const page = await context.newPage();
    try {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto('/shopper');
      await expect(page).toHaveURL(/\/shopper/);
      await page
        .getByRole('status', { name: /Loading (?:SMARTCART|CartPilot)/i })
        .waitFor({ state: 'detached', timeout: 5000 })
        .catch(() => {});
      await page.waitForTimeout(300);

      const workspaceScan = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze();
      const workspaceViolations = workspaceScan.violations.filter(
        (v) => v.impact === 'serious' || v.impact === 'critical'
      );
      expect(
        workspaceViolations,
        'Shopper workspace should have 0 serious/critical axe violations'
      ).toEqual([]);

      // Scan Browse Screen + Product Sheet
      await page.locator('[data-testid="header-browse-btn"]').click();
      const browseScreen = page.locator('[data-testid="browse-screen"]');
      await expect(browseScreen).toBeVisible();

      const firstProduct = browseScreen.locator('[data-testid^="product-card-"] button').first();
      await firstProduct.click();
      const productSheet = page.locator('[data-testid="product-sheet"]');
      await expect(productSheet).toBeVisible();

      const productScan = await new AxeBuilder({ page })
        .include('[data-testid="product-sheet"]')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze();
      const productViolations = productScan.violations.filter(
        (v) => v.impact === 'serious' || v.impact === 'critical'
      );
      expect(
        productViolations,
        'Product sheet should have 0 serious/critical axe violations'
      ).toEqual([]);

      await productSheet.getByRole('button', { name: 'Close' }).click();
      await expect(productSheet).not.toBeVisible();

      // Scan Spending Limits Sheet via Account screen
      await page.locator('[data-testid="header-profile-btn"]').click();
      await page.getByRole('button', { name: /Account & Appearance/i }).click();
      await page.locator('[data-testid="account-row-limits"]').click();
      const rulesSheet = page.locator('[data-testid="rules-sheet"]');
      await expect(rulesSheet).toBeVisible();

      const rulesScan = await new AxeBuilder({ page })
        .include('[data-testid="rules-sheet"]')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze();
      const rulesViolations = rulesScan.violations.filter(
        (v) => v.impact === 'serious' || v.impact === 'critical'
      );
      expect(rulesViolations, 'Rules sheet should have 0 serious/critical axe violations').toEqual(
        []
      );

      await rulesSheet.locator('button[aria-label="Close rules sheet"]').click();
      await expect(rulesSheet).not.toBeVisible();
    } finally {
      await page.close();
    }
  });

  // Preflight 1c: Visual Matrix Screenshot Artifacts (6 Viewports)
  const visualMatrixDir = path.resolve(process.cwd(), 'test-results', 'visual-matrix');
  if (!fs.existsSync(visualMatrixDir)) {
    fs.mkdirSync(visualMatrixDir, { recursive: true });
  }

  for (const vp of VIEWPORTS) {
    test(`Preflight 1c [Visual Matrix]: Capture full-page screenshot for ${vp.name}`, async () => {
      const page = await context.newPage();
      try {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await page.goto('/shopper');
        await expect(page).toHaveURL(/\/shopper/);
        const accountControl =
          vp.type === 'mobile'
            ? page.getByTestId('tab-account')
            : page.getByTestId('header-profile-btn');
        await expect(accountControl).toBeVisible({ timeout: 10000 });
        await page.waitForTimeout(300);

        const screenshotPath = path.join(visualMatrixDir, `viewport-${vp.slug}.png`);
        await page.screenshot({ path: screenshotPath, fullPage: true });

        expect(fs.existsSync(screenshotPath), `Screenshot for ${vp.slug} must exist on disk`).toBe(
          true
        );
      } finally {
        await page.close();
      }
    });
  }

  // Preflight 1e & 1f: Integrity receipt copy in OrdersSheet
  test('Preflight 1e & 1f: OrdersSheet avoids misleading copy and renders cleanly', async () => {
    const page = await context.newPage();
    try {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto('/shopper');
      await expect(page).toHaveURL(/\/shopper/);

      await page.locator('[data-testid="header-profile-btn"]').click();
      await page.getByRole('button', { name: /^Orders$/i }).click();
      const ordersSheet = page.locator('[data-testid="orders-sheet"]');
      await expect(ordersSheet).toBeVisible();

      const bodyText = await page.evaluate(() => document.body.innerText.toLowerCase());
      expect(bodyText).not.toContain('cryptographic proof');

      await page.keyboard.press('Escape');
      await expect(ordersSheet).not.toBeVisible();
    } finally {
      await page.close();
    }
  });
});
