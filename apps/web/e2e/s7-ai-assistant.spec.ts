import { test, expect } from '@playwright/test';

async function signupShopperViaOtp(page: import('@playwright/test').Page) {
  await page.goto('/login');
  const phoneInput = page.getByPlaceholder('Enter 10-digit mobile number');
  await expect(phoneInput).toBeVisible({ timeout: 10000 });

  const suffix = `${Date.now()}${Math.floor(Math.random() * 900)}`;
  const mobileDigits = `96${suffix.slice(-8)}`;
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

  const skipBtn = page.getByRole('button', { name: /^Skip/i }).first();
  try {
    await skipBtn.waitFor({ state: 'visible', timeout: 2500 });
    await skipBtn.click();
  } catch {
    // Welcome sheet already skipped or not shown
  }
}

test.describe('Phase 6 — Grounded AI Shopping Assistant End-to-End Flow', () => {
  test('Cook Paneer Bhurji -> Servings Recalculate -> Add to Cart + Undo -> Out-of-scope block -> Clear chat', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 844 });
    await signupShopperViaOtp(page);

    // Switch to AI Assistant tab
    const aiBtn = page.getByTestId('header-chat-btn');
    await expect(aiBtn).toBeVisible({ timeout: 10000 });
    await aiBtn.click();

    const composer = page.getByPlaceholder(/Ask for (?:any dish|groceries)/i);
    await expect(composer).toBeVisible({ timeout: 8000 });

    // 1. Out-of-scope question must be politely bounded without leaking open-ended prose
    await composer.fill('Who is the President of India?');
    await page.getByRole('button', { name: /Send message/i }).click();
    await expect(
      page.getByText('I can help you shop. Tell me a dish or what you need.').first()
    ).toBeVisible({ timeout: 10000 });

    // 2. Dish query ("Let's cook paneer bhurji for 4") resolves grounded ItemsCard
    await composer.fill("Let's cook paneer bhurji for 4");
    await page.getByRole('button', { name: /Send message/i }).click();

    await expect(page.getByRole('heading', { name: /Paneer Bhurji/i }).first()).toBeVisible({
      timeout: 12000,
    });

    // Toggle pantry staples and wait for recalculate API response
    const pantryCheckbox = page.getByRole('checkbox', { name: /Include pantry staples/i }).first();
    await expect(pantryCheckbox).toBeVisible({ timeout: 5000 });
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/recalculate') && r.status() === 200),
      pantryCheckbox.click(),
    ]);

    // 3. Add selected items to cart via server add-to-cart and trigger Undo toast
    const addBulkBtn = page
      .getByRole('button', { name: /Add (?:Selected Items )?to Cart|Add to cart/i })
      .first();
    await expect(addBulkBtn).toBeEnabled({ timeout: 5000 });
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/add-to-cart') && r.status() === 200),
      addBulkBtn.click(),
    ]);

    // Verify Undo toast appears and works cleanly
    const undoBtn = page.getByRole('button', { name: /^Undo$/i }).first();
    await expect(undoBtn).toBeVisible({ timeout: 8000 });
    await undoBtn.click();
    await expect(page.getByText(/Cart restored/i).first()).toBeVisible({ timeout: 8000 });

    // 4. Reload page & verify chat card persists live
    await page.reload();
    await page.getByTestId('header-chat-btn').click();
    await expect(page.getByRole('heading', { name: /Paneer Bhurji/i }).first()).toBeVisible({
      timeout: 12000,
    });

    // 5. Clear chat history cleanly
    const clearBtn = page.getByRole('button', { name: /Clear chat/i }).first();
    await expect(clearBtn).toBeVisible({ timeout: 5000 });
    await clearBtn.click();
    const confirmDialog = page.getByRole('alertdialog', { name: /Confirm clear chat/i });
    await expect(confirmDialog).toBeVisible({ timeout: 5000 });
    const confirmClearBtn = confirmDialog.getByRole('button', { name: /Clear chat/i });
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes('/messages') && r.request().method() === 'DELETE'
      ),
      confirmClearBtn.click(),
    ]);
    await expect(
      page.getByText(/How can (?:SMARTCART|CartPilot) help you today/i).first()
    ).toBeVisible({
      timeout: 8000,
    });
  });
});
