import { describe, expect, it } from 'vitest';
import type { CityId, DayType } from '../../src/shared/contract';
import { createEngine } from '../../src/sim/engine';
import { rollout, solvePlan, type DpProblem } from '../../src/sim/optimizer';
import { baselinePolicy, selfPolicy } from '../../src/sim/planning';

const K = 48;
const LONG = 60_000;

/** A 24 h, 30-min synthetic household: 10 kWh / 5 kW battery (RTE 90 %), 60 kWh car, 1 kW flat load, no PV. */
function problem(o: Partial<DpProblem> = {}): DpProblem {
  const fill = (v: number): Float64Array => new Float64Array(K).fill(v);
  const pImp = new Float64Array(K).map((_, k) => (k < 12 ? 0.08 : k >= 34 && k < 42 ? 0.45 : 0.2));
  return {
    t0: 0, K, dt_h: 0.5, pv: fill(0), load: fill(1), pImp, pExp: pImp.map((p) => p - 0.05), limit: fill(17),
    up: new Uint8Array(K).fill(1), plugged: new Uint8Array(K), trip: fill(0),
    battCap: 10, battCharge_kW: 5, battDischarge_kW: 5, etaB: Math.sqrt(0.9), reserveE: 2, islandFloorE: 0.5,
    inverter_kW: 8, backup_kW: 6, exportLimit_kW: 11, evCap: 60, evMaxE: 48, evCharger_kW: 11, evV2h_kW: 5, etaEv: 0.92,
    v2hFloorE: 18, v2hEnabled: false, evTargetE: 48, cDegB: 0.02, cDegEV: 0.03, lambda: 2.25, M: 1.35, stormStage: -1,
    Ms: 4.5, stormEvE: 54, termB: 0.15, termE: 0.07, b0: 3, e0: 30, Nb: 21, Ne: 21, ...o,
  };
}

const gridToBattery = (r: { gridIn_kWh: number[] }): number => r.gridIn_kWh.reduce((a, b) => a + b, 0);

describe('DP optimiser (SPEC §3.5)', () => {
  it('buys cheap night energy when the spread beats losses and wear, and uses it at the peak', () => {
    const p = problem();
    const r = solvePlan(p);
    const night = r.gridIn_kWh.slice(0, 12).reduce((a, b) => a + b, 0);
    expect(night).toBeGreaterThan(4);
    const peak = r.batt_kW.slice(34, 42).reduce((a, b) => a + b, 0);
    expect(peak).toBeLessThan(-4);
    const self = rollout(p, selfPolicy(p));
    expect(r.cost).toBeLessThan(self.cost - 0.2);
  });

  it('does not charge from the grid when spread × RTE does not cover wear (Lviv-like two-zone)', () => {
    const pImp = new Float64Array(K).map((_, k) => (k < 14 || k >= 46 ? 2.16 : 4.32));
    const p = problem({ pImp, pExp: new Float64Array(K), cDegB: 2.4, lambda: 21.6, M: 13, Ms: 43, termB: 1.5, termE: 1.9 });
    const r = solvePlan(p);
    expect(gridToBattery(r)).toBeLessThan(1e-9);
    expect(r.battMode).not.toContain('charge');
  });

  it('pre-charges ahead of a known outage window and keeps the house served through it', () => {
    const pImp = new Float64Array(K).map((_, k) => (k < 14 || k >= 46 ? 2.16 : 4.32));
    const up = new Uint8Array(K).fill(1).map((_, k) => (k >= 20 && k < 28 ? 0 : 1));
    const base = { pImp, pExp: new Float64Array(K), cDegB: 2.4, lambda: 21.6, M: 13, Ms: 43, termB: 1.5, termE: 1.9, b0: 2.2, load: new Float64Array(K).fill(1.2) };
    const withWindow = solvePlan(problem({ ...base, up }));
    expect(gridToBattery(withWindow)).toBeGreaterThan(3);
    expect(withWindow.soc_pct[20] ?? 0).toBeGreaterThan(55);
    for (let k = 20; k < 28; k++) expect(withWindow.grid_kW[k]).toBe(0);
    const served = withWindow.socEndE.slice(20, 28).every((b) => b >= 0.5 - 1e-9);
    expect(served).toBe(true);
    expect(gridToBattery(solvePlan(problem(base)))).toBeLessThan(1e-9);
  });

  it('the car reaches its target by departure and charges in the cheap hours', () => {
    const plugged = new Uint8Array(K).fill(1).map((_, k) => (k < 16 || k >= 36 ? 1 : 0));
    const trip = new Float64Array(K);
    trip[16] = 12;
    const r = solvePlan(problem({ plugged, trip, e0: 20 }));
    expect(r.evEndE[15] ?? 0).toBeGreaterThanOrEqual(48 - 0.6);
    const cheap = r.ev_kW.slice(0, 12).reduce((a, b) => a + b, 0) * 0.5;
    expect(cheap).toBeGreaterThan(0.8 * ((48 - 20) / 0.92));
    for (const e of r.evEndE) expect(e).toBeLessThanOrEqual(48 + 1e-6);
  });

  it('V2H covers the peak when enabled and never goes below the V2H floor', () => {
    const plugged = new Uint8Array(K).fill(1);
    const r = solvePlan(problem({ plugged, v2hEnabled: true, e0: 45, b0: 2 }));
    expect(r.evMode).toContain('v2h');
    for (const e of r.evEndE) expect(e).toBeGreaterThanOrEqual(18 - 1e-6);
  });

  it('Storm Guard: battery ≈ 100 % and the car at its storm target when the storm hits', () => {
    const plugged = new Uint8Array(K).fill(1);
    const r = solvePlan(problem({ stormStage: 24, plugged, evMaxE: 54, e0: 30 }));
    expect(r.soc_pct[24] ?? 0).toBeGreaterThanOrEqual(97);
    expect(r.evSoc_pct[24] ?? 0).toBeGreaterThanOrEqual(89);
  });

  it('grid-up plans never take the battery below the reserve', () => {
    const r = solvePlan(problem({ reserveE: 4, b0: 4 }));
    for (const s of r.soc_pct) expect(s).toBeGreaterThanOrEqual(40 - 0.5);
  });

  it('negative export prices: no battery discharge to the grid', () => {
    const pExp = new Float64Array(K).fill(-0.02);
    const r = solvePlan(problem({ pExp, pv: new Float64Array(K).fill(3), b0: 9 }));
    expect(r.steps.every((s) => s.bm !== 3)).toBe(true);
  });
});

