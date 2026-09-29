// Reference history for the Tamm household in Tallinn: 12 months, 30 days, grid events, AI decisions, bill.
// Monthly solar follows PVGIS v5.3 kWh/kWp for Tallinn × 10 kWp; everything else is simple closed-form.
import type { Bill, ChatMessage, DayRecord, Decision, EnergyRecord, MonthRecord, OutageEvent } from './contract';

const MIN = 60_000;
const HOUR = 3_600_000;
const EEST = 180;
const EET = 120;
const KWP = 10;
const PVGIS_TALLINN = [16, 40, 93, 123, 144, 139, 134, 114, 81, 46, 15, 10];
const HOME_KWH_PER_DAY = [44, 40, 30, 20, 14, 11, 11, 12, 17, 24, 34, 42];
const MONTH_NOISE = [0.04, -0.06, 0.02, 0.07, -0.03, 0.01, -0.08, 0.05, -0.02, 0.03, -0.05, 0.06];
const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

const r1 = (v: number): number => Math.round(v * 10) / 10 || 0; // `|| 0` folds -0 into 0
const r2 = (v: number): number => Math.round(v * 100) / 100 || 0;
const localMs = (y: number, m: number, d: number, h: number, mi: number, offsetMin: number): number =>
  Date.UTC(y, m - 1, d, h, mi) - offsetMin * MIN;

interface Usage {
  pv: number;
  home: number;
  ev: number;
  month: number; // 1–12, drives prices and the self-consumption profile
  outage_h: number;
}

/** Split consumption across sources and price it. Supply always sums to home + EV exactly. */
function record(u: Usage): EnergyRecord {
  const winter = u.month <= 3 || u.month >= 11;
  const summer = u.month >= 5 && u.month <= 8;
  const need = u.home + u.ev;
  // direct solar use is capped by load/PV coincidence; the battery shifts at most ~42 % of demand
  const fromPv = r1(Math.min(need * 0.45, u.pv * 0.4));
  const pvLeft = u.pv - fromPv;
  const fromBattery = r1(Math.max(0, Math.min(need * 0.42, pvLeft * 0.45)));
  const fromEv = winter ? r1(Math.min(3, need * 0.02)) : 0;
  const fromGrid = r1(need - fromPv - fromBattery - fromEv);
  const exportKWh = r1(Math.max(0, pvLeft - fromBattery / 0.9));
  const importKWh = fromGrid;
  const price = winter ? 0.23 : summer ? 0.17 : 0.19;
  const exportPrice = winter ? 0.1 : summer ? 0.05 : 0.07;
  const bill = r2(importKWh * price - exportKWh * exportPrice + (12 * u.home) / (HOME_KWH_PER_DAY[u.month - 1]! * 30.4));
  const savings = r2(need * 0.021 + importKWh * price * 0.08 + 0.4);
  return {
    pv_kWh: r1(u.pv), home_kWh: r1(u.home), ev_kWh: r1(u.ev), import_kWh: importKWh, export_kWh: exportKWh,
    fromPv_kWh: fromPv, fromBattery_kWh: fromBattery, fromGrid_kWh: fromGrid, fromEv_kWh: fromEv,
    bill, baselineBill: r2(bill + savings), savings,
    selfSufficiency_pct: r1(((need - fromGrid) / need) * 100), outage_h: u.outage_h,
  };
}

const OUTAGE_H_BY_MONTH: Record<string, number> = { '2025-11': 2.5, '2026-01': 7.1, '2026-03': 3, '2026-05': 1.5 };

export function fixtureMonths(): MonthRecord[] {
  const out: MonthRecord[] = [];
  for (let i = 0; i < 12; i++) {
    const year = i < 4 ? 2025 : 2026; // Sep 2025 … Aug 2026
    const month = ((8 + i) % 12) + 1;
    const days = DAYS_IN_MONTH[month - 1]!;
    const key = `${year}-${String(month).padStart(2, '0')}`;
    const winter = month <= 3 || month >= 11;
    const ev = 22 * 45 * 0.17 * (winter ? 1.3 : 1);
    const rec = record({
      pv: PVGIS_TALLINN[month - 1]! * KWP * (1 + MONTH_NOISE[month - 1]!),
      home: HOME_KWH_PER_DAY[month - 1]! * days, ev, month, outage_h: OUTAGE_H_BY_MONTH[key] ?? 0,
    });
    out.push({ ...rec, month: key });
  }
  return out;
}

