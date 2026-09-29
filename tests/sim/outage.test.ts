import { describe, expect, it } from 'vitest';
import type { CityId, DayType, ShedLevel, Weather } from '../../src/shared/contract';
import { createEngine } from '../../src/sim/engine';
import { outageStartSoc } from '../../src/sim/events';
import { buildForecast, F_POINTS, pvP50 } from '../../src/sim/forecast';
import { aggregate, buildHorizon, H_STEP_MS } from '../../src/sim/horizon';
import { createLoadState } from '../../src/sim/load';
import { AUTONOMY_CAP_H, computeAutonomy, goalTime, shedIdsFor, simulateIsland, type IslandStart } from '../../src/sim/outage';
import { addDays, localToUtc } from '../../src/sim/time';
import { World } from '../../src/sim/world';

const HOUR_MS = 3_600_000;
const MAX = (AUTONOMY_CAP_H * HOUR_MS) / H_STEP_MS;
const LONG = 60_000;

function start(city: CityId, dayType: DayType, hour: number, socPct: number, evPct = 60, plugged = true, weather: Weather | null = null): IslandStart {
  const w = new World(city, dayType, 3);
  if (weather) w.setOverride(weather);
  const t0 = localToUtc(w.anchor, hour, city);
  const load = createLoadState(w.cfg, w.specs, w.cfg.dayTemp[dayType].mean, w.anchor);
  const h = buildHorizon(w, load, {}, t0, 73);
  const hh = w.cfg.household;
  return {
    cfg: w.cfg, specs: w.specs, h, pv: pvP50(w.cfg, w.seed, h), i0: 0, load, battE: (socPct / 100) * hh.battery.cap_kWh,
    evE: (evPct / 100) * hh.ev.cap_kWh, plugged, v2hFloorE: 0.3 * hh.ev.cap_kWh, overrides: {},
  };
}

/** Step index of a local time `dayOffset` days after the start day. */
function stepAt(s: IslandStart, dayOffset: number, hour: number): number {
  const t = localToUtc(addDays(s.h.date[0] ?? '', dayOffset), hour, s.cfg.id);
  return Math.round((t - s.h.t0) / H_STEP_MS);
}

function withPv(s: IslandStart, runs: Array<[number, number, number]>): IslandStart {
  const pv = new Float64Array(s.h.n);
  for (const [day, from, to] of runs) pv.fill(12, Math.max(0, stepAt(s, day, from)), stepAt(s, day, to));
  return { ...s, pv };
}

const LEVELS: ShedLevel[] = [0, 1, 2, 3, 4, 5];

