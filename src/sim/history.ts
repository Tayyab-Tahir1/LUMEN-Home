// Household history (SPEC §3.7): 12 past months from three representative days (clear / mean / overcast) weighted
// so the mean clearness is c̄_m(1+ε_m), plus the last 30 days simulated one by one. Cached per city × day type × seed.
import type { CityId, DayRecord, DayType, MonthRecord, OutageEvent, Settings } from '../shared/contract';
import { CITIES, climateTemp, seasonOf, type CityConfig } from './cities';
import { simulateDay } from './daysim';
import { buildEvents } from './events';
import { createSide, type Side } from './house';
import { addAcc, newAcc, toRecord, type Acc, type DayMoney } from './ledger';
import { monthClearness } from './pv';
import { normal, rng, seedOf } from './rng';
import { addDays, ANCHOR, daysInMonth, dateStr, dayOfWeek, local, parseDate } from './time';
import { makeTruth, type DayTruth } from './weather';
import { World } from './world';

export interface History {
  months: MonthRecord[];
  days: DayRecord[];
  dayMoney: DayMoney[];
  events: OutageEvent[];
  seasonal: Map<string, { lumen: number; base: number }>; // month 'MM' → daily mean energy cost
}

const cache = new Map<string, History>();
const capCredit = (cfg: CityConfig): boolean => cfg.tariff.kind === 'pvpc';

function freshSides(cfg: CityConfig, world: World, date: string, tMean: number, socB: number): { l: Side; b: Side } {
  const cap = cfg.household.battery.cap_kWh;
  const ev = 0.8 * cfg.household.ev.cap_kWh; // at the default charge limit (steady state)
  return {
    l: createSide(cfg, world.specs, socB * cap, ev, tMean, date),
    b: createSide(cfg, world.specs, socB * cap, ev, tMean, date),
  };
}

/** Run a day twice so battery and car start where they end (periodic, no energy borrowed from other days). */
function periodicDay(world: World, cfg: CityConfig, date: string, settings: Settings, tMean: number, avgWeek: boolean): { l: Acc; b: Acc } {
  const s = freshSides(cfg, world, date, tMean, 0.5);
  const first = simulateDay(world, date, settings, s.l, s.b, avgWeek);
  const again = freshSides(cfg, world, date, tMean, 0.5);
  again.l.battE = first.endLumen.battE;
  again.b.battE = first.endBase.battE;
  again.l.evE = first.endLumen.evE;
  again.b.evE = first.endBase.evE;
  const run = simulateDay(world, date, settings, again.l, again.b, avgWeek);
  return { l: run.lumen, b: run.base };
}

/** Representative day with a forced clearness (weekly-average appliance schedule and commute). */
function repDay(cfg: CityConfig, seed: number, settings: Settings, date: string, c: number, tMean: number): { l: Acc; b: Acc } {
  const truthFor = (d: string): DayTruth => makeTruth(cfg, d, { sky: 'auto', snow: false, tMean, tAmp: cfg.tempAmp, cDay: c, seed });
  return periodicDay(new World(cfg.id, 'average', seed, truthFor), cfg, date, settings, tMean, true);
}

function outageHours(events: readonly OutageEvent[], prefix: string, cfg: CityConfig): number {
  let h = 0;
  for (const e of events) if (local(e.start_ms, cfg.id).date.startsWith(prefix)) h += e.duration_h;
  return h;
}

/** Wednesday closest to the 15th: representative days use weekday tariffs (weekday/weekend loads are blended). */
function midMonthWeekday(y: number, m: number): string {
  const dow = dayOfWeek(dateStr(y, m, 15));
  const shift = ((3 - dow + 7) % 7 + 3) % 7 - 3;
  return dateStr(y, m, 15 + shift);
}