export function fixtureDays(): DayRecord[] {
  const out: DayRecord[] = [];
  for (let i = 0; i < 30; i++) {
    const date = new Date(Date.UTC(2026, 7, 24 + i)); // 24 Aug … 22 Sep 2026
    const month = date.getUTCMonth() + 1;
    const weekday = date.getUTCDay();
    const clearness = 1 + 0.45 * Math.sin(i * 2.1) * Math.cos(i * 0.7);
    const pvMean = (PVGIS_TALLINN[month - 1]! * KWP) / DAYS_IN_MONTH[month - 1]!;
    const homeBase = month === 8 ? 12 + (i / 8) * 1.5 : 13.5 + (i - 8) * 0.16;
    const ev = weekday >= 1 && weekday <= 5 ? 9.9 : 0;
    const iso = date.toISOString().slice(0, 10);
    const rec = record({
      pv: pvMean * clearness, home: homeBase * (1 + 0.08 * Math.cos(i * 1.3)), ev, month,
      outage_h: iso === '2026-09-11' ? 0.7 : 0,
    });
    out.push({ ...rec, date: iso });
  }
  return out;
}

type EventRow = [id: string, start: number, hours: number, cause: OutageEvent['cause'], label: string,
  batt: number, ev: number, pv: number, shed: string[], minSoc: number, baselineUnserved: number];

const EVENTS: EventRow[] = [
  ['o-2026-09-11', localMs(2026, 9, 11, 14, 2, EEST), 0.7, 'fault', 'Line fault · substation breaker trip',
    1.9, 0, 0.6, [], 62, 0],
  ['o-2026-05-14', localMs(2026, 5, 14, 10, 0, EEST), 1.5, 'maintenance', 'Planned maintenance · meter replacement',
    0.4, 0, 3.9, [], 81, 0],
  ['o-2026-03-02', localMs(2026, 3, 2, 9, 10, EET), 3, 'maintenance', 'Planned maintenance · feeder works on your street',
    5.1, 0, 1.2, ['sauna'], 44, 0],
  ['o-2026-01-18', localMs(2026, 1, 18, 21, 40, EET), 7.1, 'storm', 'Winter storm · fallen lines across Nõmme',
    11.6, 6.2, 0, ['sauna', 'dishwasher', 'washer', 'dryer', 'tv'], 9, 14.8],
  ['o-2025-11-27', localMs(2025, 11, 27, 16, 20, EET), 2.5, 'storm', 'Autumn storm · trees on the 10 kV line',
    6.8, 0, 0, ['dishwasher'], 38, 0],
  ['o-2025-08-06', localMs(2025, 8, 6, 3, 12, EEST), 0.3, 'fault', 'Short fault · automatic recloser trip',
    0.3, 0, 0, [], 51, 0],
];

export function fixtureEvents(): OutageEvent[] {
  return EVENTS.map(([id, start, hours, cause, label, batt, ev, pv, shed, minSoc, baselineUnserved]) => ({
    id, start_ms: start, end_ms: start + Math.round(hours * HOUR), duration_h: hours, cause, label,
    fromBattery_kWh: batt, fromEv_kWh: ev, fromPv_kWh: pv, shed, unserved_kWh: 0, minSoc_pct: minSoc,
    baselineUnserved_kWh: baselineUnserved, live: false,
  }));
}

type DecisionRow = [id: string, ts: number, kind: Decision['kind'], severity: Decision['severity'], title: string,
  text: string, impact: number | null, data: Record<string, number | string>];

