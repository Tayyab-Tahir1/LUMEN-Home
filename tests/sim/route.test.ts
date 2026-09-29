import { describe, expect, it } from 'vitest';
import type { CityId, DayType, Settings } from '../../src/shared/contract';
import { createEngine } from '../../src/sim/engine';
import { islandRoute, schedAt, tripKWh } from '../../src/sim/evsched';
import { pvP50 } from '../../src/sim/forecast';
import { defaultSettings } from '../../src/sim/history';
import { buildHorizon, H_STEP_MS } from '../../src/sim/horizon';
import { createLoadState } from '../../src/sim/load';
import { computeAutonomy, simulateIsland, type IslandStart } from '../../src/sim/outage';
import { addDays, localToUtc } from '../../src/sim/time';
import { World } from '../../src/sim/world';

const LONG = 120_000;

interface Case {
  s: IslandStart;
  settings: Settings;
  /** Steps from the start to a local time `dayOffset` days later. */
  stepsTo: (dayOffset: number, hour: number) => number;
}

/** Island start at `hour` on the (Monday) anchor day, the car on its routine (or `home` = assumed home all along). */
function routed(city: CityId, dayType: DayType, hour: number, socPct: number, evPct: number, patch: Partial<Settings> = {}): Case {
  const w = new World(city, dayType, 3);
  const settings = { ...defaultSettings(city), ...patch };
  const t0 = localToUtc(w.anchor, hour, city);
  const load = createLoadState(w.cfg, w.specs, w.cfg.dayTemp[dayType].mean, w.anchor);
  const h = buildHorizon(w, load, {}, t0, 73);
  const hh = w.cfg.household;
  const sched = schedAt(w.cfg, settings.evDeparture_hhmm, t0);
  const s: IslandStart = {
    cfg: w.cfg, specs: w.specs, h, pv: pvP50(w.cfg, w.seed, h), i0: 0, load, battE: (socPct / 100) * hh.battery.cap_kWh,
    evE: (evPct / 100) * hh.ev.cap_kWh, plugged: sched.plugged, v2hFloorE: (settings.v2hFloor_pct / 100) * hh.ev.cap_kWh, overrides: {},
    route: islandRoute(w.cfg, settings, sched, t0, h.n, H_STEP_MS),
  };
  const stepsTo = (dayOffset: number, hr: number): number => Math.round((localToUtc(addDays(w.anchor, dayOffset), hr, city) - t0) / H_STEP_MS);
  return { s, settings, stepsTo };
}

const home = (s: IslandStart): IslandStart => ({ ...s, plugged: true, route: undefined });

describe('the backup forecast follows the car routine (item 5)', () => {
  it('the route: home until 07:45, away with the trip energy, back at 17:45', () => {
    const { s, stepsTo } = routed('tallinn', 'winter', 20, 52, 59);
    const r = s.route;
    if (!r) throw new Error('no route');
    const dep = stepsTo(1, 7.75);
    const ret = stepsTo(1, 17.75);
    expect(r.plugged[dep - 1]).toBe(1);
    expect(r.plugged[dep]).toBe(0);
    expect(r.plugged[ret - 1]).toBe(0);
    expect(r.plugged[ret]).toBe(1);
    expect(r.trip[dep]).toBeCloseTo(tripKWh(s.cfg, localToUtc('2025-12-16', 7.75, 'tallinn')), 9);
    expect(r.trip.filter((x) => x > 0)).toHaveLength(3); // Tue, Wed, Thu mornings in the 72 h look-ahead
  });

  it('Tallinn weekday outage at 20:00: "+ car" ≤ the car assumed home, and V2H stops at 07:45 until 17:45', () => {
    const { s, stepsTo } = routed('tallinn', 'winter', 20, 52, 59);
    const a = computeAutonomy(s, 'sunrise', null, true, {});
    const b = computeAutonomy(home(s), 'sunrise', null, true, {});
    expect(a.shedEv_h).toBeLessThanOrEqual(b.shedEv_h + 1e-9);
    expect(a.shedEv_h).toBeGreaterThan(a.shed_h);
    const L = a.level[2];
    const dep = stepsTo(1, 7.75);
    const ret = stepsTo(1, 17.75);
    const toDep = simulateIsland(s, L, true, true, dep, false);
    const toRet = simulateIsland(s, L, true, true, ret, false);
    expect(toDep.fromEv).toBeGreaterThan(1);
    expect(toRet.fromEv).toBeCloseTo(toDep.fromEv, 9); // the car is away: nothing more from it
    // Assumed home, the car would have kept covering the house through the day.
    expect(simulateIsland(home(s), L, true, true, ret, false).fromEv).toBeGreaterThan(toRet.fromEv + 1);
  }, LONG);

  it('car away at 16:00, back at 17:45: "+ car" > "smart shedding" while the house is still running at 17:45', () => {
    const { s, stepsTo } = routed('tallinn', 'winter', 16, 60, 59);
    expect(s.plugged).toBe(false);
    const a = computeAutonomy(s, 'sunrise', null, true, {});
    expect(a.shed_h).toBeGreaterThan((stepsTo(0, 17.75) * H_STEP_MS) / 3_600_000);
    expect(a.shedEv_h).toBeGreaterThan(a.shed_h + 1);
  }, LONG);

  it('the live engine: at 16:00 on a weekday the away car already counts in "+ the car"', () => {
    const e = createEngine({ city: 'tallinn', dayType: 'winter', speed: 60, startLocalHour: 16 });
    const snap = e.snapshot();
    expect(snap.ev.plugged).toBe(false);
    expect(snap.autonomy.shedEv_h).toBeGreaterThan(snap.autonomy.shed_h + 1);
  }, LONG);

  it('the live engine drives the car away at 07:45 during an outage by default, like the forecast', () => {
    const e = createEngine({ city: 'tallinn', dayType: 'winter', speed: 1800, startLocalHour: 20 });
    expect(e.apply({ type: 'startOutage', durationH: null, at: 'now' }, 'console').ok).toBe(true);
    let snap = e.snapshot();
    for (let i = 0; i < 2_000 && (snap.localHour >= 20 || snap.localHour < 7.8); i++) snap = e.tick(250).snap;
    expect(snap.grid.up).toBe(false);
    expect(snap.ev.plugged).toBe(false);
    expect(snap.flows_kW['ev>home']).toBe(0);
  }, LONG);
});
