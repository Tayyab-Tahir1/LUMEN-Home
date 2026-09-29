import { describe, expect, it } from 'vitest';
import { appliancesFor } from '../../src/sim/appliances';
import { CITIES, type Season } from '../../src/sim/cities';
import type { CityId, DayType } from '../../src/shared/contract';
import { applyLevel, commitThermal, createLoadOut, createLoadState, evalLoads, specIndex, ST_DEFERRED, ST_SHED, type LoadOpts } from '../../src/sim/load';
import { cop, heatDemand } from '../../src/sim/thermal';
import { localToUtc } from '../../src/sim/time';
import { World } from '../../src/sim/world';

const opts = (o: Partial<LoadOpts> = {}): LoadOpts => ({
  level: 0, overrides: {}, avgWeek: false, pvSurplus_kW: 0, smart: false, cap_kW: null, ...o,
});

/** Natural household demand (kWh) over the scenario's anchor day, 1-min steps (the live engine's substep). */
function dayEnergy(city: CityId, dayType: DayType): number {
  const w = new World(city, dayType, 7);
  const cfg = w.cfg;
  const st = createLoadState(cfg, w.specs, cfg.dayTemp[dayType].mean, w.anchor);
  const out = createLoadOut(w.specs.length);
  const dhw = specIndex(w.specs, 'dhw');
  const boiler = specIndex(w.specs, 'boiler');
  const t0 = localToUtc(w.anchor, 0, city);
  let e = 0;
  for (let i = 0; i < 1440; i++) {
    const x = w.exo(t0 + i * 60_000 + 30_000);
    const env = { ts: x.ts, lt: x.lt, truth: x.truth, prevTruth: x.prevTruth, tOut: x.tOut, poa: x.poa, sunElev: x.sunElev };
    evalLoads(cfg, w.specs, env, st, opts(), out);
    e += out.total / 60;
    commitThermal(cfg, w.specs, { tOut: x.tOut, poa: x.poa, hour: x.lt.hour, date: x.lt.date }, st, out, 1, 1 / 60, dhw, boiler);
  }
  return e;
}

const SEASON: Record<DayType, Season> = { winter: 'winter', average: 'equinox', summer: 'summer' };

describe('loads and heat pump (SPEC §3.2)', () => {
  it('COP only on thermal: air-source clamps 1.5–5.5, ground-source ≈ 4.5', () => {
    expect(cop(CITIES.tallinn.heat, -30)).toBeGreaterThanOrEqual(1.5);
    expect(cop(CITIES.tallinn.heat, 30)).toBeLessThanOrEqual(5.5);
    expect(cop(CITIES.tallinn.heat, -8)).toBeCloseTo((0.45 * 308) / 43, 6);
    expect(cop(CITIES.helsinki.heat, -20)).toBeCloseTo((0.45 * 308) / (35 - 4.2), 6);
  });

  it('heat demand follows UA·ΔT and cools only where there is AC', () => {
    const tl = heatDemand(CITIES.tallinn.heat, 21, -8, 0, 21);
    expect(tl.q_kW).toBeCloseTo(0.17 * 29 - 0.35, 6);
    expect(tl.el_kW).toBeCloseTo(tl.q_kW / cop(CITIES.tallinn.heat, -8), 6);
    expect(heatDemand(CITIES.tallinn.heat, 26, 30, 0.8, 21).el_kW).toBe(0);
    const vl = heatDemand(CITIES.valencia.heat, 26, 32, 0.8, 21);
    expect(vl.cooling).toBe(true);
    expect(vl.el_kW).toBeGreaterThan(0);
  });

  const cases: Array<[CityId, DayType]> = [];
  for (const c of ['tallinn', 'helsinki', 'valencia', 'lviv'] as const) for (const d of ['winter', 'average', 'summer'] as const) cases.push([c, d]);
  it.each(cases)('%s %s: daily household energy (no EV) within ±25 pct of the SPEC §4 reference (A2)', (city, dayType) => {
    const ref = CITIES[city].homeRef_kWhPerDay[SEASON[dayType]];
    const e = dayEnergy(city, dayType);
    expect(e).toBeGreaterThanOrEqual(0.75 * ref);
    expect(e).toBeLessThanOrEqual(1.25 * ref);
  });

  it('shedding levels: deferrables deferred at L1, comfort shed at L2, only critical at L5', () => {
    const cfg = CITIES.helsinki;
    const specs = appliancesFor('helsinki');
    const st = createLoadState(cfg, specs, 0, '2026-09-23');
    const stat = new Float64Array(specs.length).map((_, i) => (specs[i]?.model.kind === 'heat' || specs[i]?.model.kind === 'dhw' ? 0 : 1));
    const env = { tOut: 0, poa: 0, hour: 19, date: '2026-09-23' };
    const out = createLoadOut(specs.length);
    const idx = (id: string): number => specs.findIndex((s) => s.id === id);
    applyLevel(cfg, specs, env, st, stat, 0, opts({ level: 1 }), out);
    expect(out.status[idx('dishwasher')]).toBe(ST_DEFERRED);
    expect(out.kW[idx('tv')]).toBe(1);
    applyLevel(cfg, specs, env, st, stat, 0, opts({ level: 2 }), out);
    expect(out.status[idx('sauna')]).toBe(ST_SHED);
    applyLevel(cfg, specs, env, st, stat, 0, opts({ level: 5 }), out);
    for (let i = 0; i < specs.length; i++) if (specs[i]?.tier !== 'critical') expect(out.kW[i]).toBe(0);
    expect(out.kW[idx('fridge')]).toBe(1);
    applyLevel(cfg, specs, env, st, stat, 0, opts({ level: 5, overrides: { tv: 'protect' } }), out);
    expect(out.kW[idx('tv')]).toBe(1);
  });

  it('Lumen island cap keeps Σ kW ≤ backup limit (comfort first, then essential)', () => {
    const cfg = CITIES.valencia;
    const specs = appliancesFor('valencia');
    const st = createLoadState(cfg, specs, 20, '2026-06-17');
    const stat = new Float64Array(specs.length).fill(1.5);
    const out = createLoadOut(specs.length);
    applyLevel(cfg, specs, { tOut: 20, poa: 0, hour: 12, date: '2026-06-17' }, st, stat, 0, opts({ cap_kW: cfg.household.backup_kW }), out);
    expect(out.total).toBeLessThanOrEqual(cfg.household.backup_kW + 1e-9);
    const fridge = specs.findIndex((s) => s.id === 'fridge');
    expect(out.kW[fridge]).toBe(1.5);
  });
});