describe('DP in the engine: plan vs baseline, all cities and day types', () => {
  const cases: Array<[CityId, DayType]> = [];
  for (const c of ['tallinn', 'helsinki', 'valencia', 'lviv'] as const) for (const d of ['average', 'summer', 'winter'] as const) cases.push([c, d]);
  it('plan cost ≤ baseline cost; reserve held while grid-up; Lviv (no winter queue) never charges from the grid; median solve < 100 ms', () => {
    const times: number[] = [];
    for (const [city, dayType] of cases) {
      const e = createEngine({ city, dayType, startLocalHour: 17 });
      const plan = e.slowState().plan;
      times.push(plan.solve_ms);
      expect(plan.batt_kW).toHaveLength(72);
      expect(plan.cost).toBeLessThanOrEqual(plan.baselineCost + 1e-6);
      const reserve = e.snapshot().battery.reserve_pct;
      // Grid-up stages never discharge below the reserve (known outage windows may use it; the battery refills after).
      plan.soc_pct.forEach((s, k) => {
        const next = plan.soc_pct[k + 1];
        if (plan.battMode[k] !== 'island' && next !== undefined) expect(next).toBeGreaterThanOrEqual(Math.min(s, reserve) - 0.5);
      });
      if (city === 'lviv' && dayType !== 'winter') expect(plan.battMode).not.toContain('charge');
    }
    times.sort((a, b) => a - b);
    expect(times[Math.floor(times.length / 2)] ?? 0).toBeLessThan(100);
  }, LONG);

  it('Tallinn winter: the plan charges from the grid in cheap hours', () => {
    const e = createEngine({ city: 'tallinn', dayType: 'winter', startLocalHour: 20 });
    expect(e.slowState().plan.battMode).toContain('charge');
  }, LONG);

  it('the baseline policy never uses V2H and charges the car on plug-in', () => {
    const plugged = new Uint8Array(K).fill(1);
    const p = problem({ plugged, v2hEnabled: true, e0: 20 });
    const r = rollout(p, baselinePolicy(p), true, false);
    expect(r.evMode).not.toContain('v2h');
    expect(r.evMode[0]).toBe('charge');
  });
});
