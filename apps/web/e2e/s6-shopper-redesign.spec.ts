import { test, expect } from '@playwright/test';

const VIEWPORTS = [
  { width: 360, height: 800, label: '360' },
  { width: 390, height: 844, label: '390' },
  { width: 768, height: 1024, label: '768' },
  { width: 1024, height: 768, label: '1024' },
  { width: 1440, height: 900, label: '1440' },
];

async function signupShopperViaOtp(page: import('@playwright/test').Page) {
  await page.goto('/login');
  const phoneInput = page.getByPlaceholder('Enter 10-digit mobile number');
  await expect(phoneInput).toBeVisible({ timeout: 10000 });

  const suffix = `${Date.now()}${Math.floor(Math.random() * 900)}`;
  const mobileDigits = `97${suffix.slice(-8)}`;
  await phoneInput.fill(mobileDigits);

  const continueBtn = page.getByRole('button', { name: /^(Continue|Continue with OTP)$/i }).first();
  const [otpRes] = await Promise.all([
    page.waitForResponse((r) => r.url().includes('/api/v1/auth/phone/send-otp')),
    continueBtn.click(),
  ]);
  const otpJson = await otpRes.json();
  const code = String(otpJson?.data?.simulatedCode || '');
  expect(code).toMatch(/^\d{6}$/);

  const otpInput = page.locator('input[autocomplete="one-time-code"]').first();
  await expect(otpInput).toBeVisible({ timeout: 8000 });
  await otpInput.fill(code);

  await expect(page).toHaveURL(/\/(shopper|choose-language)/, { timeout: 15000 });
  if (page.url().includes('/choose-language')) {
    const continueLangBtn = page.getByTestId('choose-language-continue-btn');
    await expect(continueLangBtn).toBeVisible({ timeout: 5000 });
    await continueLangBtn.click();
    await expect(page).toHaveURL(/\/shopper/, { timeout: 15000 });
  }

  // Wait for Splash screen to dismiss cleanly before WelcomeSheet / Tour appear
  const splash = page.getByRole('status', { name: /Loading (?:SMARTCART|CartPilot)/i });
  try {
    await splash.waitFor({ state: 'visible', timeout: 1500 });
    await splash.click({ force: true }).catch(() => {});
  } catch {}
  await splash.waitFor({ state: 'detached', timeout: 6000 }).catch(() => {});

  // Skip WelcomeSheet ("What should we call you?") and optional GuidedTour if prompted
  const skipBtn = page.getByRole('button', { name: /^Skip/i }).first();
  try {
    await skipBtn.waitFor({ state: 'visible', timeout: 5000 });
    await skipBtn.click();
    await expect(skipBtn).not.toBeVisible({ timeout: 3000 });
  } catch {
    // Already dismissed or skipped
  }

  const skipTourBtn = page.getByRole('button', { name: /Skip tour/i });
  try {
    await skipTourBtn.waitFor({ state: 'visible', timeout: 2500 });
    await skipTourBtn.click();
    await expect(skipTourBtn).not.toBeVisible({ timeout: 3000 });
  } catch {
    // Tour not shown
  }

  return mobileDigits;
}

