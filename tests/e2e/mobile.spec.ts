import { expect, test, type Page } from '@playwright/test';

const PHONES = [
  { width: 390, height: 844 },
  { width: 393, height: 852 },
] as const;

/** Horizontal overflow of the document and of the page scroller (`<main>` scrolls, not the document). */
async function pageOverflow(page: Page): Promise<{ doc: number; main: number }> {
  return page.evaluate(() => {
    const main = document.querySelector('main.mobile-page');
    return {
      doc: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
      main: main ? Math.max(0, main.scrollWidth - main.clientWidth) : -1,
    };
  });
}

/** Collects console errors and uncaught exceptions for the page's lifetime. */
function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(err.message));
  return errors;
}

for (const PHONE of PHONES) {
  test.describe(`phone app at ${PHONE.width}×${PHONE.height}`, () => {
    test.use({ viewport: PHONE });

    test('every tab renders without console errors', async ({ page }) => {
      const errors = trackErrors(page);
      await page.goto('/m');
      await expect(page.getByTestId('mobile-app')).toBeVisible();
      await expect(page.getByTestId('live-clock')).toHaveText(/^\d{2}:\d{2}$/);
      await expect(page.getByTestId('tab-home-content')).toBeVisible();

      const tabs: Array<[name: string, content: string]> = [
        ['energy', 'tab-energy-content'],
        ['bill', 'tab-bill-content'],
        ['backup', 'tab-backup-content'],
      ];
      for (const [name, content] of tabs) {
        await page.getByTestId(`tab-${name}`).click();
        await expect(page.getByTestId(content)).toBeVisible();
        expect(await pageOverflow(page), name).toEqual({ doc: 0, main: 0 });
      }
      await page.getByTestId('tab-home').click();
      await expect(page.getByTestId('tab-home-content')).toBeVisible();
      expect(await pageOverflow(page)).toEqual({ doc: 0, main: 0 });
      await page.getByTestId('tab-ask').click();
      const assistant = page.getByTestId('assistant-drawer');
      await expect(assistant).toBeVisible();
      // Ask is a full-screen overlay (brand requirement) — it covers the tab bar on purpose, so going back to
      // Home uses the drawer's own close control, not a tap on the (now-covered) tab bar.
      await assistant.getByRole('button', { name: 'Close' }).click();
      await expect(page.getByTestId('tab-home-content')).toBeVisible();

      expect(await pageOverflow(page)).toEqual({ doc: 0, main: 0 });
      expect(errors).toEqual([]);
    });

    test('tapping the battery chip opens its bottom sheet', async ({ page }) => {
      const errors = trackErrors(page);
      await page.goto('/m');
      await page.getByTestId('flow-node-battery').click();
      const drawer = page.getByTestId('drawer-battery');
      await expect(drawer).toBeVisible();
      await expect(drawer.getByRole('heading', { name: 'Battery' })).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(drawer).toBeHidden();
      expect(errors).toEqual([]);
    });

    test('swiping the sheet down by its header dismisses it', async ({ page }) => {
      const errors = trackErrors(page);
      await page.goto('/m');
      await page.getByTestId('flow-node-pv').click();
      const drawer = page.getByTestId('drawer-pv');
      await expect(drawer).toBeVisible();
      // Let the slide-up entrance finish, or the header is measured mid-flight below the screen.
      await expect.poll(() => drawer.evaluate((el) => el.getAnimations().length)).toBe(0);
      const header = drawer.locator('header').first();
      const box = await header.boundingBox();
      if (!box) throw new Error('sheet header has no box');
      const x = box.x + box.width / 3;
      const y = box.y + 16;
      await page.mouse.move(x, y);
      await page.mouse.down();
      for (let step = 1; step <= 8; step++) await page.mouse.move(x, y + step * 30);
      await page.mouse.up();
      await expect(drawer).toBeHidden();
      expect(errors).toEqual([]);
    });

    test('an outage sent from the console switches the phone to island mode within 2 s', async ({ browser }) => {
      const phone = await browser.newPage({ viewport: PHONE });
      const consolePage = await browser.newPage({ viewport: { width: 1280, height: 800 } });
      const phoneErrors = trackErrors(phone);
      const consoleErrors = trackErrors(consolePage);
      await phone.goto('/m');
      await expect(phone.getByTestId('grid-badge')).toHaveText(/Grid-connected|Grid restored/);
      await consolePage.goto('/console');
      await expect(consolePage.getByTestId('console-app')).toBeVisible();
      await consolePage.getByTestId('outage-4h').click();
      await expect(phone.getByTestId('grid-badge')).toHaveText(/Island mode/, { timeout: 2_000 });
      await expect(phone.getByTestId('mobile-alert')).toHaveAttribute('data-tone', 'crit');
      await expect(phone.getByTestId('flow-node-grid')).toHaveAttribute('aria-label', 'Grid down', { timeout: 2_000 });
      // The outage shows through the badge, alert, chip and backup tag; the sky stays the real one (no navy skin).
      await expect(phone.getByTestId('house-backup-tag')).toBeVisible();
      await expect(phone.getByTestId('home-house')).toHaveClass(/is-backup/);
      await expect(phone.getByTestId('ambient-sky')).not.toHaveAttribute('data-sky', 'island');
      await expect(phone.getByTestId('ambient-sky')).not.toHaveClass(/skin-island/);
      await consolePage.getByTestId('restore-grid').click();
      await expect(phone.getByTestId('grid-badge')).toHaveText(/Grid restored|Grid-connected/, { timeout: 2_000 });
      await expect(phone.getByTestId('house-backup-tag')).toBeHidden();
      expect(phoneErrors).toEqual([]);
      expect(consoleErrors).toEqual([]);
      await phone.close();
      await consolePage.close();
    });
  });
}

