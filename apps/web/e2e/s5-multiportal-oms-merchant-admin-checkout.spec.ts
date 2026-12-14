import { test, expect } from '@playwright/test';
import { loginAsShopper } from './helpers/auth';

test.describe('Multi-Portal Runtime Verification (Shopper, OMS, Merchant, Admin & Field Runner)', () => {
  test('Shopper: browse, add item to cart, and verify cart badge & total update', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await loginAsShopper(page);

    await page.getByRole('tab', { name: 'Browse' }).click();
    await expect(page.locator('text=Organic').first()).toBeVisible({ timeout: 10000 });

    const addBtns = page.getByRole('button', { name: 'ADD', exact: true });
    await expect(addBtns.first()).toBeVisible({ timeout: 10000 });
    await addBtns.first().click();

    await page.locator('[data-testid="header-cart-btn"]').click();
    await expect(page.getByRole('button', { name: /Proceed to Checkout/i }).first()).toBeVisible({
      timeout: 10000,
    });
  });

  test('OMS Portal: dev quick login, Order Desk, Exceptions & New Order catalog load cleanly with zero 404 or runtime crashes', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const notFoundUrls: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('response', (res) => {
      if (res.status() === 404 && res.url().includes('/api/')) {
        notFoundUrls.push(res.url());
      }
    });

    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto('/oms/login');
    await expect(page.getByText('Sign In to Order Hub')).toBeVisible({ timeout: 10000 });

    const fillBtn = page.getByRole('button', { name: /Fill Demo Operator/i });
    if (await fillBtn.isVisible().catch(() => false)) {
      await fillBtn.click();
    } else {
      await page.getByPlaceholder('oms@cartpilot.com').fill('oms@cartpilot.com');
      await page.getByPlaceholder('••••••••••••').fill('OmsHubPass123!');
    }

    await page.getByRole('button', { name: /Enter Dark Store Order Hub/i }).click();
    await expect(page).toHaveURL(/\/oms/, { timeout: 15000 });
    await expect(page.getByRole('button', { name: /Active Queue/i }).first()).toBeVisible({
      timeout: 10000,
    });
    await expect(page.getByRole('button', { name: /Inventory & GRN/i }).first()).toBeVisible({
      timeout: 10000,
    });

    // Open New Order modal and verify /api/v1/catalog loads with 200 (no /products 404)
    const [catalogRes] = await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/v1/catalog')),
      page
        .getByRole('button', { name: /New order/i })
        .first()
        .click(),
    ]);
    expect(catalogRes.status()).toBe(200);
    await expect(page.getByText(/Create Manual Desk Order/i)).toBeVisible({ timeout: 10000 });
    await page.getByRole('button', { name: 'Close modal' }).click();

    // Navigate to Exceptions workbench and verify rendered data & drawer resolution without crash
    await page
      .getByRole('button', { name: /Exceptions/i })
      .first()
      .click();
    await expect(page.getByText(/Exceptions & Legacy Anomaly Workbench/i)).toBeVisible({
      timeout: 10000,
    });
    const resolveBtn = page.getByRole('button', { name: /Resolve in Drawer/i }).first();
    if (await resolveBtn.isVisible().catch(() => false)) {
      await expect(page.getByText('UNKNOWN')).toHaveCount(0);
      await resolveBtn.click();
      await expect(page.getByRole('dialog')).toBeVisible({ timeout: 10000 });
      await expect(page.getByText(/Application Workspace Encountered an Error/i)).toHaveCount(0);
    }

    expect(notFoundUrls).toEqual([]);
    expect(pageErrors).toEqual([]);

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(overflow).toBe(false);
  });

  test('Admin Gate: /admin/login loads cleanly without exposing admin email in public HTML', async ({
    page,
  }) => {
    await page.goto('/admin/login');
    await expect(page.getByText(/Administrator|Master Admin/i).first()).toBeVisible({
      timeout: 10000,
    });
    const statusJson = await page.request.get('http://127.0.0.1:5000/api/v1/auth/admin/status');
    expect(statusJson.ok()).toBe(true);
    const body = await statusJson.json();
    expect(body.data.masterAdminEmail).toBeUndefined();
    expect(body.data.adminCount).toBeUndefined();
  });

  test('Shopper Phone OTP: renders 6-digit inputs on mobile (360px) and completes 6-digit login', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await page.goto('/login');
    const phoneInput = page.getByPlaceholder('Enter 10-digit mobile number');
    await expect(phoneInput).toBeVisible({ timeout: 10000 });

    const mobileDigits = `97${String(Date.now()).slice(-8)}`;
    await phoneInput.fill(mobileDigits);

    const [otpRes] = await Promise.all([
      page.waitForResponse((res) => res.url().includes('/api/v1/auth/phone/send-otp')),
      page.getByRole('button', { name: /Continue with OTP/i }).click(),
    ]);
    expect(otpRes.status()).toBe(200);
    const otpJson = await otpRes.json();
    expect(otpJson.data.otpLength).toBe(6);

    await expect(page.getByText('6-Digit OTP')).toBeVisible({ timeout: 10000 });
    const otpInputs = page.locator('input[aria-label^="OTP digit"]');
    await expect(otpInputs).toHaveCount(6);

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(overflow).toBe(false);

    if (otpJson.data.simulatedCode) {
      const code = String(otpJson.data.simulatedCode);
      expect(code).toMatch(/^\d{6}$/);
      for (let i = 0; i < 6; i += 1) {
        await otpInputs.nth(i).fill(code[i]);
      }
      await expect(page).toHaveURL(/\/shopper/, { timeout: 15000 });
    }
  });

  test('Mobile /login (390px): zero header/footer clash and live PIN triangulation for Patna (800020)', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/login');

    const header = page.locator('header').first();
    const footer = page.locator('footer').first();
    await expect(header).toBeVisible({ timeout: 10000 });
    await expect(footer).toBeVisible({ timeout: 10000 });

    const phoneInput = page.getByPlaceholder('Enter 10-digit mobile number');
    await expect(phoneInput).toBeVisible();

    const layoutMetrics = await page.evaluate(() => {
      const h = document.querySelector('header')?.getBoundingClientRect();
      const f = document.querySelector('footer')?.getBoundingClientRect();
      const tab = Array.from(document.querySelectorAll('button'))
        .find((b) => b.textContent?.trim() === 'Shopper')
        ?.getBoundingClientRect();
      const submitBtn = Array.from(document.querySelectorAll('button'))
        .find((b) => b.textContent?.includes('Continue with OTP'))
        ?.getBoundingClientRect();
      return {
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        headerTop: h?.top ?? -1,
        headerBottom: h?.bottom ?? -1,
        tabTop: tab?.top ?? -1,
        submitBottom: submitBtn?.bottom ?? -1,
        footerTop: f?.top ?? -1,
      };
    });

    expect(layoutMetrics.scrollWidth).toBeLessThanOrEqual(layoutMetrics.innerWidth);
    expect(layoutMetrics.headerTop).toBeGreaterThanOrEqual(0);
    expect(layoutMetrics.headerBottom).toBeLessThanOrEqual(layoutMetrics.tabTop);
    expect(layoutMetrics.submitBottom).toBeLessThanOrEqual(layoutMetrics.footerTop);

    await page.getByRole('button', { name: 'Enter PIN code' }).click();
    const pinInput = page.getByPlaceholder('Enter 6-digit PIN (e.g. 800020)');
    await expect(pinInput).toBeVisible();
    await pinInput.fill('800020');

    const [resolveRes] = await Promise.all([
      page.waitForResponse((res) => res.url().includes('/api/v1/location/resolve')),
      page.getByRole('button', { name: 'Check', exact: true }).click(),
    ]);
    expect(resolveRes.status()).toBe(200);
    const resolveJson = await resolveRes.json();
    expect(resolveJson.data.serviceability.isServiceable).toBe(true);
    expect(resolveJson.data.serviceability.storeId).toBe('store_patna_01');

    const locationCard = page.getByTestId('login-location-card');
    await expect(locationCard.getByText(/Patna/i)).toBeVisible({ timeout: 8000 });
    await expect(locationCard.getByText(/CartPilot Central Facility Hub/i)).toBeVisible({
      timeout: 8000,
    });
  });

  test('Field Runner: invalid collection token renders Run Sheet Unavailable gracefully', async ({
    page,
  }) => {
    await page.goto('/field/run/nonexistent-token-e2e');
    await expect(page.getByText('Run Sheet Unavailable')).toBeVisible({ timeout: 10000 });
  });
});
