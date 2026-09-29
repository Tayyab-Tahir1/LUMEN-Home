import { expect, test, type Page } from '@playwright/test';

function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(err.message));
  return errors;
}

const PAGES = [
  ['home', '/'],
  ['energy', '/energy'],
  ['plan', '/plan'],
  ['bill', '/bill'],
  ['backup', '/backup'],
  ['devices', '/devices'],
] as const;

test.describe('desktop dashboard', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('every page renders without console errors', async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto('/');
    await expect(page.getByTestId('desktop-app')).toBeVisible();
    for (const [name, path] of PAGES) {
      await page.getByTestId(`nav-${name}`).click();
      await expect(page).toHaveURL(new RegExp(`${path === '/' ? '/$' : path}`));
      await expect(page.getByTestId(`page-${name}`)).toBeVisible();
    }
    await expect(page.getByTestId('flow-house')).toHaveCount(0);
    await page.getByTestId('nav-home').click();
    await expect(page.getByTestId('flow-house')).toBeVisible();
    await expect(page.getByTestId('flow-particles')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('clicking the battery in the house opens its drawer', async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto('/');
    await page.getByTestId('house-battery').click();
    const drawer = page.getByTestId('drawer-battery');
    await expect(drawer).toBeVisible();
    await expect(drawer.getByRole('heading', { name: 'Battery' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(drawer).toBeHidden();
    await page.getByTestId('house-ev').focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('drawer-ev')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('the house reads from the back of a room: big icon badges beside their devices, thick cables', async ({ page }) => {
    const errors = trackErrors(page);
    for (const size of [{ width: 1440, height: 900 }, { width: 1024, height: 768 }]) {
      await page.setViewportSize(size);
      await page.goto('/');
      await expect(page.getByTestId('flow-particles')).toBeVisible();
      const report = await page.evaluate(() => {
        const ids = ['pv', 'battery', 'ev', 'grid', 'home'];
        const boxes = ids.map((id) => document.querySelector(`[data-testid="badge-${id}"]`)!.getBoundingClientRect());
        return ids.map((id, k) => {
          const badge = document.querySelector(`[data-testid="badge-${id}"]`)!;
          const b = boxes[k]!;
          const icon = badge.querySelector('svg.lucide')!.getBoundingClientRect();
          const value = parseFloat(getComputedStyle(badge.querySelector('.fh-badge-num, .fh-badge-word')!).fontSize);
          let covers = 0;
          for (let x = b.left + 2; x < b.right - 1; x += 4) {
            for (let y = b.top + 2; y < b.bottom - 1; y += 4) {
              if (document.elementsFromPoint(x, y).some((el) => el.closest(`[data-obj="${id}"]`))) covers += 1;
            }
          }
          const overlaps = boxes.filter((o, j) => j !== k && o.left < b.right && o.right > b.left && o.top < b.bottom && o.bottom > b.top).length;
          return { id, icon: Math.min(icon.width, icon.height), value, covers, overlaps };
        });
      });
      for (const r of report) {
        expect(r.icon, `${r.id} icon`).toBeGreaterThanOrEqual(24);
        expect(r.value, `${r.id} value`).toBeGreaterThanOrEqual(18);
        expect(r.covers, `${r.id} badge covers its own device`).toBe(0);
        expect(r.overlaps, `${r.id} badge overlaps another badge`).toBe(0);
      }
      const conduits = await page.locator('[data-cable]').evaluateAll((els) => els.map((el) => Number(el.getAttribute('stroke-width'))));
      expect(conduits.length).toBeGreaterThanOrEqual(5);
      for (const w of conduits) expect(w).toBeGreaterThanOrEqual(7);
    }
    const battery = page.getByTestId('house-battery');
    await battery.focus();
    const ring = await battery.evaluate((g) => {
      const art = g.querySelector('g')!.getBoundingClientRect();
      const focus = g.querySelector('.fh-focus')!;
      const r = focus.getBoundingClientRect();
      return { visible: getComputedStyle(focus).opacity === '1', contains: r.left <= art.left && r.right >= art.right && r.top <= art.top && r.bottom >= art.bottom };
    });
    expect(ring).toEqual({ visible: true, contains: true });
    expect(errors).toEqual([]);
  });

  test('moving the reserve slider sends a command that the home acknowledges', async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto('/');
    await page.getByTestId('house-battery').click();
    const slider = page.getByTestId('reserve-slider');
    const before = Number(await slider.inputValue());
    await slider.focus();
    await page.keyboard.press(before >= 90 ? 'ArrowLeft' : 'ArrowRight');
    const after = before >= 90 ? before - 5 : before + 5;
    await expect(page.getByTestId('toast').filter({ hasText: `Backup reserve set to ${after}` })).toBeVisible({ timeout: 5_000 });
    await expect(slider).toHaveValue(String(after));
    expect(errors).toEqual([]);
  });

  test('hovering the battery in the house shows an in-app hover card', async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto('/');
    await page.getByTestId('house-battery').hover();
    const card = page.getByTestId('hover-card');
    await expect(card).toBeVisible();
    await expect(card).toContainText('Battery');
    await expect(card).toContainText('Click for details');
    await page.mouse.move(5, 5);
    await expect(card).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('a click that opens a drawer leaves no hover card behind when the drawer closes', async ({ page }) => {
    await page.goto('/');
    await page.getByTestId('house-battery').click();
    await expect(page.getByTestId('drawer-battery')).toBeVisible();
    await page.mouse.move(5, 5);
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('drawer-battery')).toBeHidden();
    await expect(page.getByTestId('hover-card')).toHaveCount(0);
  });

  test('the forecast legend sits below the 24 h chart', async ({ page }) => {
    await page.goto('/');
    const strip = page.getByTestId('day-strip');
    const legend = strip.getByRole('list', { name: 'Legend' });
    await expect(legend).toBeVisible();
    await expect(legend).toContainText('Home use forecast');
    await expect(legend).toContainText('Cheap hours');
    const chart = await strip.getByTestId('day-strip-chart').boundingBox();
    const box = await legend.boundingBox();
    expect(box && chart && box.y >= chart.y + chart.height - 1).toBe(true);
  });

  test('a daytime outage keeps the light sky and theme, with the island signals on top', async ({ browser }) => {
    const home = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const console = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    try {
      await home.goto('/');
      await expect(home.getByTestId('flow-house')).toBeVisible();
      await console.goto('/console');
      await console.getByRole('button', { name: 'at day', exact: true }).click();
      await console.getByTestId('outage-4h').getByRole('button').click();
      await expect(home.getByTestId('desktop-app')).toHaveAttribute('data-home-state', 'island', { timeout: 3_000 });
      await expect(home.getByText('Island mode', { exact: true }).first()).toBeVisible();
      await expect(home.getByTestId('hero-backup-tag')).toBeVisible();
      // "at day" jumps to 10:00, which is dawn light in a winter scenario: any daylight phase, never the night sky.
      await expect(home.getByTestId('ambient-sky')).not.toHaveAttribute('data-sky', 'night');
      const luminance = await home.getByTestId('ambient-sky').evaluate((el) => {
        const lum = (css: string): number => {
          const probe = document.createElement('div');
          probe.style.color = css;
          document.body.append(probe);
          const [r, g, b] = getComputedStyle(probe).color.match(/\d+(\.\d+)?/g)!.map(Number).map((c) => {
            const v = c / 255;
            return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
          });
          probe.remove();
          return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
        };
        const style = getComputedStyle(el);
        return Math.min(lum(style.getPropertyValue('--sky-top')), lum(style.getPropertyValue('--sky-bottom')));
      });
      // The old navy island sky sat near 0.01. A daylight sky of any weather stays light enough to take the dark ink.
      expect(luminance).toBeGreaterThan(0.2);
      await expect(home.getByTestId('ambient-sky')).toHaveCSS('color', 'rgb(29, 26, 23)', { timeout: 2_000 });
      const surface = await home.locator('.lumen-card').first().evaluate((el) => getComputedStyle(el).backgroundColor);
      expect(surface).toBe('rgb(255, 255, 255)');
      await expect(home.getByTestId('flow-house')).not.toHaveAttribute('data-mode', 'night');
    } finally {
      await console.getByTestId('restore-grid').getByRole('button').click();
      await console.getByRole('button', { name: 'now', exact: true }).click();
      await home.close();
      await console.close();
    }
  });

  test('the hero notice opens on an outage, folds into a red pill within 8 s and a click opens it again', async ({ browser }) => {
    const home = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const console = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    try {
      await home.goto('/');
      const notice = home.getByTestId('hero-notice');
      await expect(notice).toHaveAttribute('data-state', 'collapsed', { timeout: 9_000 });
      await console.goto('/console');
      await console.getByTestId('outage-4h').getByRole('button').click();
      await expect(notice).toHaveAttribute('data-state', 'expanded', { timeout: 3_000 });
      await expect(home.getByTestId('hero-status')).toContainText('Island mode');
      await expect(notice).toHaveAttribute('data-state', 'collapsed', { timeout: 8_500 });
      const pill = home.getByTestId('hero-notice-pill');
      await expect(pill).toHaveText('Island mode');
      await expect(pill).toHaveAttribute('aria-expanded', 'false');
      await pill.click();
      await expect(notice).toHaveAttribute('data-state', 'expanded');
      await expect(pill).toHaveAttribute('aria-expanded', 'true');
    } finally {
      await console.getByTestId('restore-grid').getByRole('button').click();
      await home.close();
      await console.close();
    }
  });

  test('badges keep 6 px from each other, the notice, the backup tag and the bottom captions: 6 viewports, grid up and down, open and folded', async ({ browser }) => {
    const VIEWPORTS = [[1280, 720], [1366, 768], [1440, 900], [1536, 864], [1564, 784], [1920, 1080]] as const;
    const home = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const console = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    // Every pair closer than 6 px: badge × badge, and badge × notice (the open card or the folded pill, and the slot
    // that keeps the card's place), the backup tag and the two bottom captions.
    const crowded = (): Promise<string[]> =>
      home.getByTestId('ambient-sky').evaluate((hero) => {
        const MIN_GAP = 6;
        const gap = (a: DOMRect, b: DOMRect): number => Math.max(b.left - a.right, a.left - b.right, b.top - a.bottom, a.top - b.bottom);
        const open = hero.querySelector('[data-testid="hero-notice"]')?.getAttribute('data-state') === 'expanded';
        const others: Array<[string, Element | null]> = [
          [open ? 'card' : 'pill', hero.querySelector(open ? '[data-testid="hero-notice-card"]' : '[data-testid="hero-notice-pill"]')],
          ['slot', hero.querySelector('.hero-notice-slot')],
          ['tag', hero.querySelector('[data-testid="hero-backup-tag"]')],
          ...[...hero.querySelectorAll('.hero-caption:not(.hero-notice-card)')].map((e, i): [string, Element] => [`caption ${i}`, e]),
        ];
        const badges = [...hero.querySelectorAll('.fh-badge')].map((b): [string, DOMRect] => [b.getAttribute('data-testid') ?? '?', b.getBoundingClientRect()]);
        const out: string[] = [];
        badges.forEach(([name, r], i) => {
          for (const [other, o] of badges.slice(i + 1)) if (gap(r, o) < MIN_GAP) out.push(`${name} × ${other} (${Math.round(gap(r, o))} px)`);
          for (const [other, el] of others) {
            if (el && gap(r, el.getBoundingClientRect()) < MIN_GAP) out.push(`${name} × ${other} (${Math.round(gap(r, el.getBoundingClientRect()))} px)`);
          }
        });
        return out;
      });
    const notice = home.getByTestId('hero-notice');
    const sweep = async (state: string): Promise<void> => {
      for (const [width, height] of VIEWPORTS) {
        await home.setViewportSize({ width, height });
        await expect(notice).toHaveAttribute('data-state', 'expanded');
        await expect.poll(crowded, { message: `${state} open ${width}×${height}`, timeout: 4_000 }).toEqual([]);
        await home.getByTestId('hero-notice-card').click();
        await expect(notice).toHaveAttribute('data-state', 'collapsed');
        await expect.poll(crowded, { message: `${state} folded ${width}×${height}`, timeout: 4_000 }).toEqual([]);
        await home.getByTestId('hero-notice-pill').click();
      }
    };
    try {
      await home.goto('/?notice-hold');
      await expect(home.getByTestId('flow-house')).toBeVisible();
      await sweep('grid up');
      await console.goto('/console');
      await console.getByTestId('outage-4h').getByRole('button').click();
      await expect(home.getByTestId('hero-backup-tag')).toBeVisible({ timeout: 3_000 });
      await sweep('grid down');
    } finally {
      await console.getByTestId('restore-grid').getByRole('button').click();
      await home.close();
      await console.close();
    }
  });

  test('the console Rain button brings rain to the hero', async ({ browser }) => {
    const home = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const console = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    try {
      await home.goto('/');
      await expect(home.getByTestId('flow-house')).toBeVisible();
      await console.goto('/console');
      await console.getByRole('button', { name: 'Rain', exact: true }).click();
      await expect(home.getByTestId('ambient-sky')).toHaveAttribute('data-weather', 'rain', { timeout: 2_000 });
      await expect(home.locator('[data-wx-layer="precip"] [data-wx="drop"]').first()).toBeAttached({ timeout: 2_000 });
      await expect(home.getByTestId('weather-chip')).toContainText('Rain');
    } finally {
      await console.getByRole('button', { name: 'Auto', exact: true }).click();
      await home.close();
      await console.close();
    }
  });
});
