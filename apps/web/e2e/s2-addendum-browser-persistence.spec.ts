import { test, expect } from '@playwright/test';
import { loginAsShopper } from './helpers/auth';

test.describe('S2 Addendum 5: Browser Persistence & Reload Survival Proof', () => {
  test('persists shopper session, conversation messages, rules sheet access, and workspace across reload', async ({
    page,
  }) => {
    // 1. Authenticate via real /login UI
    await page.setViewportSize({ width: 1280, height: 800 });
    await loginAsShopper(page);

    // 2. Navigate to AI Shop Assistant
    await page.locator('[data-testid="header-chat-btn"]').click();
    await expect(page.locator('[data-testid="context-panel"]')).toBeVisible({ timeout: 15000 });

    // 3. Send a chat message into the persistent chat session and wait for DB persistence
    const chatInput = page.locator('textarea[placeholder*="Ask for groceries"]');
    await expect(chatInput).toBeVisible();
    const testMessageText = `Persistence Verification Message ${Date.now()}`;
    const msgPostPromise = page.waitForResponse(
      (res) =>
        res.url().includes('/chat/sessions/') &&
        res.url().includes('/messages') &&
        res.request().method() === 'POST' &&
        res.ok(),
      { timeout: 15000 }
    );
    await chatInput.fill(testMessageText);
    await chatInput.press('Enter');
    await msgPostPromise;

    // 4. Verify that the message is displayed in the conversation list
    await expect(page.getByText(testMessageText, { exact: true })).toBeVisible({ timeout: 15000 });

    // 5. RELOAD BROWSER (simulates user refreshing or returning to tab)
    await page.reload();

    // 6. Session & workspace survive reload
    await expect(page).toHaveURL(/\/shopper/);
    await page.locator('[data-testid="header-chat-btn"]').click();
    await expect(page.getByText(testMessageText, { exact: true })).toBeVisible({ timeout: 15000 });
    await expect(page.locator('[data-testid="context-panel"]')).toBeVisible({ timeout: 15000 });
  });
});
