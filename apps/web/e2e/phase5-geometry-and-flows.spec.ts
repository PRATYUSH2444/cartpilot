import fs from 'fs';
import path from 'path';
import { test, expect, Page } from '@playwright/test';

const SHOTS_DIR = path.resolve(process.cwd(), 'e2e/__screenshots__/phase5');

const MATRIX_WIDTHS = [320, 360, 390, 430, 768, 1024, 1280] as const;
const MATRIX_HEIGHTS = [568, 640, 844] as const;

async function assertNoHorizontalOverflowOrClip(page: Page) {
  const metrics = await page.evaluate(() => {
    const vw = window.innerWidth;
    const offending: string[] = [];
    const elements = document.querySelectorAll('header, main, footer, form, input, button, nav');
    elements.forEach((el) => {
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') return;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      if (rect.right > vw + 1) {
        offending.push(
          `${el.tagName}.${el.className.toString().slice(0, 30)} right=${rect.right}>${vw}`
        );
      }
    });
    return {
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: vw,
      offending,
    };
  });
  expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.innerWidth);
  expect(metrics.offending).toEqual([]);
}

test.describe('Phase 5D — Login & Waitlist Geometry Matrix + Soft Keyboard + Retired Routes', () => {
  test.beforeAll(() => {
    fs.mkdirSync(SHOTS_DIR, { recursive: true });
  });

  test('/login Step 1 & Step 2 geometry matrix across 320-1280px widths x 568/640/844px heights', async ({
    page,
  }) => {
    await page.addInitScript(() => localStorage.setItem('cartpilot_theme', 'dark'));
    await page.goto('/login');
    await expect(page.getByPlaceholder('Enter 10-digit mobile number')).toBeVisible({
      timeout: 10000,
    });

    // Step 1 Matrix: 7 widths x 3 heights
    for (const width of MATRIX_WIDTHS) {
      for (const height of MATRIX_HEIGHTS) {
        await page.setViewportSize({ width, height });
        await assertNoHorizontalOverflowOrClip(page);

        const vMetrics = await page.evaluate(() => {
          const docEl = document.documentElement;
          const header = document.querySelector('header')?.getBoundingClientRect();
          const footer = document.querySelector('footer')?.getBoundingClientRect();
          return {
            docScrollH: docEl.scrollHeight,
            winH: window.innerHeight,
            headerVisible: header ? header.top >= 0 && header.bottom <= window.innerHeight : true,
            footerBottom: footer ? footer.bottom : -1,
          };
        });

        expect(vMetrics.headerVisible).toBe(true);
        if (height >= 640) {
          expect(vMetrics.docScrollH).toBeLessThanOrEqual(vMetrics.winH);
          expect(vMetrics.footerBottom).toBeLessThanOrEqual(vMetrics.winH + 1);
        }

        if (
          (width === 320 && height === 568) ||
          (width === 390 && height === 844) ||
          (width === 1280 && height === 844)
        ) {
          await page.screenshot({
            path: path.join(SHOTS_DIR, `login-step1-${width}x${height}.png`),
            fullPage: false,
          });
        }
      }
    }

    // Advance to Step 2 (6-digit OTP)
    await page.setViewportSize({ width: 390, height: 844 });
    const mobile = `97${String(Date.now()).slice(-8)}`;
    await page.getByPlaceholder('Enter 10-digit mobile number').fill(mobile);
    const [otpRes] = await Promise.all([
      page.waitForResponse((res) => res.url().includes('/api/v1/auth/phone/send-otp')),
      page
        .getByRole('button', { name: /^(Continue|Continue with OTP)$/i })
        .first()
        .click(),
    ]);
    expect(otpRes.status()).toBe(200);
    const otpInput = page.getByTestId('otp-single-input');
    await expect(otpInput).toBeVisible();

    // Verify wrong OTP triggers inline error alert without browser alert()
    await otpInput.fill('000001');
    await expect(page.getByRole('alert')).toBeVisible({ timeout: 5000 });

    // Step 2 Matrix
    for (const width of MATRIX_WIDTHS) {
      for (const height of MATRIX_HEIGHTS) {
        await page.setViewportSize({ width, height });
        await assertNoHorizontalOverflowOrClip(page);
        if (height >= 640) {
          const docH = await page.evaluate(() => document.documentElement.scrollHeight);
          expect(docH).toBeLessThanOrEqual(height);
        }
        if ((width === 390 && height === 844) || (width === 320 && height === 568)) {
          await page.screenshot({
            path: path.join(SHOTS_DIR, `login-step2-${width}x${height}.png`),
            fullPage: false,
          });
        }
      }
    }
  });

  test('Waitlist Screen: geometry matrix (default, error, sheet, success), route tab alignment, and soft-keyboard hiding', async ({
    page,
  }) => {
    await page.addInitScript(() => localStorage.setItem('cartpilot_theme', 'dark'));
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/login');

    const phone = `96${String(Date.now()).slice(-8)}`;
    await page.getByPlaceholder('Enter 10-digit mobile number').fill(phone);
    const [otpRes] = await Promise.all([
      page.waitForResponse((res) => res.url().includes('/api/v1/auth/phone/send-otp')),
      page
        .getByRole('button', { name: /^(Continue|Continue with OTP)$/i })
        .first()
        .click(),
    ]);
    const otpJson = await otpRes.json();
    await page.getByTestId('otp-single-input').fill(String(otpJson.data.simulatedCode));
    await expect(page).toHaveURL(/\/(shopper|choose-language)/, { timeout: 15000 });
    if (page.url().includes('/choose-language')) {
      const continueBtn = page.getByTestId('choose-language-continue-btn');
      await expect(continueBtn).toBeVisible({ timeout: 5000 });
      await continueBtn.click();
      await expect(page).toHaveURL(/\/shopper/, { timeout: 15000 });
    }

    // Dismiss splash / onboarding if present
    const splash = page.getByRole('status', { name: /Loading (?:SMARTCART|CartPilot)/i });
    await splash
      .waitFor({ state: 'visible', timeout: 1200 })
      .then(() => splash.click({ force: true }))
      .catch(() => {});
    await splash.waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});

    for (const label of [/Skip introduction/i, /Skip tour/i]) {
      const btn = page.getByRole('button', { name: label });
      await btn
        .waitFor({ state: 'visible', timeout: 3500 })
        .then(() => btn.click())
        .catch(() => {});
    }

    // Force an out-of-radius Patna PIN via /api/v1/location/resolve + localStorage and reload
    await page.evaluate(async () => {
      const r = await fetch('/api/v1/location/resolve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pincode: '800099', source: 'manual' }),
      });
      const resolved = await r.json();
      if (resolved?.data?.location) {
        localStorage.setItem('cartpilot_current_locality', JSON.stringify(resolved.data.location));
        localStorage.removeItem('cartpilot_current_coords');
        localStorage.setItem(
          'cartpilot_selected_address',
          JSON.stringify({
            _id: 'manual_800099',
            userId: 'guest',
            fullName: 'Shopper',
            phone: '',
            houseFlat: 'Boring Road',
            apartmentStreet: 'Boring Road',
            areaLocality: 'Boring Road',
            city: 'Patna',
            state: 'Bihar',
            pincode: '800099',
            addressType: 'HOME',
            isDefault: true,
            isServiceable: false,
          })
        );
      }
    });
    await page.reload();

    const submitBtn = page.getByTestId('waitlist-submit-btn');
    await expect(submitBtn).toBeVisible({ timeout: 12000 });

    // Assert active tab is Home (NOT Account) on /shopper
    await expect(page.getByTestId('tab-home')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('tab-account')).toHaveAttribute('aria-selected', 'false');

    // Matrix check across 7 widths x 3 heights on Waitlist default state
    for (const width of MATRIX_WIDTHS) {
      for (const height of MATRIX_HEIGHTS) {
        await page.setViewportSize({ width, height });
        await assertNoHorizontalOverflowOrClip(page);

        const navVisible = width < 768;
        const geo = await page.evaluate((hasNav) => {
          window.scrollTo(0, document.documentElement.scrollHeight);
          const bar = document
            .querySelector('[data-testid="waitlist-location-bar"]')
            ?.getBoundingClientRect();
          const nav = document.querySelector('[data-tour="bottom-nav"]')?.getBoundingClientRect();
          const btn = document
            .querySelector('[data-testid="waitlist-submit-btn"]')
            ?.getBoundingClientRect();
          const clippedTabLabels: string[] = [];
          if (hasNav) {
            document.querySelectorAll('[data-tour="bottom-nav"] button span').forEach((span) => {
              const r = span.getBoundingClientRect();
              if (span.scrollWidth > span.clientWidth + 1 || r.height === 0) {
                clippedTabLabels.push(span.textContent || 'unknown');
              }
            });
          }
          window.scrollTo(0, 0);
          return {
            docH: document.documentElement.scrollHeight,
            winH: window.innerHeight,
            barTop: bar?.top ?? -1,
            btnBottom: btn?.bottom ?? -1,
            navTop: nav?.top ?? 99999,
            clippedTabLabels,
          };
        }, navVisible);

        expect(geo.barTop).toBeGreaterThanOrEqual(0);
        expect(geo.clippedTabLabels).toEqual([]);
        if (navVisible) {
          expect(geo.btnBottom).toBeLessThanOrEqual(geo.navTop + 1);
        }
        if (height >= 640) {
          expect(geo.docH).toBeLessThanOrEqual(height + 1);
        }

        if (
          (width === 320 && height === 568) ||
          (width === 360 && height === 640) ||
          (width === 390 && height === 844) ||
          (width === 1280 && height === 844)
        ) {
          await page.screenshot({
            path: path.join(SHOTS_DIR, `waitlist-default-${width}x${height}.png`),
            fullPage: false,
          });
        }
      }
    }

    // Soft keyboard emulation on 390x844 -> focus mobile field & shrink height to 480
    await page.setViewportSize({ width: 390, height: 844 });
    const mobileInput = page.locator('#waitlist-mobile');
    await mobileInput.focus();
    await page.setViewportSize({ width: 390, height: 480 });
    await page.waitForTimeout(150);
    await expect(page.locator('[data-tour="bottom-nav"]')).not.toBeVisible();
    await expect(mobileInput).toBeVisible();
    await expect(submitBtn).toBeVisible();
    await page.screenshot({
      path: path.join(SHOTS_DIR, 'waitlist-keyboard-390x480.png'),
      fullPage: false,
    });

    // Restore height -> error state screenshot
    await page.setViewportSize({ width: 390, height: 844 });
    await mobileInput.fill('12345');
    await submitBtn.click();
    await expect(page.locator('#waitlist-mobile-error')).toBeVisible();
    await page.screenshot({
      path: path.join(SHOTS_DIR, 'waitlist-error-390x844.png'),
      fullPage: false,
    });

    // Sheet open screenshot
    await page.getByTestId('waitlist-change-location-btn').click();
    await expect(page.locator('#location-sheet-search')).toBeVisible();
    await page.screenshot({
      path: path.join(SHOTS_DIR, 'waitlist-sheet-390x844.png'),
      fullPage: false,
    });
    await page.getByRole('button', { name: 'Close location sheet' }).click();

    // Valid submit -> success state + screenshot
    await mobileInput.fill(phone);
    await submitBtn.click();
    await expect(page.getByTestId('waitlist-success-card')).toBeVisible({ timeout: 8000 });
    await page.screenshot({
      path: path.join(SHOTS_DIR, 'waitlist-success-390x844.png'),
      fullPage: false,
    });
  });

  test('Retired endpoints return 404/410 and /shop redirects to /shopper', async ({ page }) => {
    const regApi = await page.request.post('http://127.0.0.1:5000/api/v1/auth/register', {
      data: { name: 'Old', email: 'old@test.com', password: 'Password123!' },
    });
    expect([404, 410]).toContain(regApi.status());

    const clerkApi = await page.request.post('http://127.0.0.1:5000/api/v1/auth/clerk-sync', {
      data: {},
    });
    expect([404, 410]).toContain(clerkApi.status());

    await page.goto('/shop');
    await expect(page).toHaveURL(/\/shopper/, { timeout: 10000 });
  });
});