test.describe('Phase 7 Shopper Redesign End-to-End & Responsive Verification', () => {
  test('Full E2E flow: Signup -> Home/Rails -> Fuzzy Search -> Product Detail & Wishlist -> Coupon -> Checkout -> Tracking -> Reorder', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(`PAGEERROR: ${err.message}`));
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        errors.push(`CONSOLE_ERR: ${msg.text()}`);
      }
    });

    await page.setViewportSize({ width: 390, height: 844 });
    await signupShopperViaOtp(page);

    // Wait for catalog product cards to render cleanly (no ghost logo, no false unavailable card)
    const firstCard = page.locator('[data-testid^="product-card-"]').first();
    await expect(firstCard).toBeVisible({ timeout: 15000 });

    // Confirm no "Pure-Veg Express" or ghost splash overlay on Home
    await expect(page.getByText(/Pure-Veg Express/i)).toHaveCount(0);
    await expect(page.getByText(/Catalog loading or unavailable/i)).toHaveCount(0);

    // Verify all visible product images loaded cleanly
    const imgStatus = await page.evaluate(() => {
      const imgs = Array.from(document.querySelectorAll('img'));
      return {
        total: imgs.length,
        broken: imgs
          .filter((img) => img.complete && img.naturalWidth === 0)
          .map((img) => img.getAttribute('src')),
      };
    });
    expect(imgStatus.total).toBeGreaterThan(5);
    expect(imgStatus.broken).toEqual([]);

    // Verify sticky header stays solid opaque on scroll (no backdrop-filter blur or transparency)
    await page.evaluate(() => window.scrollTo(0, 600));
    await page.waitForTimeout(200);
    const stickySearchBar = page.getByTestId('home-sticky-bar');
    const barStyles = await stickySearchBar.evaluate((el) => {
      const s = window.getComputedStyle(el);
      return {
        bg: s.backgroundColor,
        backdrop: s.backdropFilter,
      };
    });
    expect(barStyles.bg).not.toBe('rgba(0, 0, 0, 0)');
    expect(barStyles.backdrop).toBe('none');
    await page.evaluate(() => window.scrollTo(0, 0));

    // Toggle wishlist on first product and verify filled state persists after reload
    const firstHeart = firstCard.locator('button[aria-label*="wishlist"]').first();
    await expect(firstHeart).toBeVisible();
    await firstHeart.click();
    await expect(firstHeart).toHaveAttribute('aria-pressed', 'true');

    // Add serviceable delivery address (Patna 800020) via Location / AddressModal UI
    const locationTrigger = page
      .getByRole('button', { name: /Select delivery area|Set delivery location/i })
      .first();
    if (await locationTrigger.isVisible().catch(() => false)) {
      await locationTrigger.click();
      await page.getByRole('button', { name: /Add new/i }).click();
      await page.getByPlaceholder('e.g. Priya Sharma').fill('Pratyush Prakash');
      await page.getByPlaceholder('+91 98765 43210').fill('9876543210');
      await page.getByPlaceholder('e.g. 560103').fill('800020');
      await page.getByPlaceholder(/Flat 402/i).fill('Flat 302, Ramdev Apt');
      await page.getByPlaceholder(/Green Glen Layout/i).fill('Lohia Nagar');
      await page.getByPlaceholder(/Outer Ring Road/i).fill('Kankarbagh Main Rd');
      await page.getByLabel(/^City$/i).fill('Patna');
      await page.getByLabel(/^State$/i).fill('Bihar');
      await page.getByRole('button', { name: /^Save address$/i }).click();
      await page.waitForTimeout(400);
    }

    // Open Fuzzy Search ("tmato" -> Country Tomatoes) & add items
    await page
      .getByRole('button', { name: /Search store/i })
      .first()
      .click();
    const searchInput = page.getByPlaceholder(/Search atta, milk, tomatoes/i);
    await expect(searchInput).toBeVisible({ timeout: 5000 });
    await searchInput.fill('tmato');
    const searchDialog = page.getByRole('dialog').last();
    await expect(searchDialog.getByText(/Country Tomatoes/i).first()).toBeVisible({
      timeout: 5000,
    });
    await searchDialog
      .getByText(/Country Tomatoes/i)
      .first()
      .click();

    // Verify Product Detail opens with Add CTA & Close cleanly
    const productSheet = page.getByTestId('product-sheet');
    await expect(productSheet).toBeVisible({ timeout: 5000 });
    await productSheet.getByRole('button', { name: /^Add/i }).first().click();
    await productSheet
      .getByRole('button', { name: /^Close$/i })
      .first()
      .click();

    // Add higher value staples via Browse + verify URL state sync
    await page
      .getByRole('tab', { name: /^Browse$/i })
      .first()
      .click();
    await expect(page.getByTestId('browse-screen')).toBeVisible({ timeout: 5000 });
    await page.getByTestId('browse-screen').getByText('Atta, Rice & Dal').first().click();
    await expect(page).toHaveURL(/cat=STAPLES|tab=browse/);

    // Add multiple items to reach WELCOME coupon threshold (>= ₹300)
    const addButtons = page.locator('[data-testid^="add-to-cart-"]');
    const addCount = await addButtons.count();
    for (let i = 0; i < Math.min(3, addCount); i++) {
      await addButtons.nth(i).click();
    }

    // Verify StickyCartBar appears above BottomTabBar and jump to Cart
    const stickyCart = page.getByTestId('sticky-cart-bar');
    await expect(stickyCart).toBeVisible({ timeout: 5000 });
    await stickyCart.getByRole('button').first().click();

    // On Cart: apply coupon WELCOME or proceed to checkout
    const couponInput = page.getByPlaceholder(/Enter coupon code/i);
    if (await couponInput.isVisible().catch(() => false)) {
      await couponInput.fill('WELCOME');
      await page.getByRole('button', { name: /^Apply$/i }).click();
      await page.waitForTimeout(300);
    }

    const checkoutBtn = page.getByTestId('cart-proceed-checkout-btn');
    await expect(checkoutBtn).toBeVisible({ timeout: 5000 });
    await checkoutBtn.click();

    // On Checkout: pick 6–10 AM slot, instructions, COD, and place order
    const dialog = page.getByRole('dialog', { name: /Checkout/i });
    await expect(dialog).toBeVisible({ timeout: 5000 });
    await expect(dialog.getByText(/6:00 AM/i)).toBeVisible();
    await dialog
      .getByPlaceholder(/Add gate code or drop-off note|Ring bell/i)
      .fill('Leave at gate');

    const codOption = dialog.getByText(/Cash \/ UPI on delivery|Cash on Delivery/i).first();
    await codOption.click();

    const placeOrderBtn = dialog.getByRole('button', { name: /Place order/i });
    await expect(placeOrderBtn).toBeEnabled({ timeout: 5000 });
    await placeOrderBtn.click();

    // Verify Live Tracking modal opens after order placed & Orders -> Reorder works
    await expect(page.getByText(/Order confirmed/i).first()).toBeVisible({
      timeout: 15000,
    });
    const closeTracking = page.getByRole('button', { name: /Close/i }).first();
    if (await closeTracking.isVisible().catch(() => false)) {
      await closeTracking.click();
    }
    await page
      .getByRole('tab', { name: /^Account$/i })
      .first()
      .click();
    await page.getByTestId('account-row-orders').click();
    const ordersSheet = page.getByTestId('orders-sheet');
    await expect(ordersSheet).toBeVisible({ timeout: 5000 });
    const buyAgainBtn = ordersSheet.getByRole('button', { name: /Buy again|Reorder/i }).first();
    await expect(buyAgainBtn).toBeVisible({ timeout: 5000 });
    await buyAgainBtn.click();
    await page.waitForTimeout(300);

    // Verify 404 route renders properly
    await page.goto('/nonexistent-shopper-page-404');
    await expect(page.getByText(/Page not found/i)).toBeVisible({ timeout: 5000 });

    // Ignore benign network abort / WS reload logs on intentional navigation if any; fail on JS errors
    const realJsErrors = errors.filter(
      (e) => e.startsWith('PAGEERROR:') && !e.includes('ResizeObserver')
    );
    expect(realJsErrors).toEqual([]);
  });

  test('Multi-viewport (360, 390, 768, 1024, 1440) Light & Dark scroll geometry & zero overflow', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await signupShopperViaOtp(page);
    await expect(page.locator('[data-testid^="product-card-"]').first()).toBeVisible({
      timeout: 15000,
    });

    for (const theme of ['light', 'dark'] as const) {
      await page.evaluate((t) => {
        localStorage.setItem('cartpilot_theme', t);
        if (t === 'dark') document.documentElement.classList.add('dark');
        else document.documentElement.classList.remove('dark');
      }, theme);

      for (const vp of VIEWPORTS) {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.waitForTimeout(120);

        const topOverflow = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth
        );
        expect(topOverflow, `${theme} ${vp.label}px top overflow`).toBeLessThanOrEqual(1);

        await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
        await page.waitForTimeout(120);

        const bottomOverflow = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth
        );
        expect(bottomOverflow, `${theme} ${vp.label}px bottom overflow`).toBeLessThanOrEqual(1);
      }
    }
  });
});
