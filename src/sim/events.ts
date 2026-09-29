// 24-month outage & fault log per city (SPEC §3.7), seeded; metrics come from the island simulation with Lumen
// (shedding, V2H, pre-charge when the outage was announced) and without it (as-is).
import type { CityId, OutageCause, OutageEvent, Settings } from '../shared/contract';
import { CITIES, climateTemp, type CityConfig } from './cities';
import { islandRoute, schedAt, v2hFloorE } from './evsched';
import { buildHorizon, H_STEP_MS } from './horizon';
import { createLoadState } from './load';
import { AUTONOMY_CAP_H, computeAutonomy, simulateIsland, shedIdsFor, type IslandStart } from './outage';
import { rng, seedOf, uniform, type Rng } from './rng';
import { addDays, dayOfWeek, daysInMonth, HOUR_MS, localToUtc, parseDate } from './time';
import { makeTruth, type DayTruth } from './weather';
import { World } from './world';

interface EventSeed {
  date: string;
  hour: number;
  duration_h: number;
  cause: OutageCause;
  label: string;
  announced: boolean; // storm warning or published schedule → Lumen pre-charged
}

const MONTHS_STORM = [10, 11, 12, 1, 2];

function pickDate(r: Rng, from: string, to: string, months: readonly number[] | null, weekdayOnly = false): string {
  for (let tries = 0; tries < 400; tries++) {
    const span = Math.round((localToUtc(to, 0, 'tallinn') - localToUtc(from, 0, 'tallinn')) / 86_400_000);
    const d = addDays(from, Math.floor(r() * Math.max(1, span)));
    const { m } = parseDate(d);
    const dow = dayOfWeek(d);
    if (months && !months.includes(m)) continue;
    if (weekdayOnly && (dow === 0 || dow === 6)) continue;
    return d;
  }
  return from;
}

function seeds(city: CityId, from: string, to: string, r: Rng): EventSeed[] {
  const out: EventSeed[] = [];
  const storm = (duration_h: number): EventSeed => ({
    date: pickDate(r, from, to, MONTHS_STORM), hour: uniform(r, 14, 23), duration_h, cause: 'storm', label: 'Storm outage', announced: true,
  });
  const fault = (duration_h: number): EventSeed => ({
    date: pickDate(r, from, to, null), hour: uniform(r, 0, 24), duration_h, cause: 'fault', label: 'Local grid fault', announced: false,
  });
  if (city === 'tallinn') {
    out.push(storm(2.5), storm(7), fault(0.7));
    out.push({ date: pickDate(r, from, to, [5, 6, 7, 8, 9], true), hour: 9, duration_h: 3, cause: 'maintenance',
      label: 'Planned network maintenance', announced: true });
  } else if (city === 'helsinki') {
    out.push(storm(3), fault(0.4));
  } else if (city === 'valencia') {
    out.push({ date: '2025-04-28', hour: 12 + 33 / 60, duration_h: 10.1, cause: 'system', label: 'Iberian peninsula blackout', announced: false });
    out.push(fault(0.3));
    out.push({ date: pickDate(r, from, to, [9, 10, 11]), hour: uniform(r, 15, 21), duration_h: 1.2, cause: 'storm', label: 'Autumn storm outage', announced: true });
  } else {
    const clusters: Array<[string, string]> = [['2024-11-01', '2024-12-31'], ['2025-01-01', '2025-03-31'], ['2025-10-01', '2026-02-28']];
    const n = 40 + Math.floor(r() * 21);
    const queueStarts = [6, 10, 14, 18];
    for (let i = 0; i < n; i++) {
      const [a, b] = clusters[Math.floor(r() * clusters.length)] ?? ['2025-01-01', '2025-03-31'];
      out.push({ date: pickDate(r, a, b, null), hour: (queueStarts[Math.floor(r() * 4)] ?? 10) + (r() < 0.5 ? 0 : 1),
        duration_h: 2 + Math.floor(r() * 9) / 2, cause: 'scheduled', label: 'Scheduled outage · queue 3.2', announced: true });
    }
    for (const [a, b] of [['2024-11-15', '2024-12-20'], ['2025-01-05', '2025-02-10'], ['2025-12-01', '2026-01-31']] as const) {
      out.push({ date: pickDate(r, a, b, null), hour: uniform(r, 5, 20), duration_h: 6 + Math.floor(r() * 13) / 2,
        cause: 'emergency', label: 'Emergency outage', announced: false });
    }
  }
  return out.filter((e) => e.date >= from && e.date < to);
}

