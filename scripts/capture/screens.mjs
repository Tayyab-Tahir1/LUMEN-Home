// Screenshot set for the README + ship kit. Drives the live server (PORT=8585 per the S6 ship brief) into a
// few deterministic states over its WebSocket console commands, then uses Playwright (the cached chromium
// already installed for @playwright/test — no install here) to capture each surface. Also renders the README
// banner from a self-contained HTML page (scripts/capture/lib/banner.mjs).
//
// Usage: node scripts/capture/screens.mjs [baseUrl] [wsUrl]
import { mkdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { buildBannerHtml } from './lib/banner.mjs';
import { waitForTextMatch } from './lib/domWait.mjs';
import { connectLive, restoreGrid, setScenario, startOutage } from './lib/liveClient.mjs';

// process.stdout.write rather than console.log: this progress line is the script's whole job, not a debug
// leftover, but the repo's lint rule only allows console.warn/console.error.
const log = (s = '') => process.stdout.write(`${s}\n`);

const BASE = process.argv[2] ?? process.env.LUMEN_BASE_URL ?? 'http://127.0.0.1:8585';
const WS = process.argv[3] ?? process.env.LUMEN_WS_URL ?? 'ws://127.0.0.1:8585/ws';

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(here, '../../docs/assets/screens');
const ASSETS = path.resolve(here, '../../docs/assets');
mkdirSync(OUT, { recursive: true });

const MAX_BYTES = 600 * 1024;

async function shoot(browser, { file, url, width, height, testId, waitText, before }) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  await page.goto(`${BASE}${url}`, { waitUntil: 'networkidle' });
  if (testId) await page.getByTestId(testId).first().waitFor({ state: 'visible', timeout: 10_000 });
  if (waitText) await waitForTextMatch(page, waitText.testId, waitText.regex);
  if (before) await before(page);
  await page.waitForTimeout(500); // let particle/tween animation settle onto a clean frame
  const dest = path.join(OUT, file);
  await page.screenshot({ path: dest, type: 'png' });
  await context.close();
  const size = statSync(dest).size;
  const flag = size > MAX_BYTES ? '  ⚠ over 600 KB budget' : '';
  log(`  ${file}  ${(size / 1024).toFixed(0)} KB${flag}`);
  return { file, size };
}

