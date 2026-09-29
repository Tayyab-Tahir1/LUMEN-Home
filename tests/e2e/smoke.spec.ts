import { expect, test, type Page } from '@playwright/test';

/** Collects console errors and uncaught exceptions for the page's lifetime. */
function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(err.message));
  return errors;
}

test('dashboard loads with the mark and a live clock', async ({ page }) => {
  const errors = trackErrors(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await expect(page.getByTestId('desktop-app')).toBeVisible();
  await expect(page.getByTestId('lumen-mark').first()).toBeVisible();
  const clock = page.getByTestId('live-clock');
  await expect(clock).toHaveText(/^\d{2}:\d{2}$/);
  const first = await clock.textContent();
  await expect(clock).not.toHaveText(first ?? '', { timeout: 5_000 });
  expect(errors).toEqual([]);
});

test('console "4 h" outage puts the dashboard in island mode within 2 s', async ({ browser }) => {
  const dashboard = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const consolePage = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [...trackErrors(dashboard)];
  const consoleErrors = trackErrors(consolePage);
  await dashboard.goto('/');
  await expect(dashboard.getByTestId('grid-badge')).toHaveText(/Grid-connected|Grid restored/);
  await consolePage.goto('/console');
  await expect(consolePage.getByTestId('console-app')).toBeVisible();
  // E1: the S1 placeholder's single "Outage 4 h" button is gone — S4's console has an Outage row (now/at day/at
  // night toggles + duration buttons) and a separate storm row that also has its own "4 h" button, so the smoke
  // test targets the dedicated data-testid on GridPanel.tsx instead of button text.
  await consolePage.getByTestId('outage-4h').click();
  await expect(dashboard.getByTestId('grid-badge')).toHaveText(/Island mode/, { timeout: 2_000 });
  await consolePage.getByTestId('restore-grid').click();
  await expect(dashboard.getByTestId('grid-badge')).toHaveText(/Grid restored|Grid-connected/, { timeout: 2_000 });
  expect([...errors, ...consoleErrors]).toEqual([]);
  await dashboard.close();
  await consolePage.close();
});

test('phone layout renders at 390×844 without horizontal scroll', async ({ page }) => {
  const errors = trackErrors(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page).toHaveURL(/\/m$/);
  await expect(page.getByTestId('mobile-app')).toBeVisible();
  await expect(page.getByTestId('live-clock')).toHaveText(/^\d{2}:\d{2}$/);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});

test('connect page shows the reachable addresses', async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto('/connect');
  await expect(page.getByTestId('connect-page')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Scan to open Lumen Home');
  expect(errors).toEqual([]);
});
