// Headline numbers, captured live. Connects to the running Lumen Home server as the operator console,
// drives it through ConsoleCommands (src/shared/contract.ts) into a few deterministic states, and prints
// a markdown table straight from what the engine reports. No numbers here are invented — README "Headline
// results" is copied verbatim from this script's output.
//
// Usage: node scripts/capture/numbers.mjs [wsUrl]
//   default wsUrl: ws://127.0.0.1:8585/ws  (PORT=8585 per the S6 ship brief)
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { connectLive, setScenario } from './lib/liveClient.mjs';

// process.stdout.write rather than console.log: printing this table is the script's whole job, not a debug
// leftover, but the repo's lint rule only allows console.warn/console.error.
const log = (s = '') => process.stdout.write(`${s}\n`);

const WS_URL = process.argv[2] ?? process.env.LUMEN_WS_URL ?? 'ws://127.0.0.1:8585/ws';
const CITIES = ['tallinn', 'helsinki', 'valencia', 'lviv'];
const CITY_LABEL = { tallinn: 'Tallinn', helsinki: 'Helsinki', valencia: 'Valencia', lviv: 'Lviv' };

const money = (n, currency) => {
  const symbol = currency === 'UAH' ? '₴' : '€';
  return `${symbol}${n.toFixed(2)}`;
};

const hoursText = (h) => {
  if (h >= 72) return `${h.toFixed(1)} h (72 h cap)`;
  if (h >= 24) {
    const d = Math.floor(h / 24);
    const rem = h - d * 24;
    return `${h.toFixed(1)} h (${d} d ${rem.toFixed(1)} h)`;
  }
  return `${h.toFixed(1)} h`;
};

async function captureTallinnWinterAutonomy(client) {
  await setScenario(client, { city: 'tallinn', dayType: 'winter', localHour: 20 });
  const a = client.snap.autonomy;
  return {
    asIs: a.asIs_h,
    shed: a.shed_h,
    shedEv: a.shedEv_h,
    level: a.level,
    reaches: a.reaches,
    goal: a.goal,
    localHour: client.snap.localHour,
    weather: client.snap.weather,
  };
}

async function captureCityBills(client) {
  const rows = [];
  for (const city of CITIES) {
    await setScenario(client, { city, dayType: 'average' });
    const bill = client.slow.bill;
    const currency = client.snap.currency;
    rows.push({
      city,
      currency,
      projected: bill.projected,
      baselineProjected: bill.baselineProjected,
      savings: bill.savingsProjected,
      savingsPct: bill.baselineProjected > 0 ? (bill.savingsProjected / bill.baselineProjected) * 100 : 0,
    });
  }
  return rows;
}

async function captureTallinn12Month(client) {
  await setScenario(client, { city: 'tallinn', dayType: 'average' });
  const months = client.slow.months;
  const currency = client.snap.currency;
  const bill = months.reduce((s, m) => s + m.bill, 0);
  const baselineBill = months.reduce((s, m) => s + m.baselineBill, 0);
  const pv_kWh = months.reduce((s, m) => s + m.pv_kWh, 0);
  const import_kWh = months.reduce((s, m) => s + m.import_kWh, 0);
  const savings = baselineBill - bill;
  return { currency, months: months.length, bill, baselineBill, savings, savingsPct: (savings / baselineBill) * 100, pv_kWh, import_kWh };
}

function buildMarkdown({ autonomy, bills, year }) {
  const lines = [];
  lines.push('### Blackout autonomy — Tallinn, winter night, 20:00');
  lines.push('');
  lines.push('| | As-is (no help) | Smart shedding | + the car (V2H) |');
  lines.push('|---|---|---|---|');
  lines.push(
    `| Hours the house stays powered | **${hoursText(autonomy.asIs)}** | **${hoursText(autonomy.shed)}** (level ${autonomy.level[1]}) | **${hoursText(autonomy.shedEv)}** (level ${autonomy.level[2]}) |`,
  );
  lines.push('');
  lines.push(
    `Captured live at ${autonomy.localHour.toFixed(1).replace('.0', '')}:00 local, weather "${autonomy.weather}", goal "${autonomy.goal}" ` +
      `(reaches: ${autonomy.reaches.map((r) => (r ? 'yes' : 'no')).join(' / ')}).`,
  );
  lines.push('');
  lines.push('### Projected monthly bill vs without Lumen — average day, per city');
  lines.push('');
  lines.push('| City | With Lumen (projected) | Without Lumen | Saved | |');
  lines.push('|---|---|---|---|---|');
  for (const b of bills) {
    lines.push(
      `| ${CITY_LABEL[b.city]} | ${money(b.projected, b.currency)}/mo | ${money(b.baselineProjected, b.currency)}/mo | ` +
        `${money(b.savings, b.currency)}/mo | **${b.savingsPct.toFixed(0)}%** |`,
    );
  }
  lines.push('');
  lines.push('### 12-month totals — Tallinn');
  lines.push('');
  lines.push('| | With Lumen | Without Lumen | Saved |');
  lines.push('|---|---|---|---|');
  lines.push(
    `| Annual bill (${year.months} months, seeded history) | ${money(year.bill, year.currency)} | ${money(year.baselineBill, year.currency)} | ` +
      `${money(year.savings, year.currency)} (**${year.savingsPct.toFixed(0)}%**) |`,
  );
  lines.push(`| PV produced | ${year.pv_kWh.toFixed(0)} kWh | — | — |`);
  lines.push(`| Grid imported | ${year.import_kWh.toFixed(0)} kWh | — | — |`);
  lines.push('');
  lines.push(`_Captured ${new Date().toISOString()} from the running Lumen Home server (${WS_URL})._`);
  return lines.join('\n');
}

async function main() {
  const client = await connectLive(WS_URL, { name: 'lumen-s6-ship-numbers' });
  try {
    const autonomy = await captureTallinnWinterAutonomy(client);
    const bills = await captureCityBills(client);
    const year = await captureTallinn12Month(client);
    const md = buildMarkdown({ autonomy, bills, year });

    const here = path.dirname(fileURLToPath(import.meta.url));
    const outDir = path.resolve(here, '../../docs/assets');
    mkdirSync(outDir, { recursive: true });
    const outFile = path.join(outDir, 'headline-numbers.md');
    writeFileSync(outFile, md + '\n');

    log(md);
    log(`\nWritten to ${outFile}`);
  } finally {
    client.close();
  }
}

main().catch((err) => {
  console.error('numbers.mjs failed:', err);
  process.exitCode = 1;
});