function buildMonths(cfg: CityConfig, seed: number, settings: Settings, anchor: string, events: readonly OutageEvent[]): { months: MonthRecord[]; seasonal: History['seasonal'] } {
  const months: MonthRecord[] = [];
  const seasonal: History['seasonal'] = new Map();
  const { y: ay, m: am } = parseDate(anchor);
  for (let i = 12; i >= 1; i--) {
    const idx = ay * 12 + (am - 1) - i;
    const y = Math.floor(idx / 12);
    const m = (idx % 12) + 1;
    const days = daysInMonth(y, m);
    const cbar = monthClearness(cfg, m);
    const r = rng(seedOf(seed, cfg.id, y, m, 'month'));
    const eps = normal(r) * (seasonOf(m) === 'winter' ? 0.15 : 0.08);
    const cClear = Math.max(0.95, Math.min(0.99, cbar + 0.02));
    const cOvc = 0.2;
    const target = Math.max(cOvc + 0.01, Math.min(cClear - 0.01, cbar * (1 + eps)));
    const wClear = target >= cbar ? (target - cbar) / Math.max(1e-6, cClear - cbar) : 0;
    const wOvc = target < cbar ? (cbar - target) / Math.max(1e-6, cbar - cOvc) : 0;
    const wMean = 1 - wClear - wOvc;
    const date = midMonthWeekday(y, m);
    const tMean = cfg.tempMonthly[m - 1] ?? 0;
    const accL = newAcc();
    const accB = newAcc();
    for (const [c, w] of [[cClear, wClear], [cbar, wMean], [cOvc, wOvc]] as const) {
      if (w <= 1e-9) continue;
      const d = repDay(cfg, seed, settings, date, c, tMean);
      addAcc(accL, d.l, w * days);
      addAcc(accB, d.b, w * days);
    }
    const key = `${y}-${String(m).padStart(2, '0')}`;
    accL.outage_h = outageHours(events, key, cfg);
    const rec = toRecord(accL, accB, cfg.household.tariff.fixed_perMonth, capCredit(cfg));
    months.push({ month: key, ...rec });
    const fixed = cfg.household.tariff.fixed_perMonth;
    seasonal.set(String(m).padStart(2, '0'), { lumen: (rec.bill - fixed) / days, base: (rec.baselineBill - fixed) / days });
  }
  return { months, seasonal };
}

function buildDays(cfg: CityConfig, seed: number, settings: Settings, anchor: string, events: readonly OutageEvent[]): { days: DayRecord[]; money: DayMoney[] } {
  const first = addDays(anchor, -30);
  const tempFor = (date: string): number => {
    const { y, m, d } = parseDate(date);
    return climateTemp(cfg, m, d, daysInMonth(y, m)) + 1.5 * normal(rng(seedOf(seed, cfg.id, date, 'tday')));
  };
  const truthFor = (d: string): DayTruth => makeTruth(cfg, d, { sky: 'auto', snow: false, tMean: tempFor(d), tAmp: cfg.tempAmp, seed });
  const world = new World(cfg.id, 'average', seed, truthFor);
  const days: DayRecord[] = [];
  const money: DayMoney[] = [];
  for (let i = 0; i < 30; i++) {
    const date = addDays(first, i);
    const run = periodicDay(world, cfg, date, settings, tempFor(date), false);
    const { y, m } = parseDate(date);
    run.l.outage_h = outageHours(events, date, cfg);
    const rec = toRecord(run.l, run.b, cfg.household.tariff.fixed_perMonth / daysInMonth(y, m), capCredit(cfg));
    days.push({ date, ...rec });
    money.push({ date, importCost: run.l.importCost, exportCredit: run.l.exportCredit, baseImportCost: run.b.importCost,
      baseExportCredit: run.b.exportCredit, import_kWh: run.l.import, export_kWh: run.l.export });
  }
  return { days, money };
}

export function defaultSettings(city: CityId): Settings {
  return {
    strategy: 'smart', reserve_pct: CITIES[city].reserve_pct, evTarget_pct: 80, evDeparture_hhmm: '07:45', v2hEnabled: true,
    v2hFloor_pct: 30, stormGuard: true, stormEvTarget_pct: 90, shedGoal: 'restore', overrides: {}, evStayHomeInOutage: false,
  };
}

export function buildHistory(city: CityId, dayType: DayType, seed: number): History {
  const key = `${city}|${dayType}|${seed}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const cfg = CITIES[city];
  const anchor = ANCHOR[dayType];
  const settings = defaultSettings(city);
  const events = buildEvents(city, anchor, seed, settings);
  const { months, seasonal } = buildMonths(cfg, seed, settings, anchor, events);
  const { days, money } = buildDays(cfg, seed, settings, anchor, events);
  const h: History = { months, days, dayMoney: money, events, seasonal };
  cache.set(key, h);
  return h;
}