test.describe('phone app on a 360 px touch phone', () => {
  test.use({ viewport: { width: 360, height: 800 }, hasTouch: true, isMobile: true });

  test('a four-character chip value and the longest state word fit their chip', async ({ page }) => {
    await page.goto('/m');
    await expect(page.getByTestId('flow-node-home')).toBeVisible();
    for (const name of ['energy', 'bill', 'backup', 'home']) {
      await page.getByTestId(`tab-${name}`).tap();
      expect(await pageOverflow(page), name).toEqual({ doc: 0, main: 0 });
    }
    // Widest real readouts: a 4-character kW value and "powering home" (V2H). Measured in the same task as the
    // write, so a live snapshot cannot re-render the text in between.
    const clipped = await page.evaluate(() => {
      const out: string[] = [];
      for (const chip of document.querySelectorAll<HTMLElement>('[data-testid^="flow-node-"]')) {
        const value = chip.querySelector<HTMLElement>('.house-chip-value');
        const sub = chip.querySelector<HTMLElement>('.house-chip-sub');
        if (value?.firstChild) value.firstChild.textContent = '10.4';
        if (sub) sub.textContent = 'powering home';
        for (const row of [value, sub]) {
          if (row && row.scrollWidth > row.clientWidth) out.push(`${chip.dataset.testid}: ${row.textContent}`);
        }
      }
      return out;
    });
    expect(clipped).toEqual([]);
  });

  test('tapping a chip and closing its sheet leaves no focus ring behind', async ({ page }) => {
    await page.goto('/m');
    const chip = page.getByTestId('flow-node-battery');
    await chip.tap();
    const drawer = page.getByTestId('drawer-battery');
    await expect(drawer).toBeVisible();
    await page.touchscreen.tap(180, 20); // the scrim above the sheet
    await expect(drawer).toBeHidden();
    const ring = await chip.evaluate((el) => el.matches(':focus-visible') || getComputedStyle(el).outlineStyle !== 'none');
    expect(ring).toBe(false);
  });
});

test.describe('phone app in a wide desktop tab', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('caps the layout at a centred phone-width column', async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto('/m');
    await expect(page.getByTestId('flow-node-home')).toBeVisible();
    const boxes = await page.evaluate(() => {
      const box = (sel: string) => {
        const r = document.querySelector(sel)!.getBoundingClientRect();
        return { left: r.left, right: r.right, width: r.width };
      };
      return { app: box('[data-testid="mobile-app"]'), house: box('[data-testid="home-house"]'), tabbar: box('.mobile-tabbar') };
    });
    for (const [name, b] of Object.entries(boxes)) {
      expect(b.width, name).toBeLessThanOrEqual(480);
      expect(Math.abs(b.left - (1440 - b.right)), `${name} centred`).toBeLessThanOrEqual(1);
    }
    expect(boxes.house.width).toBeGreaterThan(400);
    await page.getByTestId('flow-node-battery').click();
    const sheet = page.getByTestId('drawer-battery');
    await expect(sheet).toBeVisible();
    await expect.poll(() => sheet.evaluate((el) => el.getAnimations().length)).toBe(0);
    const s = await sheet.boundingBox();
    expect(s!.width).toBeLessThanOrEqual(480);
    expect(Math.abs(s!.x - (1440 - s!.x - s!.width))).toBeLessThanOrEqual(1);
    expect(await pageOverflow(page)).toEqual({ doc: 0, main: 0 });
    expect(errors).toEqual([]);
  });
});
