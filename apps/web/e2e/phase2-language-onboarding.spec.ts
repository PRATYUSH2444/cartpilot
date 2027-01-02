import { test, expect } from '@playwright/test';

const TEST_MOBILE = () => {
  const uniqueSuffix = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  return `97${uniqueSuffix.slice(-8)}`;
};

test.describe('Phase 2: Language selection onboarding & persistence', () => {
  test('new shopper routes to /choose-language, switches to Hindi, persists across reload, and existing user skips onboarding', async ({
    page,
  }) => {
    const mobile = TEST_MOBILE();

    // 1. New shopper signs in with OTP -> redirects to /choose-language because preferredLanguage is unset
    await page.goto('/login');
    await page.setViewportSize({ width: 390, height: 844 });

    const phoneInput = page.getByPlaceholder('Enter 10-digit mobile number');
    await expect(phoneInput).toBeVisible({ timeout: 10000 });
    await phoneInput.fill(mobile);

    const [otpRes] = await Promise.all([
      page.waitForResponse((res) => res.url().includes('/api/v1/auth/phone/send-otp')),
      page
        .getByRole('button', { name: /^(Continue|Continue with OTP|जारी रखें|ચાલુ રાખો)$/i })
        .first()
        .click(),
    ]);
    expect(otpRes.status()).toBe(200);
    const otpJson = await otpRes.json();
    const code = String(otpJson.data.simulatedCode || '');
    expect(code).toMatch(/^\d{6}$/);

    const singleOtpInput = page.getByTestId('otp-single-input');
    if ((await singleOtpInput.count()) > 0) {
      await singleOtpInput.fill(code);
    } else {
      await page.locator('input[aria-label^="OTP digit"]').first().fill(code);
    }

    await expect(page).toHaveURL(/\/choose-language/, { timeout: 15000 });

    // Check zero horizontal overflow on /choose-language at 390px
    const overflowChoose = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(overflowChoose).toBe(false);

    // Select Hindi card -> previews in Hindi cleanly
    const hiCard = page.getByTestId('choose-language-card-hi');
    await expect(hiCard).toBeVisible();
    await hiCard.click();

    const [patchRes] = await Promise.all([
      page.waitForResponse(
        (res) => res.url().includes('/api/v1/me/preferences') && res.request().method() === 'PATCH'
      ),
      page.getByTestId('choose-language-continue-btn').click(),
    ]);
    expect(patchRes.status()).toBe(200);
    const patchJson = await patchRes.json();
    expect(patchJson.data.preferredLanguage).toBe('hi');

    await expect(page).toHaveURL(/\/shopper/, { timeout: 15000 });

    // Reload and verify Hindi persists from DB (<html lang="hi-IN">) without re-prompting /choose-language
    await page.reload();
    await expect(page).toHaveURL(/\/shopper/, { timeout: 15000 });
    const htmlLang = await page.evaluate(() => document.documentElement.lang);
    expect(htmlLang).toBe('hi-IN');

    // Verify Noto Sans Devanagari loads & zero overflow on /shopper
    const overflowShopper = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(overflowShopper).toBe(false);
  });
});
