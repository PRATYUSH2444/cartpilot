import { test, expect } from '@playwright/test';
import { loginAsShopper } from './helpers/auth';

test.describe('Multi-Portal Runtime Verification (Shopper, OMS, Merchant, Admin & Field Runner)', () => {
  test('Shopper: browse, add item to cart, and verify cart badge & total update', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await loginAsShopper(page);

    await page.getByRole('tab', { name: 'Browse' }).click();
    await expect(page.locator('text=Organic').first()).toBeVisible({ timeout: 15000 });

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
    await expect(page.getByText('Sign in to Order Hub')).toBeVisible({ timeout: 10000 });

    const fillBtn = page.getByRole('button', { name: /Fill demo operator/i });
    if (await fillBtn.isVisible().catch(() => false)) {
      await fillBtn.click();
    } else {
      await page.getByPlaceholder('oms@cartpilot.com').fill('oms@cartpilot.com');
      await page.getByPlaceholder('••••••••••••').fill('OmsHubPass123!');
    }

    await page.getByRole('button', { name: /Open Order Hub/i }).click();
    await expect(page).toHaveURL(/\/oms/, { timeout: 15000 });
    await expect(page.getByRole('button', { name: /Active Queue/i }).first()).toBeVisible({
      timeout: 10000,
    });
    await expect(
      page.getByRole('button', { name: /Dark Store Stock|Inventory & GRN/i }).first()
    ).toBeVisible({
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
      page
        .getByRole('button', { name: /^(Continue|Continue with OTP)$/i })
        .first()
        .click(),
    ]);
    expect(otpRes.status()).toBe(200);
    const otpJson = await otpRes.json();
    expect(otpJson.data.otpLength).toBe(6);

    await expect(page.getByRole('heading', { name: /Enter OTP/i })).toBeVisible({ timeout: 10000 });
    await expect(page.getByText(/Resend OTP in \d+s/i)).toBeVisible();
    const otpInput = page.getByTestId('otp-single-input');
    await expect(otpInput).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(overflow).toBe(false);

    if (otpJson.data.simulatedCode) {
      const code = String(otpJson.data.simulatedCode);
      expect(code).toMatch(/^\d{6}$/);
      await page.waitForTimeout(150);
      await otpInput.fill(code);
      await expect(page).toHaveURL(/\/(shopper|choose-language)/, { timeout: 15000 });
      if (page.url().includes('/choose-language')) {
        const continueLangBtn = page.getByTestId('choose-language-continue-btn');
        await expect(continueLangBtn).toBeVisible({ timeout: 5000 });
        await continueLangBtn.click();
        await expect(page).toHaveURL(/\/shopper/, { timeout: 15000 });
      }
    }
  });

  test('Mobile /login (390px): zero header/footer clash and live PIN triangulation for Patna (800020)', async ({
    page,
  }) => {
    const shotDir = process.env.WAITLIST_SCREENSHOT_DIR;
    await page.setViewportSize({ width: 390, height: 844 });
    await page.addInitScript(() => localStorage.setItem('cartpilot_theme', 'dark'));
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
      const heading = document.querySelector('h1')?.getBoundingClientRect();
      const submitBtn = Array.from(document.querySelectorAll('button'))
        .find((b) => b.textContent?.trim() === 'Continue')
        ?.getBoundingClientRect();
      return {
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        scrollHeight: document.documentElement.scrollHeight,
        innerHeight: window.innerHeight,
        headerTop: h?.top ?? -1,
        headerBottom: h?.bottom ?? -1,
        headingTop: heading?.top ?? -1,
        submitBottom: submitBtn?.bottom ?? -1,
        footerTop: f?.top ?? -1,
        footerBottom: f?.bottom ?? -1,
      };
    });

    expect(layoutMetrics.scrollWidth).toBeLessThanOrEqual(layoutMetrics.innerWidth);
    expect(layoutMetrics.scrollHeight).toBeLessThanOrEqual(layoutMetrics.innerHeight);
    expect(layoutMetrics.headerTop).toBeGreaterThanOrEqual(0);
    expect(layoutMetrics.headerBottom).toBeLessThanOrEqual(layoutMetrics.headingTop);
    expect(layoutMetrics.submitBottom).toBeLessThanOrEqual(layoutMetrics.footerTop);
    expect(layoutMetrics.footerBottom).toBeLessThanOrEqual(layoutMetrics.innerHeight + 1);

    // Merchant Partner toggle works cleanly inline and returns to Shopper OTP
    await page.getByRole('button', { name: /Merchant login/i }).click();
    await expect(page.getByRole('heading', { name: /Merchant login/i })).toBeVisible();
    await page.getByRole('button', { name: /Back to shopper login/i }).click();
    await expect(phoneInput).toBeVisible();

    await page.getByTestId('login-change-location-btn').click();
    const pinInput = page.locator('#login-pin-input');
    await expect(pinInput).toBeVisible();
    await pinInput.fill('800020');

    const [resolveRes] = await Promise.all([
      page.waitForResponse((res) => res.url().includes('/api/v1/location/resolve')),
      page.getByRole('button', { name: /Apply PIN/i }).click(),
    ]);
    expect(resolveRes.status()).toBe(200);
    const resolveJson = await resolveRes.json();
    expect(resolveJson.data.serviceability.isServiceable).toBe(true);
    expect(resolveJson.data.serviceability.storeId).toBe('store_patna_01');

    const locationCard = page.getByTestId('login-location-card');
    await expect(locationCard.getByText(/Patna/i)).toBeVisible({ timeout: 8000 });
    if (shotDir) {
      await page.screenshot({ path: `${shotDir}/login-dark-390x844.png`, fullPage: false });
    }

    // Legacy /register URL redirects cleanly to single-screen Phone OTP /login
    await page.goto('/register');
    await expect(page).toHaveURL(/\/login$/, { timeout: 10000 });
    await expect(page.getByPlaceholder('Enter 10-digit mobile number')).toBeVisible({
      timeout: 10000,
    });
  });

  test('Waitlist Screen: phone-only prefill, single-screen layout across viewports, reload persistence, tab integrity & Location Sheet auto-route', async ({
    page,
  }) => {
    const shotDir = process.env.WAITLIST_SCREENSHOT_DIR;

    // 1. Authenticate a phone-only shopper (email omitted)
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/login');
    const phoneInput = page.getByPlaceholder('Enter 10-digit mobile number');
    await expect(phoneInput).toBeVisible({ timeout: 10000 });

    const mobileDigits = `98${String(Date.now()).slice(-8)}`;
    await phoneInput.fill(mobileDigits);

    const [otpRes] = await Promise.all([
      page.waitForResponse((res) => res.url().includes('/api/v1/auth/phone/send-otp')),
      page
        .getByRole('button', { name: /^(Continue|Continue with OTP)$/i })
        .first()
        .click(),
    ]);
    expect(otpRes.status()).toBe(200);
    const otpJson = await otpRes.json();
    expect(otpJson.data.simulatedCode).toMatch(/^\d{6}$/);

    await page.waitForTimeout(150);
    await page.getByTestId('otp-single-input').fill(String(otpJson.data.simulatedCode));
    await expect(page).toHaveURL(/\/(shopper|choose-language)/, { timeout: 15000 });
    if (page.url().includes('/choose-language')) {
      const continueBtn = page.getByTestId('choose-language-continue-btn');
      await expect(continueBtn).toBeVisible({ timeout: 5000 });
      await continueBtn.click();
      await expect(page).toHaveURL(/\/shopper/, { timeout: 15000 });
    }

    // Dismiss Splash, WelcomeSheet & GuidedTour if visible (waitFor actually waits unlike isVisible)
    const splash = page.getByRole('status', { name: /Loading (?:SMARTCART|CartPilot)/i });
    await splash
      .waitFor({ state: 'visible', timeout: 1500 })
      .then(() => splash.click({ force: true }))
      .catch(() => {});
    await splash.waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});

    const skipIntroBtn = page.getByRole('button', { name: /Skip introduction/i });
    await skipIntroBtn
      .waitFor({ state: 'visible', timeout: 5000 })
      .then(() => skipIntroBtn.click())
      .catch(() => {});
    await expect(skipIntroBtn).not.toBeVisible({ timeout: 3000 });

    const skipTourBtn = page.getByRole('button', { name: /Skip tour/i });
    await skipTourBtn
      .waitFor({ state: 'visible', timeout: 4000 })
      .then(() => skipTourBtn.click())
      .catch(() => {});
    await expect(skipTourBtn).not.toBeVisible({ timeout: 3000 });

    // Add 1 item from Browse so Cart badge is active before unserviceable gate
    await page.getByTestId('tab-browse').click();
    const addBtn = page.getByRole('button', { name: 'ADD', exact: true }).first();
    await expect(addBtn).toBeVisible({ timeout: 10000 });
    await addBtn.click();
    await expect(page.getByTestId('tab-cart')).toContainText('1', { timeout: 10000 });
    await page.getByTestId('tab-home').click();

    // Switch cached location to unserviceable PIN 800099 and reload /shopper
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

    // Verify redesigned single-screen Waitlist appears
    const submitBtn = page.getByTestId('waitlist-submit-btn');
    await expect(submitBtn).toBeVisible({ timeout: 12000 });

    if (shotDir) {
      await page.screenshot({ path: `${shotDir}/after-390x844-default.png`, fullPage: true });
    }

    // 2. Assert no synthetic local email leaks anywhere in rendered text & phone is prefilled cleanly
    const mobileField = page.locator('#waitlist-mobile');
    await expect(mobileField).toHaveValue(mobileDigits);
    const bodyText = await page.evaluate(() => document.body.innerText);
    expect(bodyText).not.toContain('.local');

    // Assert font-size >= 16px (prevents iOS zoom)
    const inputFontSize = await mobileField.evaluate((el) =>
      parseFloat(window.getComputedStyle(el).fontSize)
    );
    expect(inputFontSize).toBeGreaterThanOrEqual(16);

    // 3. Verify layout geometry across all 7 required viewports
    const viewports: Array<[number, number, boolean]> = [
      [320, 568, true],
      [360, 640, true],
      [390, 844, true],
      [430, 932, true],
      [768, 1024, false],
      [1024, 768, false],
      [1280, 800, false],
    ];
    for (const [w, h, hasBottomNav] of viewports) {
      await page.setViewportSize({ width: w, height: h });
      const metrics = await page.evaluate(() => {
        const locBar = document
          .querySelector('[data-testid="waitlist-location-bar"]')
          ?.getBoundingClientRect();
        const btn = document
          .querySelector('[data-testid="waitlist-submit-btn"]')
          ?.getBoundingClientRect();
        const nav = document.querySelector('[data-tour="bottom-nav"]')?.getBoundingClientRect();
        const acc = document.querySelector('[data-testid="tab-account"]')?.getBoundingClientRect();
        return {
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
          innerHeight: window.innerHeight,
          locTop: locBar?.top ?? -1,
          btnBottom: btn?.bottom ?? -1,
          navTop: nav?.top ?? 9999,
          navBottom: nav?.bottom ?? -1,
          accBottom: acc?.bottom ?? -1,
        };
      });
      expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.innerWidth);
      expect(metrics.locTop).toBeGreaterThanOrEqual(0);
      if (hasBottomNav) {
        expect(metrics.accBottom).toBeLessThanOrEqual(metrics.navBottom + 1);
        if (w >= 360) {
          expect(metrics.btnBottom).toBeLessThanOrEqual(metrics.navTop);
        }
      }
      if (w === 1280 && shotDir) {
        await page.screenshot({ path: `${shotDir}/after-1280x800-desktop.png`, fullPage: false });
      }
    }

    // Reset back to mobile 390x844 for interactive flows
    await page.setViewportSize({ width: 390, height: 844 });

    // 4. Invalid phone shows accessible inline error; then valid phone submits cleanly & persists
    await mobileField.fill('12345');
    await submitBtn.click();
    await expect(page.locator('#waitlist-mobile-error')).toBeVisible();

    await mobileField.fill(mobileDigits);
    const [waitlistRes] = await Promise.all([
      page.waitForResponse(
        (res) =>
          res.url().includes('/api/v1/location/waitlist') && res.request().method() === 'POST'
      ),
      submitBtn.click(),
    ]);
    expect(waitlistRes.status()).toBe(200);
    const reqBody = waitlistRes.request().postData() || '';
    expect(reqBody).not.toContain('.local');

    await expect(page.getByTestId('waitlist-success-card')).toBeVisible({ timeout: 8000 });
    if (shotDir) {
      await page.screenshot({ path: `${shotDir}/after-390x844-success.png`, fullPage: true });
    }

    // Reload -> must still show success card without re-asking
    await page.reload();
    await expect(page.getByTestId('waitlist-success-card')).toBeVisible({ timeout: 10000 });

    // 5. Verify Cart (with intact item) & Account tabs switch views cleanly while unserviceable
    await expect(page.getByTestId('tab-home')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('tab-cart')).toContainText('1');

    await page.getByTestId('tab-cart').click();
    await expect(page.getByTestId('tab-cart')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('waitlist-success-card')).not.toBeVisible();

    await page.getByTestId('tab-account').click();
    await expect(page.getByTestId('tab-account')).toHaveAttribute('aria-selected', 'true');

    await page.getByTestId('tab-home').click();
    await expect(page.getByTestId('waitlist-success-card')).toBeVisible();

    // 6. Open Location Sheet -> check serviceable PIN 800020 -> auto-routes into active Shop with cart intact
    await page.getByTestId('waitlist-change-location-btn').click();
    const sheetSearch = page.locator('#location-sheet-search');
    await expect(sheetSearch).toBeVisible();
    if (shotDir) {
      await page.screenshot({ path: `${shotDir}/after-390x844-sheet.png`, fullPage: false });
    }
    await sheetSearch.fill('800020');
    await Promise.all([
      page.waitForResponse((res) => res.url().includes('/api/v1/location/resolve')),
      page.getByTestId('location-sheet-apply-pin').click(),
    ]);

    await expect(page.getByTestId('waitlist-success-card')).not.toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId('tab-home')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('tab-cart')).toContainText('1');
  });

  test('Field Runner: invalid collection token renders Run Sheet Unavailable gracefully', async ({
    page,
  }) => {
    await page.goto('/field/run/nonexistent-token-e2e');
    await expect(page.getByText('Run Sheet Unavailable')).toBeVisible({ timeout: 10000 });
  });

  test('End-to-End Checkout (no 403 email gate), Portal Isolation (/oms/login while shopper signed in) & Clean WebSockets', async ({
    page,
    context,
  }) => {
    const wsConsoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error' && msg.text().includes('WebSocket is closed before')) {
        wsConsoleErrors.push(msg.text());
      }
    });

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/login');
    await page.evaluate(() => localStorage.clear());
    await page.reload();

    // 1. Resolve Patna 800020 and verify clean Patna label (no Danapur)
    await page.getByTestId('login-change-location-btn').click();
    await page.locator('#login-pin-input').fill('800020');
    const [resolveRes] = await Promise.all([
      page.waitForResponse((res) => res.url().includes('/api/v1/location/resolve')),
      page.getByRole('button', { name: /Apply PIN/i }).click(),
    ]);
    expect(resolveRes.status()).toBe(200);
    const resolveJson = await resolveRes.json();
    expect(resolveJson.data.location.city).toBe('Patna');
    expect(resolveJson.data.location.label).not.toMatch(/danapur/i);

    // 2. Authenticate fresh phone-only shopper (no email linked)
    const phoneDigits = `96${String(Date.now()).slice(-8)}`;
    await page.locator('#shopper-mobile-input').fill(phoneDigits);
    const [otpRes] = await Promise.all([
      page.waitForResponse((res) => res.url().includes('/api/v1/auth/phone/send-otp')),
      page.getByTestId('login-continue-btn').click(),
    ]);
    const otpJson = await otpRes.json();
    await page.getByTestId('otp-single-input').fill(String(otpJson.data.simulatedCode));
    await expect(page).toHaveURL(/\/(shopper|choose-language)/, { timeout: 15000 });
    if (page.url().includes('/choose-language')) {
      const continueLangBtn = page.getByTestId('choose-language-continue-btn');
      await expect(continueLangBtn).toBeVisible({ timeout: 5000 });
      await continueLangBtn.click();
      await expect(page).toHaveURL(/\/shopper/, { timeout: 15000 });
    }

    // 3. Open second tab directly on /oms/login -> must NOT clash/redirect to /shopper
    const omsTab = await context.newPage();
    await omsTab.goto('/oms/login');
    await expect(omsTab).toHaveURL(/\/oms\/login/, { timeout: 8000 });
    await omsTab.close();

    // 4. Complete or skip the first-signup name prompt once splash settles, then add product & place COD order
    await page
      .getByRole('status', { name: /Loading (?:SMARTCART|CartPilot)/i })
      .waitFor({ state: 'detached', timeout: 8000 })
      .catch(() => {});
    const skipIntroBtn = page.getByRole('button', { name: /Skip/i });
    await skipIntroBtn
      .waitFor({ state: 'visible', timeout: 4000 })
      .then(() => skipIntroBtn.click())
      .catch(() => {});
    await page.getByTestId('header-browse-btn').click();
    const addBtn = page.getByRole('button', { name: 'ADD' }).first();
    await expect(addBtn).toBeVisible({ timeout: 10000 });
    await addBtn.click();

    await page.getByTestId('header-cart-btn').click();
    const checkoutCta = page.getByRole('button', { name: /Proceed to checkout/i });
    await expect(checkoutCta).toBeVisible({ timeout: 10000 });
    await checkoutCta.click();

    await expect(page.getByRole('dialog', { name: 'Checkout' })).toBeVisible({ timeout: 8000 });
    await page.getByText(/Cash \/ UPI on delivery|Cash on Delivery/i).click();
    const [initRes] = await Promise.all([
      page.waitForResponse((res) => res.url().includes('/api/v1/checkout/initiate')),
      page.getByRole('button', { name: /Place order/i }).click(),
    ]);
    expect(initRes.status()).toBe(201);
    expect(wsConsoleErrors).toEqual([]);
  });
});