async function main() {
  const client = await connectLive(WS, { name: 'lumen-s6-ship-screens' });
  const browser = await chromium.launch();
  const shots = [];

  try {
    // --- Banner: ambient sky + abstract flow-house + wordmark, no server state needed ---
    log('Banner');
    const bannerCtx = await browser.newContext({ viewport: { width: 1280, height: 640 }, deviceScaleFactor: 1 });
    const bannerPage = await bannerCtx.newPage();
    await bannerPage.setContent(buildBannerHtml(), { waitUntil: 'load' });
    await bannerPage.waitForTimeout(150);
    const bannerFile = path.join(ASSETS, 'banner.png');
    await bannerPage.screenshot({ path: bannerFile });
    await bannerCtx.close();
    log(`  banner.png  ${(statSync(bannerFile).size / 1024).toFixed(0)} KB`);

    // --- State 1: Tallinn, average day, 12:30, grid-connected ---
    log('State: Tallinn average day 12:30, grid-connected');
    await setScenario(client, { city: 'tallinn', dayType: 'average', weather: 'clear', localHour: 12.5 });

    shots.push(
      await shoot(browser, {
        file: 'desktop-home-grid-1440x900.png',
        url: '/',
        width: 1440,
        height: 900,
        testId: 'flow-particles',
        waitText: { testId: 'grid-badge', regex: /Grid-connected|Grid restored/ },
      }),
    );
    shots.push(
      await shoot(browser, {
        file: 'desktop-drawer-battery-1440x900.png',
        url: '/',
        width: 1440,
        height: 900,
        testId: 'flow-house',
        before: async (page) => {
          await page.getByTestId('house-battery').click();
          await page.getByTestId('drawer-battery').waitFor({ state: 'visible' });
        },
      }),
    );
    shots.push(await shoot(browser, { file: 'desktop-backup-1440x900.png', url: '/backup', width: 1440, height: 900, testId: 'page-backup' }));
    shots.push(await shoot(browser, { file: 'desktop-bill-1440x900.png', url: '/bill', width: 1440, height: 900, testId: 'page-bill' }));
    shots.push(await shoot(browser, { file: 'desktop-energy-1440x900.png', url: '/energy', width: 1440, height: 900, testId: 'page-energy' }));
    shots.push(await shoot(browser, { file: 'desktop-plan-1440x900.png', url: '/plan', width: 1440, height: 900, testId: 'page-plan' }));

    shots.push(await shoot(browser, { file: 'mobile-home-grid-390x844.png', url: '/m', width: 390, height: 844, testId: 'tab-home-content' }));
    shots.push(
      await shoot(browser, {
        file: 'mobile-backup-grid-390x844.png',
        url: '/m',
        width: 390,
        height: 844,
        testId: 'mobile-app',
        before: async (page) => {
          await page.getByTestId('tab-backup').click();
          await page.getByTestId('tab-backup-content').waitFor({ state: 'visible' });
        },
      }),
    );

    log('State: console + connect (current scenario)');
    shots.push(await shoot(browser, { file: 'console-1440x900.png', url: '/console', width: 1440, height: 900, testId: 'console-app' }));
    shots.push(await shoot(browser, { file: 'connect-1280x720.png', url: '/connect', width: 1280, height: 720, testId: 'connect-page' }));

    // --- State 2: Tallinn, winter night, island mode with shedding ---
    log('State: Tallinn winter night, island mode with shedding');
    await setScenario(client, { city: 'tallinn', dayType: 'winter', weather: 'snow', localHour: 20 });
    await startOutage(client, { durationH: null, cause: 'storm' });

    shots.push(
      await shoot(browser, {
        file: 'desktop-home-island-1440x900.png',
        url: '/',
        width: 1440,
        height: 900,
        testId: 'flow-particles',
        waitText: { testId: 'grid-badge', regex: /Island mode/ },
      }),
    );
    shots.push(
      await shoot(browser, {
        file: 'mobile-home-island-390x844.png',
        url: '/m',
        width: 390,
        height: 844,
        testId: 'tab-home-content',
        waitText: { testId: 'grid-badge', regex: /Island mode/ },
      }),
    );
    shots.push(
      await shoot(browser, {
        file: 'mobile-backup-island-390x844.png',
        url: '/m',
        width: 390,
        height: 844,
        testId: 'mobile-app',
        before: async (page) => {
          await page.getByTestId('tab-backup').click();
          await page.getByTestId('tab-backup-content').waitFor({ state: 'visible' });
        },
      }),
    );

    // --- Bonus: Valencia, summer, clear noon (fresh world → grid restored automatically) ---
    log('State: Valencia summer noon');
    await setScenario(client, { city: 'valencia', dayType: 'summer', weather: 'clear', localHour: 12 });
    shots.push(
      await shoot(browser, {
        file: 'desktop-home-valencia-summer-1440x900.png',
        url: '/',
        width: 1440,
        height: 900,
        testId: 'flow-particles',
        waitText: { testId: 'grid-badge', regex: /Grid-connected|Grid restored/ },
      }),
    );

    // --- Bonus: Lviv, winter, scheduled outage. Lviv's winter queue (09:00–13:00, 19:00–23:00) starts and
    // stops itself once the city/day type are set (src/server/story.ts) — jumping into the window is usually
    // enough; `startOutage` is a manual fallback only if the queue did not already put the grid down. ---
    log('State: Lviv scheduled outage');
    await setScenario(client, { city: 'lviv', dayType: 'winter', weather: 'overcast', localHour: 9 });
    if (client.snap.grid.up) await startOutage(client, { durationH: 4, cause: 'scheduled' });
    shots.push(
      await shoot(browser, {
        file: 'desktop-backup-lviv-outage-1440x900.png',
        url: '/backup',
        width: 1440,
        height: 900,
        testId: 'page-backup',
        waitText: { testId: 'grid-badge', regex: /Island mode/ },
      }),
    );

    await restoreGrid(client);

    const manifest = shots.map((s) => `${s.file}\t${(s.size / 1024).toFixed(0)} KB`).join('\n');
    writeFileSync(path.join(OUT, 'MANIFEST.txt'), manifest + '\n');
    log(`\n${shots.length} screenshots + banner written to ${OUT}`);
  } finally {
    await browser.close();
    client.close();
  }
}

main().catch((err) => {
  console.error('screens.mjs failed:', err);
  process.exitCode = 1;
});