/** Typical state of charge before an unannounced outage, by local hour (self-consumption pattern). */
function typicalSoc(hour: number, month: number): number {
  const summer = month >= 4 && month <= 9;
  if (hour >= 11 && hour < 17) return summer ? 0.8 : 0.45;
  if (hour >= 17 && hour < 22) return summer ? 0.75 : 0.4;
  return summer ? 0.4 : 0.3;
}

/** Battery fraction at the start of an unannounced history outage: typical, never below the backup reserve. */
export function outageStartSoc(hour: number, month: number, reserve_pct: number): number {
  return Math.max(reserve_pct / 100, typicalSoc(hour, month));
}

function eventMetrics(cfg: CityConfig, seed: number, ev: EventSeed, settings: Settings, idx: number): OutageEvent {
  const { m, d, y } = parseDate(ev.date);
  const tMean = climateTemp(cfg, m, d, daysInMonth(y, m));
  const truthFor = (date: string): DayTruth => makeTruth(cfg, date, {
    sky: ev.cause === 'storm' && date === ev.date ? 'storm' : 'auto', snow: false, tMean, tAmp: cfg.tempAmp, seed,
  });
  const world = new World(cfg.id, 'average', seed, truthFor);
  const start = localToUtc(ev.date, ev.hour, cfg.id);
  const hours = Math.min(AUTONOMY_CAP_H, Math.max(ev.duration_h, 0.25));
  const load = createLoadState(cfg, world.specs, tMean, ev.date);
  const h = buildHorizon(world, load, {}, start, Math.ceil(hours) + 1);
  const hh = cfg.household;
  const sched = schedAt(cfg, settings.evDeparture_hhmm, start);
  const route = islandRoute(cfg, settings, sched, start, h.n, H_STEP_MS);
  const soc = outageStartSoc(ev.hour, m, settings.reserve_pct);
  const base: IslandStart = {
    cfg, specs: world.specs, h, pv: h.pv, i0: 0, load, battE: soc * hh.battery.cap_kWh, evE: 0.6 * hh.ev.cap_kWh,
    plugged: sched.plugged, v2hFloorE: route.floorE[0] ?? v2hFloorE(settings, cfg, start), overrides: {}, route,
  };
  const lumen: IslandStart = ev.announced
    ? { ...base, battE: hh.battery.cap_kWh, evE: Math.max(base.evE, (settings.stormEvTarget_pct / 100) * hh.ev.cap_kWh) }
    : base;
  const end = start + ev.duration_h * HOUR_MS;
  const steps = Math.max(1, Math.round((ev.duration_h * HOUR_MS) / (5 * 60_000)));
  const level = computeAutonomy(lumen, settings.shedGoal, ev.announced ? end : null, settings.v2hEnabled, {}).liveLevel;
  const withLumen = simulateIsland(lumen, level, settings.v2hEnabled, true, steps, false);
  const without = simulateIsland(base, 0, false, false, steps, false);
  return {
    id: `evt-${cfg.id}-${idx}`, start_ms: start, end_ms: end, duration_h: ev.duration_h, cause: ev.cause, label: ev.label,
    fromBattery_kWh: withLumen.fromBatt, fromEv_kWh: withLumen.fromEv, fromPv_kWh: withLumen.fromPv,
    shed: shedIdsFor(world.specs, level, {}), unserved_kWh: withLumen.unserved, minSoc_pct: withLumen.minSocPct,
    baselineUnserved_kWh: without.unserved, live: false,
  };
}

/** Past outages in [anchor − 24 months, anchor), newest first. */
export function buildEvents(city: CityId, anchor: string, seed: number, settings: Settings): OutageEvent[] {
  const { y, m, d } = parseDate(anchor);
  const from = `${y - 2}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const r = rng(seedOf(seed, city, anchor, 'events'));
  const cfg = CITIES[city];
  const at = (e: EventSeed): number => localToUtc(e.date, e.hour, city);
  const list = seeds(city, from, anchor, r).sort((a, b) => at(b) - at(a));
  return list.map((e, i) => eventMetrics(cfg, seed, e, settings, i));
}
