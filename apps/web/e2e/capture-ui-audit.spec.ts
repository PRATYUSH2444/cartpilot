import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { test, expect } from '@playwright/test';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const STAGE = process.env.UI_SNAPSHOT_STAGE === 'after' ? 'after' : 'before';
const SCREENSHOT_DIR =
  process.env.CI && !process.env.UI_SNAPSHOT_STAGE
    ? path.resolve(__dirname, `../test-results/ui_upgrade_${STAGE}`)
    : path.resolve(__dirname, `__screenshots__/ui_upgrade_${STAGE}`);

test.describe(`UI Audit Snapshot Capture (${STAGE})`, () => {
  test.beforeAll(() => {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  });

  for (const vp of [
    { label: '390', width: 390, height: 844 },
    { label: '1440', width: 1440, height: 900 },
  ]) {
    test(`captures ${vp.width}x${vp.height} key screens (${STAGE})`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto('/login');
      const phoneInput = page.getByPlaceholder('Enter 10-digit mobile number');
      await expect(phoneInput).toBeVisible({ timeout: 25000 });
      await page.waitForTimeout(200);
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, `login-step1-${vp.label}.png`),
      });
      const uniqueSuffix = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
      const mobileDigits = `98${uniqueSuffix.slice(-8)}`;
      await phoneInput.fill(mobileDigits);

      const continueBtn = page
        .getByRole('button', { name: /^(Continue|Continue with OTP)$/i })
        .first();
      const [otpRes] = await Promise.all([
        page.waitForResponse((res) => res.url().includes('/api/v1/auth/phone/send-otp')),
        continueBtn.click(),
      ]);
      const otpJson = await otpRes.json();
      const code = String(otpJson.data.simulatedCode || '');

      await page.waitForTimeout(250);
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, `login-otp-${vp.label}.png`),
      });

      const legacyDigit0 = page.locator('input[aria-label="OTP digit 1"]');
      if ((await legacyDigit0.count()) > 0) {
        await legacyDigit0.fill(code);
      } else {
        await page.locator('input[autocomplete="one-time-code"]').first().fill(code);
      }

      await expect(page).toHaveURL(/\/(shopper|choose-language)/, { timeout: 15000 });
      if (page.url().includes('/choose-language')) {
        const continueLangBtn = page.getByTestId('choose-language-continue-btn');
        await expect(continueLangBtn).toBeVisible({ timeout: 5000 });
        await continueLangBtn.click();
        await expect(page).toHaveURL(/\/shopper/, { timeout: 15000 });
      }

      // Wait for / dismiss the splash screen, WelcomeSheet, and GuidedTour deterministically
      const splash = page.getByRole('status', { name: /Loading (?:SMARTCART|CartPilot)/i });
      try {
        await splash.waitFor({ state: 'visible', timeout: 1500 });
        await splash.click({ force: true }).catch(() => {});
      } catch {
        // already finished
      }
      await splash.waitFor({ state: 'detached', timeout: 6000 }).catch(() => {});

      const skipIntroBtn = page.getByRole('button', { name: /Skip/i }).first();
      try {
        await skipIntroBtn.waitFor({ state: 'visible', timeout: 5000 });
        await skipIntroBtn.click();
        await expect(skipIntroBtn).not.toBeVisible({ timeout: 3000 });
      } catch {
        // already dismissed
      }

      const skipTourBtn = page.getByRole('button', { name: /Skip tour/i });
      try {
        await skipTourBtn.waitFor({ state: 'visible', timeout: 3000 });
        await skipTourBtn.click();
        await expect(skipTourBtn).not.toBeVisible({ timeout: 3000 });
      } catch {
        // already dismissed
      }

      await page.waitForTimeout(400);
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, `shopper-home-${vp.label}.png`),
      });

      await page
        .getByRole('tab', { name: /^Browse$/i })
        .first()
        .click();
      await page.waitForTimeout(350);
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, `shopper-browse-${vp.label}.png`),
      });

      if (vp.width < 768) {
        await page
          .getByRole('button', { name: /^Back$/i })
          .first()
          .click();
        await page.waitForTimeout(200);
        await page.getByRole('tab', { name: /Cart/i }).first().click();
      } else {
        await page.getByTestId('header-cart-btn').click();
      }
      await page.waitForTimeout(300);
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, `shopper-cart-${vp.label}.png`),
      });

      if (vp.width < 768) {
        await page
          .getByRole('tab', { name: /^Account$/i })
          .first()
          .click();
      } else {
        await page.getByTestId('header-profile-btn').click();
        await page.waitForTimeout(150);
        const acctItem = page
          .getByRole('button', { name: /Account & Settings|Account|Profile/i })
          .first();
        if (await acctItem.isVisible().catch(() => false)) {
          await acctItem.click();
        }
      }
      await page.waitForTimeout(350);
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, `shopper-account-${vp.label}.png`),
      });
    });
  }
});
