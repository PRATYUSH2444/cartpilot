import { Page, expect } from '@playwright/test';

/**
 * Authenticates a fresh shopper session via the single-screen Mobile + 6-digit OTP flow
 * and navigates cleanly to /shopper, dismissing optional first-run overlays.
 */
export async function loginAsShopper(page: Page): Promise<void> {
  await page.goto('/login');
  await expect(page).toHaveTitle(/SMARTCART|CartPilot/i);

  const phoneInput = page.getByPlaceholder('Enter 10-digit mobile number');
  await expect(phoneInput).toBeVisible({ timeout: 10000 });

  const uniqueSuffix = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  const mobileDigits = `98${uniqueSuffix.slice(-8)}`;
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

  const code = String(otpJson.data.simulatedCode || '');
  expect(code).toMatch(/^\d{6}$/);

  const singleOtpInput = page.getByTestId('otp-single-input');
  if ((await singleOtpInput.count()) > 0) {
    await expect(singleOtpInput).toBeVisible();
    await page.waitForTimeout(100);
    await singleOtpInput.fill(code);
  } else {
    const otpInputs = page.locator('input[aria-label^="OTP digit"]');
    await expect(otpInputs).toHaveCount(6);
    await page.waitForTimeout(100);
    await otpInputs.nth(0).fill(code);
  }
  await expect(page).toHaveURL(/\/(shopper|choose-language)/, { timeout: 15000 });
  if (page.url().includes('/choose-language')) {
    const continueBtn = page.getByTestId('choose-language-continue-btn');
    await expect(continueBtn).toBeVisible({ timeout: 5000 });
    await continueBtn.click();
    await expect(page).toHaveURL(/\/shopper/, { timeout: 15000 });
  }

  // Wait for / dismiss the splash screen so first-run WelcomeSheet mounts deterministically
  const splash = page.getByRole('status', { name: /Loading (?:SMARTCART|CartPilot)/i });
  try {
    await splash.waitFor({ state: 'visible', timeout: 1500 });
    await splash.click({ force: true }).catch(() => {});
  } catch {
    // Splash already completed
  }
  await splash.waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});

  // Dismiss first-time WelcomeSheet carousel
  const skipIntroBtn = page.getByRole('button', { name: /Skip introduction/i });
  try {
    await skipIntroBtn.waitFor({ state: 'visible', timeout: 5000 });
    await skipIntroBtn.click();
    await expect(skipIntroBtn).not.toBeVisible({ timeout: 3000 });
  } catch {
    // Welcome modal already dismissed
  }

  // Dismiss GuidedTour overlay that opens 200ms after WelcomeSheet
  const skipTourBtn = page.getByRole('button', { name: /Skip tour/i });
  try {
    await skipTourBtn.waitFor({ state: 'visible', timeout: 3000 });
    await skipTourBtn.click();
    await expect(skipTourBtn).not.toBeVisible({ timeout: 3000 });
  } catch {
    // Guided tour already dismissed
  }
}
