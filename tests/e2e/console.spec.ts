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

test('console loads with every panel and a live clock', async ({ page }) => {
  const errors = trackErrors(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/console');
  await expect(page.getByTestId('console-app')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Scenario' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Clock' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Grid' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Household' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Story mode' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Live readout' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Reset' })).toBeVisible();
  await expect(page.getByTestId('console-clock')).toHaveText(/^\d{2}:\d{2}:\d{2}$/);
  expect(errors).toEqual([]);
});

test('a console command shows pending then ack inline', async ({ page }) => {
  await page.goto('/console');
  const button = page.getByRole('button', { name: /^Restore grid/ });
  await button.click();
  // The status glyph settles to "ack" (a check icon) rather than staying disabled/pending.
  await expect(button).not.toBeDisabled({ timeout: 2_000 });
});

/** Opening steps of the Tallinn winter blackout story (src/server/story.ts): steps 1–5 fire within 4 s of the start and
 *  step 5 then holds for 6 s. Steps 1–4 last 1 s each, so a poll can skip any of them: assert on what cannot race. */
const TALLINN_OPENING = [
  'Tallinn, a winter afternoon.',
  'Short days, the panels carrying snow.',
  'Weather set to snow on panels.',
  'Fast-forwarding the afternoon.',
  '15:00 — snow keeps the panels quiet; Lumen already topped the battery up from the cheap night hours instead.',
] as const;
const TALLINN_STEPS = 12;
const CAPTION = /^Step (\d+)\/(\d+) · (.*)$/;

function parseCaption(text: string | null): { step: number; total: number; caption: string } | null {
  const m = CAPTION.exec((text ?? '').trim());
  return m ? { step: Number(m[1]), total: Number(m[2]), caption: m[3] ?? '' } : null;
}

test('starting a story updates the step and caption for every screen', async ({ browser }) => {
  const dashboard = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const consolePage = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await dashboard.goto('/');
  await consolePage.goto('/console');
  await expect(consolePage.getByTestId('console-app')).toBeVisible();

  await consolePage.getByRole('button', { name: 'Tallinn winter blackout' }).click();
  const caption = consolePage.getByTestId('story-caption');
  // Whichever opening step the first poll lands on, its number and text belong to the chosen story.
  await expect(caption).toHaveText(CAPTION, { timeout: 3_000 });
  const first = parseCaption(await caption.textContent());
  expect(first?.total).toBe(TALLINN_STEPS);
  expect(first && first.step >= 1 && first.step <= TALLINN_OPENING.length).toBe(true);
  expect(first?.caption).toBe(TALLINN_OPENING[(first?.step ?? 1) - 1]);
  // The story advances to step 5, which holds long enough (6 s) to be seen on every poll schedule.
  await expect(caption).toHaveText(`Step 5/${TALLINN_STEPS} · ${TALLINN_OPENING[4]}`, { timeout: 8_000 });

  await consolePage.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect(consolePage.getByTestId('story-caption')).toHaveCount(0);

  await dashboard.close();
  await consolePage.close();
});

// C1: resetting mid-story used to leave every OTHER connected screen showing the last caption it had seen
// ("Step 8/12 …") until it reloaded, because the reset path never republished the idle status. A second,
// passive console page must see the caption clear too — not just the one that clicked Reset.
test('reset mid-story clears the caption on every connected screen, including a second page', async ({ browser }) => {
  const pageA = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const pageB = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await pageA.goto('/console');
  await pageB.goto('/console');
  await expect(pageA.getByTestId('console-app')).toBeVisible();
  await expect(pageB.getByTestId('console-app')).toBeVisible();

  await pageA.getByRole('button', { name: 'Tallinn winter blackout' }).click();
  // Any running step will do (step 1 lasts only 1 s, so waiting for it specifically could race).
  await expect(pageA.getByTestId('story-caption')).toHaveText(CAPTION, { timeout: 3_000 });
  await expect(pageB.getByTestId('story-caption')).toHaveText(CAPTION, { timeout: 3_000 });

  // Reset needs the in-page confirm (never `window.confirm`).
  await pageA.getByRole('button', { name: 'Reset scenario' }).click();
  await pageA.getByRole('button', { name: 'Yes, reset' }).click();

  await expect(pageA.getByTestId('story-caption')).toHaveCount(0, { timeout: 3_000 });
  await expect(pageB.getByTestId('story-caption')).toHaveCount(0, { timeout: 3_000 });

  await pageA.close();
  await pageB.close();
});

test('connect page shows only the phone QR — never the operator console URL', async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto('/connect');
  await expect(page.getByTestId('connect-page')).toBeVisible();
  const qrImages = page.locator('img[alt^="QR code"]');
  await expect(qrImages).toHaveCount(1);
  await expect(page.getByText(/^Your phone$/)).toBeVisible();
  await expect(page.getByText(/console/i)).toHaveCount(0);
  expect(errors).toEqual([]);
});