describe('island simulation and autonomy (SPEC §3.6)', () => {
  it('autonomy grows with shedding level and with stored energy', () => {
    for (const [city, dayType] of [['tallinn', 'winter'], ['helsinki', 'winter'], ['lviv', 'winter']] as const) {
      const s = start(city, dayType, 20, 60);
      const hours = LEVELS.map((L) => simulateIsland(s, L, false, true, MAX).hours);
      for (let i = 1; i < hours.length; i++) expect(hours[i]).toBeGreaterThanOrEqual((hours[i - 1] ?? 0) - 1 / 12);
      expect(hours[5]).toBeGreaterThan(hours[0] ?? 0);
      const low = simulateIsland(start(city, dayType, 20, 30), 3, false, true, MAX).hours;
      expect(low).toBeLessThanOrEqual(hours[3] ?? 0);
    }
  }, LONG);

  it('as-is ≤ smart shedding ≤ smart + car, all ≤ 72 h; display levels last the look-ahead, the live level the goal', () => {
    for (const [city, dayType] of [['tallinn', 'winter'], ['tallinn', 'average'], ['helsinki', 'winter'], ['valencia', 'summer'], ['lviv', 'winter']] as const) {
      const s = start(city, dayType, 20, 55);
      const a = computeAutonomy(s, 'sunrise', null, true, {});
      expect(a.asIs_h).toBeLessThanOrEqual(a.shed_h + 1e-9);
      expect(a.shed_h).toBeLessThanOrEqual(a.shedEv_h + 1e-9);
      expect(a.shedEv_h).toBeLessThanOrEqual(AUTONOMY_CAP_H);
      expect(a.level[0]).toBe(0);
      expect(a.level[2]).toBeLessThanOrEqual(a.level[1]);
      // Display level = the lightest level that lasts the whole look-ahead (else the longest-lasting one).
      const Ls = a.level[1];
      expect(simulateIsland(s, Ls, false, true, MAX).hours).toBeCloseTo(a.shed_h, 9);
      if (a.shed_h >= AUTONOMY_CAP_H && Ls > 0) expect(simulateIsland(s, (Ls - 1) as ShedLevel, false, true, MAX).steps).toBeLessThan(MAX);
      const goalSteps = Math.ceil(((a.goal_ms ?? 0) - s.h.t0) / H_STEP_MS);
      const goalH = (goalSteps * H_STEP_MS) / HOUR_MS;
      expect(a.reaches[1]).toBe(a.shed_h + 1e-9 >= goalH);
      // Live level = the lightest level that reaches the goal (with the car, which is plugged and above its floor).
      const L = a.liveLevel;
      if (simulateIsland(s, L, true, true, goalSteps).steps >= goalSteps && L > 0) {
        expect(simulateIsland(s, (L - 1) as ShedLevel, true, true, goalSteps).steps).toBeLessThan(goalSteps);
      }
      expect(L).toBeLessThanOrEqual(a.level[2]);
      expect(a.shedIds).toEqual(shedIdsFor(s.specs, L, {}));
    }
  }, LONG);

  it('Tallinn winter night: shedding at least doubles as-is autonomy; with the car Lumen keeps more on', () => {
    const s = start('tallinn', 'winter', 20, 55);
    const a = computeAutonomy(s, 'sunrise', null, true, {});
    const noCar = computeAutonomy(s, 'sunrise', null, false, {});
    expect(a.shed_h).toBeGreaterThan(2 * a.asIs_h);
    expect(a.shedEv_h).toBeGreaterThanOrEqual(a.shed_h);
    expect(a.level[1]).toBeGreaterThanOrEqual(2);
    expect(a.liveLevel).toBeLessThan(noCar.liveLevel);
  }, LONG);

  it('without the car (unplugged or V2H off) the third number equals the second', () => {
    const a = computeAutonomy(start('helsinki', 'winter', 20, 55, 80, false), 'sunrise', null, true, {});
    expect(a.shedEv_h).toBe(a.shed_h);
    const b = computeAutonomy(start('helsinki', 'winter', 20, 55, 80, true), 'sunrise', null, false, {});
    expect(b.shedEv_h).toBe(b.shed_h);
    expect(b.level[2]).toBe(b.level[1]);
  }, LONG);

  it('goals: restore ETA, max = 72 h cap, sunrise = PV carries the house', () => {
    const s = start('valencia', 'summer', 21, 50);
    const t0 = s.h.t0;
    expect(goalTime(s, 'restore', t0 + 5 * HOUR_MS)).toEqual({ goal: 'restore', goal_ms: t0 + 5 * HOUR_MS });
    expect(goalTime(s, 'max', null).goal_ms).toBe(t0 + 72 * HOUR_MS);
    const sun = goalTime(s, 'sunrise', null);
    expect(sun.goal).toBe('sunrise');
    const hours = ((sun.goal_ms ?? 0) - t0) / HOUR_MS;
    expect(hours).toBeGreaterThan(8);
    expect(hours).toBeLessThan(15);
  }, LONG);

  it('sunrise goal after an intraday cloud gap: the next sunrise, P50 PV carrying the house for 1 h, + 1 h (A5)', () => {
    const s = start('tallinn', 'average', 12, 50);
    // Noon under cloud, a 40-min sunny spell at 18:00, a 30-min one at 07:00 tomorrow, then sun from 09:00.
    const gap = withPv(s, [[0, 18, 18 + 2 / 3], [1, 7, 7.5], [1, 9, 15]]);
    expect(goalTime(gap, 'sunrise', null).goal_ms).toBe(s.h.t0 + stepAt(s, 1, 10) * H_STEP_MS);
    // Before 11:00 the sun later today counts.
    const m = start('tallinn', 'average', 6, 50);
    expect(goalTime(withPv(m, [[0, 8, 14]]), 'sunrise', null).goal_ms).toBe(m.h.t0 + stepAt(m, 0, 9) * H_STEP_MS);
    // The real P50 at noon: tomorrow morning, never this afternoon.
    const real = goalTime(s, 'sunrise', null).goal_ms ?? 0;
    expect(real).toBeGreaterThan(s.h.t0 + stepAt(s, 1, 0) * H_STEP_MS);
    expect(real).toBeLessThan(s.h.t0 + stepAt(s, 1, 14) * H_STEP_MS);
  });

  it('autonomy and live shedding come from the forecast P50, never the true future (M4)', () => {
    const s = start('tallinn', 'average', 8, 40, 60, true);
    const a = computeAutonomy(s, 'sunrise', null, true, {});
    const blind: IslandStart = { ...s, h: { ...s.h, pv: new Float64Array(s.h.n) } };
    expect(computeAutonomy(blind, 'sunrise', null, true, {})).toEqual(a);
    // The island's 5-min P50 is the published 15-min forecast P50 before averaging (same errors, same σ).
    const f = buildForecast(s.cfg, 3, s.h, s.h.t0, 1).forecast;
    const p50 = aggregate(s.pv, 3, F_POINTS);
    for (let j = 0; j < F_POINTS; j++) expect(p50[j]).toBeCloseTo(f.pv_kW.p50[j] ?? NaN, 9);
  });

  it('managed island serves everything while energy lasts; an unmanaged one trips on overload; critical loads are never shed by level', () => {
    const s = start('tallinn', 'winter', 18, 90);
    const managed = simulateIsland(s, 0, false, true, 24, false);
    expect(managed.unserved).toBeLessThanOrEqual(1e-9);
    const drained = simulateIsland(s, 0, false, true, 72, false);
    expect(drained.unserved).toBeGreaterThan(0);
    expect(drained.endBattE).toBeCloseTo(0.05 * s.cfg.household.battery.cap_kWh, 6);
    // Saturday sauna (7 kW) + cooking exceed the 8 kW battery inverter: as-is trips with a nearly full battery.
    const sat = start('tallinn', 'average', 20, 90);
    const asIs = simulateIsland(sat, 0, false, false, MAX);
    const lumen = simulateIsland(sat, 0, false, true, MAX);
    expect(asIs.hours).toBeLessThan(72);
    expect(asIs.endBattE).toBeGreaterThan(0.5 * sat.cfg.household.battery.cap_kWh);
    expect(lumen.hours).toBeGreaterThan(asIs.hours);
    const L5 = shedIdsFor(s.specs, 5, {});
    for (const spec of s.specs) if (spec.tier === 'critical') expect(L5).not.toContain(spec.id);
    expect(shedIdsFor(s.specs, 5, { tv: 'protect' })).not.toContain('tv');
    const L1 = shedIdsFor(s.specs, 1, {});
    for (const id of L1) expect(s.specs.find((x) => x.id === id)?.deferrable).toBe(true);
  }, LONG);

  it('less sun never shows more backup hours: snow ≤ overcast for all three numbers (H2)', () => {
    for (const hour of [8, 13, 20]) {
      for (const soc of [30, 55, 90]) {
        const ov = computeAutonomy(start('tallinn', 'winter', hour, soc, 60, true, 'overcast'), 'sunrise', null, true, {});
        const sn = computeAutonomy(start('tallinn', 'winter', hour, soc, 60, true, 'snow'), 'sunrise', null, true, {});
        expect(sn.asIs_h).toBeLessThanOrEqual(ov.asIs_h + 1e-9);
        expect(sn.shed_h).toBeLessThanOrEqual(ov.shed_h + 1e-9);
        expect(sn.shedEv_h).toBeLessThanOrEqual(ov.shedEv_h + 1e-9);
      }
    }
  }, LONG);

  it('the live engine: switching overcast → snow never raises the displayed backup hours (H2)', () => {
    const e = createEngine({ city: 'tallinn', dayType: 'winter', speed: 300 });
    e.tick(250);
    const ov = e.snapshot().autonomy;
    e.apply({ type: 'setWeather', weather: 'snow' }, 'console');
    e.tick(250);
    const sn = e.snapshot().autonomy;
    expect(sn.asIs_h).toBeLessThanOrEqual(ov.asIs_h + 0.1);
    expect(sn.shed_h).toBeLessThanOrEqual(ov.shed_h + 0.1);
    expect(sn.shedEv_h).toBeLessThanOrEqual(ov.shedEv_h + 0.1);
  }, LONG);

  it('the island uses the battery down to the 5 % island floor, not the grid-up reserve', () => {
    const s = start('helsinki', 'winter', 20, 40);
    const r = simulateIsland(s, 0, false, true, MAX, false);
    expect(r.minSocPct).toBeGreaterThanOrEqual(5 - 1e-6);
    expect(r.minSocPct).toBeLessThan(10);
  }, LONG);
});

describe('history outages (M5)', () => {
  it('an unannounced history outage never starts with the battery below the backup reserve', () => {
    for (let m = 1; m <= 12; m++) {
      for (let h = 0; h < 24; h++) {
        expect(outageStartSoc(h, m, 40)).toBeGreaterThanOrEqual(0.4);
        expect(outageStartSoc(h, m, 20)).toBeGreaterThanOrEqual(0.2);
      }
    }
    expect(outageStartSoc(13, 7, 20)).toBe(0.8); // a summer afternoon keeps its typical charge
  });
});
