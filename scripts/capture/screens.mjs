// Screenshot set for the README and docs/RUN.md. Drives a running server (default PORT=8585) into a few
// deterministic Tallinn states over its WebSocket console commands, then captures each surface with Playwright.
// Also renders the README banner (scripts/capture/lib/banner.mjs) at 1× and 2×, and the launcher's terminal output
// (scripts/capture/lib/terminal.mjs) for docs/RUN.md.
//
// Usage: node scripts/capture/screens.mjs [baseUrl] [wsUrl]
//   CHROMIUM_PATH=/path/to/chrome   use this Chromium instead of Playwright's own download
//
// States, in order (jumpTo only moves forward, so everything happens at one midday):
//   1. Tallinn, average day, clear, 12:30 — home, hover card, 24 h forecast, Plan, Bill, Backup, Ask Lumen, phone.
//   2. Rain.
//   3. Clear again, then a grid outage at midday — island mode by day.
//   4. Peak winter with snow — snow on the roof, ledges and garden, below zero outside.
import { mkdirSync, readdirSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { BANNER, buildBannerHtml } from './lib/banner.mjs';
import { waitForTextMatch } from './lib/domWait.mjs';
import { connectLive, restoreGrid, setScenario, startOutage } from './lib/liveClient.mjs';
import { buildTerminalHtml, captureServerBanner } from './lib/terminal.mjs';

// process.stdout.write rather than console.log: the repo's lint rule only allows console.warn/console.error.
const log = (s = '') => process.stdout.write(`${s}\n`);

const BASE = process.argv[2] ?? process.env.LUMEN_BASE_URL ?? 'http://127.0.0.1:8585';
const WS = process.argv[3] ?? process.env.LUMEN_WS_URL ?? 'ws://127.0.0.1:8585/ws';

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(here, '../../docs/assets/screens');
const ASSETS = path.resolve(here, '../../docs/assets');
mkdirSync(OUT, { recursive: true });

const MAX_BYTES = 900 * 1024;

const DESKTOP = { w: 1440, h: 900 };
const DESKTOP_WIDE = { w: 1920, h: 1080 };
const PHONE = {
  viewport: { width: 393, height: 852 },
  deviceScaleFactor: 3,
  isMobile: true,
  hasTouch: true,
  userAgent:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1',
};

const shots = [];

function record(file) {
  const size = statSync(path.join(OUT, file)).size;
  const flag = size > MAX_BYTES ? `  (over ${MAX_BYTES / 1024} KB)` : '';
  log(`  ${file}  ${(size / 1024).toFixed(0)} KB${flag}`);
  shots.push({ file, size });
}

/** Opens `url` in a fresh context, waits for it to be ready, runs `before`, and captures the page, one element
 *  (`element`), or a region (`clip`). */
async function shoot(browser, { file, url, desktop, phone, dpr = 1, testId, waitText, before, element, clip, folded = true }) {
  const context = phone
    ? await browser.newContext(PHONE)
    : await browser.newContext({ viewport: { width: desktop.w, height: desktop.h }, deviceScaleFactor: dpr });
  const page = await context.newPage();
  await page.goto(`${BASE}${url}`, { waitUntil: 'networkidle' });
  if (testId) await page.getByTestId(testId).first().waitFor({ state: 'visible', timeout: 15_000 });
  if (waitText) await waitForTextMatch(page, waitText.testId, waitText.regex, 15_000);
  // The dashboard's hero notice opens on load and folds into its pill after 6 s.
  if (folded && url === '/' && !phone) {
    await page.locator('[data-testid="hero-notice"][data-state="collapsed"]').waitFor({ timeout: 15_000 });
  }
  if (before) await before(page);
  await page.waitForTimeout(700); // let the flow dots and tweens settle onto a clean frame
  const dest = path.join(OUT, file);
  if (element) await page.getByTestId(element).first().screenshot({ path: dest, type: 'png' });
  else await page.screenshot({ path: dest, type: 'png', ...(clip ? { clip: await clip(page) } : {}) });
  await context.close();
  record(file);
}

async function renderBanner(browser) {
  for (const [dpr, name] of [
    [1, 'banner.png'],
    [2, 'banner@2x.png'],
  ]) {
    const ctx = await browser.newContext({ viewport: { width: BANNER.w, height: BANNER.h }, deviceScaleFactor: dpr });
    const page = await ctx.newPage();
    await page.setContent(buildBannerHtml(), { waitUntil: 'load' });
    await page.waitForTimeout(150);
    const dest = path.join(ASSETS, name);
    // Transparent outside the rounded corners; the banner itself is opaque.
    await page.screenshot({ path: dest, omitBackground: true });
    await ctx.close();
    log(`  ${name}  ${(statSync(dest).size / 1024).toFixed(0)} KB`);
  }
}

/** What the launcher's terminal shows once Lumen is up, annotated (docs/RUN.md). */
async function renderTerminal(browser) {
  const text = await captureServerBanner(8080);
  const ctx = await browser.newContext({ viewport: { width: 1236, height: 800 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  await page.setContent(buildTerminalHtml(text), { waitUntil: 'load' });
  await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(OUT, 'run-terminal.png'), fullPage: true });
  await ctx.close();
  record('run-terminal.png');
}

const gridUp = { testId: 'grid-badge', regex: /Grid-connected|Grid restored/ };
const island = { testId: 'grid-badge', regex: /Island mode/ };

async function mobileTab(page, tab) {
  await page.getByTestId(`tab-${tab}`).click();
  await page.getByTestId(`tab-${tab}-content`).waitFor({ state: 'visible' });
}

async function main() {
  const client = await connectLive(WS, { name: 'lumen-readme-screens' });
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});

  try {
    log('Banner');
    await renderBanner(browser);
    log('Terminal');
    await renderTerminal(browser);

    // --- 1. Tallinn, average day, clear, 12:30 ---
    log('State: Tallinn, average day, clear, 12:30');
    await setScenario(client, { city: 'tallinn', dayType: 'average', weather: 'clear', localHour: 12.5 });
    await client.send({ type: 'setSpeed', speed: 1 });
    if (!client.snap.ev.plugged) await client.send({ type: 'setEv', plugged: true, arriveSoc_pct: 40 });
    await client.settle(6);
    log(`  ${client.snap.city} ${client.snap.currency} ${client.snap.localHour.toFixed(2)} h, pv ${client.snap.pv.kW.toFixed(1)} kW, car ${client.snap.ev.plugged ? 'plugged' : 'away'}`);

    for (const d of [DESKTOP, DESKTOP_WIDE]) {
      await shoot(browser, { file: `desktop-home-day-${d.w}x${d.h}.png`, url: '/', desktop: d, testId: 'flow-particles', waitText: gridUp });
    }
    await shoot(browser, {
      file: 'desktop-hover-battery-1440x900.png',
      url: '/',
      desktop: DESKTOP,
      testId: 'flow-house',
      waitText: gridUp,
      before: async (page) => {
        const box = await page.getByTestId('house-battery').boundingBox();
        await page.mouse.move(box.x + box.width / 2 - 20, box.y + box.height / 2 - 10);
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 6 });
        await page.getByTestId('hover-card').waitFor({ state: 'visible' });
      },
    });
    await shoot(browser, { file: 'desktop-forecast-24h.png', url: '/', desktop: DESKTOP, dpr: 2, testId: 'day-strip-chart', element: 'day-strip' });
    // The notice, open and folded: the hero's top-left corner at 2×.
    for (const [file, folded] of [
      ['desktop-notice-open.png', false],
      ['desktop-notice-pill.png', true],
    ]) {
      await shoot(browser, {
        file,
        url: '/',
        desktop: DESKTOP,
        dpr: 2,
        testId: 'hero-notice',
        folded,
        clip: async (page) => {
          const hero = await page.getByTestId('hero-notice').boundingBox();
          return { x: hero.x - 16, y: hero.y - 16, width: 640, height: 150 };
        },
      });
    }
    for (const [name, testId] of [
      ['plan', 'page-plan'],
      ['bill', 'page-bill'],
      ['backup', 'page-backup'],
    ]) {
      await shoot(browser, { file: `desktop-${name}-1440x900.png`, url: `/${name}`, desktop: DESKTOP, testId });
    }
    await shoot(browser, {
      file: 'desktop-ask-1440x900.png',
      url: '/',
      desktop: DESKTOP,
      testId: 'flow-house',
      before: async (page) => {
        await page.getByTestId('ask-lumen').click();
        const drawer = page.getByTestId('assistant-drawer');
        await drawer.waitFor({ state: 'visible' });
        const input = drawer.locator('input');
        for (const q of ['How long can we run on battery tonight?', 'Why is the car charging now?']) {
          await input.fill(q);
          await input.press('Enter');
          // Done when an answer (offline without an OpenAI key) follows the question and Lumen is not thinking.
          await page.waitForFunction(
            (question) => {
              const items = [...globalThis.document.querySelectorAll('[data-testid="assistant-drawer"] ol > li')].map((li) => li.textContent ?? '');
              const at = items.findLastIndex((t) => t.includes(question));
              return at >= 0 && at < items.length - 1 && !items.some((t) => t.includes('Lumen is thinking'));
            },
            q,
            { timeout: 30_000 },
          );
        }
      },
    });

    await shoot(browser, { file: 'mobile-home-day.png', url: '/m', phone: true, testId: 'tab-home-content', waitText: gridUp });
    await shoot(browser, { file: 'mobile-energy.png', url: '/m', phone: true, testId: 'mobile-app', before: (p) => mobileTab(p, 'energy') });
    await shoot(browser, { file: 'mobile-backup.png', url: '/m', phone: true, testId: 'mobile-app', before: (p) => mobileTab(p, 'backup') });
    await shoot(browser, {
      file: 'mobile-sheet-battery.png',
      url: '/m',
      phone: true,
      testId: 'tab-home-content',
      before: async (page) => {
        await page.getByTestId('flow-node-battery').click();
        await page.getByTestId('drawer-battery').waitFor({ state: 'visible' });
        await page.waitForTimeout(500);
      },
    });

    await shoot(browser, { file: 'console-1440x900.png', url: '/console', desktop: DESKTOP, testId: 'console-app' });
    await shoot(browser, { file: 'connect-1280x720.png', url: '/connect', desktop: { w: 1280, h: 720 }, testId: 'connect-page' });

    // --- 2. Rain ---
    log('State: rain');
    await client.send({ type: 'setWeather', weather: 'rain' });
    await client.settle(6);
    await shoot(browser, { file: 'desktop-rain-1440x900.png', url: '/', desktop: DESKTOP, testId: 'flow-particles', waitText: gridUp });

    // --- 3. A daytime outage ---
    log('State: grid outage at midday');
    await client.send({ type: 'setWeather', weather: 'clear' });
    await startOutage(client, { durationH: 4, cause: 'fault' });
    await client.settle(6);
    log(`  grid up: ${client.snap.grid.up}, sun ${client.snap.env.sunElev_deg.toFixed(1)}°`);
    await shoot(browser, { file: 'desktop-island-day-1440x900.png', url: '/', desktop: DESKTOP, testId: 'flow-house', waitText: island });
    await shoot(browser, { file: 'mobile-island-day.png', url: '/m', phone: true, testId: 'tab-home-content', waitText: island });
    await restoreGrid(client);

    // --- 4. Peak winter, snow ---
    log('State: peak winter, snow');
    await client.send({ type: 'setDayType', dayType: 'winter' });
    await client.send({ type: 'setSpeed', speed: 1 });
    await client.send({ type: 'setWeather', weather: 'snow' });
    await client.settle(8);
    log(`  ${client.snap.env.ambient_C.toFixed(1)} °C, snow on panels: ${client.snap.env.snowOnPanels}, ${client.snap.localHour.toFixed(2)} h`);
    await shoot(browser, { file: 'desktop-snow-1440x900.png', url: '/', desktop: DESKTOP, testId: 'flow-house', waitText: gridUp });
    await shoot(browser, { file: 'mobile-snow.png', url: '/m', phone: true, testId: 'tab-home-content', waitText: gridUp });

    // Leave the server as it started: average day, automatic weather.
    await client.send({ type: 'setWeather', weather: null });
    await client.send({ type: 'setDayType', dayType: 'average' });

    const keep = new Set(shots.map((s) => s.file));
    for (const f of readdirSync(OUT)) {
      if (f.endsWith('.png') && !keep.has(f)) {
        unlinkSync(path.join(OUT, f));
        log(`  removed ${f}`);
      }
    }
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
