import { Page, expect } from '@playwright/test';

/**
 * Authenticates a fresh shopper session via the current LoginPage ("New User" flow)
 * and navigates cleanly to /shopper, verifying zero reliance on legacy seeded demo credentials.
 */
export async function loginAsShopper(page: Page): Promise<void> {
  await page.goto('/login');
  await expect(page).toHaveTitle(/CartPilot/i);

  // Switch to the inline Shopper Registration tab ("New User")
  await page.getByRole('button', { name: /New User/i }).click();

  const uniqueSuffix = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  const email = `e2e.shopper.${uniqueSuffix}@cartpilot.test`;

  await page.getByPlaceholder('Enter your full name').fill('E2E Shopper');
  await page.getByPlaceholder('you@example.com').fill(email);
  await page.getByPlaceholder('10 digits').fill(`98${uniqueSuffix.slice(-8)}`);
  await page.getByPlaceholder('Min 8 chars').fill('ShopperE2E!123');

  await page.getByRole('button', { name: /Create Shopper Account/i }).click();
  await expect(page).toHaveURL(/\/shopper/, { timeout: 15000 });

  // Wait for / dismiss the splash screen so first-run WelcomeSheet mounts deterministically
  const splash = page.getByRole('status', { name: /Loading CartPilot/i });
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