const DECISIONS: DecisionRow[] = [
  ['d-0923-1830-ev', localMs(2026, 9, 23, 18, 30, EEST), 'ev_schedule', 'action', 'Car charging moved to 01:00',
    'Charging the ID.4 01:00–02:30 at 14.9 c/kWh instead of now at 26.0 c/kWh. Ready at 80 % by 07:45. Saves €1.54 tonight.',
    1.54, { kW: 10, start: '01:00', end: '02:30', price: 0.149, target_pct: 80 }],
  ['d-0923-1830-gc', localMs(2026, 9, 23, 18, 29, EEST), 'grid_charge', 'action', 'Battery top-up planned for 03:00',
    'Charging the battery 4.0 kW 03:00–05:00 at 14.7 c/kWh, 39 % below tomorrow’s 24.2 c/kWh morning peak. Net after losses and wear: +€0.21.',
    0.21, { kW: 4, start: '03:00', end: '05:00', price: 0.147, peak: 0.242 }],
  ['d-0923-1530-hold', localMs(2026, 9, 23, 15, 30, EEST), 'hold', 'action', 'Battery saved for the evening peak',
    'Held 8.3 kWh in the battery through the afternoon instead of covering the house at 17.8 c/kWh. It now covers 18:00–21:30 at 26 c/kWh. Gain: €0.62.',
    0.62, { kWh: 8.3, price: 0.178, peak: 0.26 }],
  ['d-0923-1310-exp', localMs(2026, 9, 23, 13, 10, EEST), 'export', 'info', 'Battery full, selling surplus solar',
    'Battery reached 100 % at 13:10. Selling 4.8 kW of solar to the grid at 6.1 c/kWh until the sun drops.',
    null, { kW: 4.8, price: 0.061 }],
  ['d-0923-0600-na', localMs(2026, 9, 23, 6, 0, EEST), 'no_arbitrage', 'info', 'No battery trading this morning',
    'Tonight’s cheapest hour (13.9 c/kWh) and the morning peak (17.1 c/kWh) differ by less than losses and wear cost (5.0 c/kWh). The battery stays on solar only.',
    null, { low: 0.139, high: 0.171, wear: 0.05 }],
  ['d-0923-0100-ev', localMs(2026, 9, 23, 1, 0, EEST), 'ev_schedule', 'action', 'Car charged in the cheapest window',
    'Filled the ID.4 from 58 % to 80 % between 01:00 and 02:30 at 12.8 c/kWh. Saved €1.21 compared with charging on arrival.',
    1.21, { from_pct: 58, to_pct: 80, price: 0.128 }],
  ['d-0922-2105-user', localMs(2026, 9, 22, 21, 5, EEST), 'user', 'info', 'Car departure set to 07:45',
    'You set the ID.4 to be ready at 80 % by 07:45 on weekdays. Lumen plans its charging around that.',
    null, { departure: '07:45', target_pct: 80 }],
  ['d-0911-1444-gr', localMs(2026, 9, 11, 14, 44, EEST), 'grid_restored', 'info', 'Grid restored after 42 min',
    'Back on the grid at 14:44. The battery covered 1.9 kWh and nothing had to be switched off.',
    null, { duration_min: 42, fromBattery_kWh: 1.9 }],
  ['d-0911-1402-out', localMs(2026, 9, 11, 14, 2, EEST), 'outage', 'alert', 'Grid is down on your street',
    'Grid is down since 14:02. Battery at 71 %: your home can run 11 h 40 min as it is. Everything important is on.',
    null, { soc_pct: 71, autonomy_h: 11.7 }],
];

export function fixtureDecisions(): Decision[] {
  return DECISIONS.map(([id, ts_ms, kind, severity, title, text, impact, data]) => ({
    id, ts_ms, kind, severity, title, text, impact, data: { ...data },
  }));
}

export function fixtureBill(): Bill {
  return {
    month: '2026-09', dayOfMonth: 23, days: 30, fixed: 12,
    mtd: 31.6, projected: 41.9, projectedLow: 38.7, projectedHigh: 45.4,
    baselineMtd: 49.8, baselineProjected: 65.3, savingsProjected: 23.4,
    import_kWh: 262, export_kWh: 371, exportCredit: 26.1,
  };
}

export function fixtureChat(t0: number): ChatMessage[] {
  return [
    { id: 'c-1', ts_ms: t0, from: 'user', text: 'How long can we last if the grid goes down tonight?' },
    {
      id: 'c-2', ts_ms: t0 + 4000, from: 'lumen',
      text: 'About 7 h 25 min as things are. With smart load shedding the house reaches sunrise at 08:06, and with the car helping it can run for about 2 days.',
    },
  ];
}
