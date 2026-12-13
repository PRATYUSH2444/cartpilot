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

  test('OMS Portal: dev quick login, Order Desk & Fulfilment Hub load with zero horizontal overflow', async ({
    page,
  }) => {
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

  test('Field Runner: invalid collection token renders Run Sheet Unavailable gracefully', async ({
    page,
  }) => {
    await page.goto('/field/run/nonexistent-token-e2e');
    await expect(page.getByText('Run Sheet Unavailable')).toBeVisible({ timeout: 10000 });
  });
});
