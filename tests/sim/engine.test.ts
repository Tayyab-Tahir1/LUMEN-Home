import { describe, expect, it } from 'vitest';
import type { CityId, DayType, SimSnapshot } from '../../src/shared/contract';
import { CITIES } from '../../src/sim/cities';
import { createEngine, type Engine } from '../../src/sim/engine';
import { etaBatt } from '../../src/sim/house';
import { createSimulation } from '../../src/sim/index';
import { assertSnapshotInvariants } from '../shared/invariants';

const HOUR_MS = 3_600_000;
const TICK_MS = 250;

/** Advance `hours` of sim time at 3600× (one tick = 15 sim minutes). */
function run(e: Engine, hours: number, each?: (snap: SimSnapshot) => void): void {
  const ticks = Math.round(hours * 4);
  for (let i = 0; i < ticks; i++) {
    const { snap } = e.tick(TICK_MS);
    each?.(snap);
  }
}

const LONG = 60_000;

describe('engine: 48 h at 3600× with checkFlows on every substep (SPEC §5)', () => {
  const cases: Array<[CityId, DayType]> = [['tallinn', 'winter'], ['helsinki', 'summer'], ['valencia', 'average'], ['lviv', 'winter']];
  for (const [city, dayType] of cases) {
    it(`${city} ${dayType}: zero invariant violations, snapshot invariants, closed battery and node ledgers`, () => {
      const e = createEngine({ city, dayType, speed: 3600, startLocalHour: 6, assert: true });
      const d0 = e.diagnostics();
      run(e, 48, assertSnapshotInvariants);
      const d1 = e.diagnostics();
      expect(d1.violations).toEqual([]);
      expect(d1.substeps).toBeGreaterThanOrEqual(48 * 60);
      const d = (k: keyof typeof d1.life): number => d1.life[k] - d0.life[k];
      // SPEC §5 #4: ΔE_batt = η_c·∫in − ∫out/η_d (η only inside SoC).
      const eta = etaBatt(CITIES[city]);
      expect(Math.abs(d1.battE - d0.battE - (eta * d('battIn') - d('battOut') / eta))).toBeLessThan(1e-6);
      // Node balance over the whole run: sources = sinks.
      const sources = d('pv') + d('import') + d('battOut') + d('v2h');
      const sinks = d('home') + d('ev') + d('export') + d('battIn');
      expect(Math.abs(sources - sinks)).toBeLessThan(1e-6);
      expect(d('import')).toBeGreaterThanOrEqual(0);
      expect(d('export')).toBeGreaterThanOrEqual(0);
      // Lumen never costs more than the rules baseline over the same 48 h, on the same truth.
      const cost = d1.life.importCost - d1.life.exportCredit - (d0.life.importCost - d0.life.exportCredit);
      const base = d1.lifeBase.importCost - d1.lifeBase.exportCredit - (d0.lifeBase.importCost - d0.lifeBase.exportCredit);
      expect(cost).toBeLessThanOrEqual(base + 0.05 * Math.abs(base) + 0.05);
    }, LONG);
  }
});

describe('engine: SPEC §5 #1–#3 and #8 from 1-minute snapshots', () => {
  it('substeps ≤ 60 s; ΣDayTotals.import = ∫grid>* dt; home and PV splits; same PV truth for the baseline', () => {
    const fast = createEngine({ city: 'helsinki', speed: 3600 });
    const n0 = fast.diagnostics().substeps;
    fast.tick(TICK_MS);
    expect(fast.diagnostics().substeps - n0).toBe(15);
    const e = createEngine({ city: 'tallinn', dayType: 'average', speed: 60, startLocalHour: 6, assert: true });
    const today0 = e.snapshot().today;
    const d0 = e.diagnostics();
    let imp = 0;
    let exp = 0;
    let pv = 0;
    for (let i = 0; i < 16 * 60; i++) {
      const { snap } = e.tick(1000);
      const f = snap.flows_kW;
      imp += (f['grid>home'] + f['grid>battery'] + f['grid>ev']) / 60;
      exp += (f['pv>grid'] + f['battery>grid']) / 60;
      pv += snap.pv.kW / 60;
      expect(Math.abs(snap.pv.kW + snap.pv.curtailed_kW - snap.pv.avail_kW)).toBeLessThan(1e-9);
      const h = snap.home;
      expect(Math.abs(h.served_kW - (h.demand_kW - h.shed_kW - h.unserved_kW))).toBeLessThan(1e-9);
    }
    const today = e.snapshot().today;
    expect(today.import_kWh - today0.import_kWh).toBeCloseTo(imp, 9);
    expect(today.export_kWh - today0.export_kWh).toBeCloseTo(exp, 9);
    expect(today.pv_kWh - today0.pv_kWh).toBeCloseTo(pv, 9);
    for (const t of [today, e.snapshot().todayBaseline]) {
      for (const k of ['selfSufficiency_pct', 'selfConsumption_pct'] as const) {
        expect(t[k]).toBeGreaterThanOrEqual(0);
        expect(t[k]).toBeLessThanOrEqual(100);
      }
    }
    expect(today.selfSufficiency_pct).not.toBeCloseTo(today.selfConsumption_pct, 1);
    const d1 = e.diagnostics();
    const avail = (a: typeof d1.life, b: typeof d1.life): number => a.pv + a.curtailed - b.pv - b.curtailed;
    expect(avail(d1.life, d0.life)).toBeCloseTo(avail(d1.lifeBase, d0.lifeBase), 6);
    expect(d1.violations).toEqual([]);
  }, LONG);
});

describe('engine: clock, pause and determinism', () => {
  it('advances sim time by wall × speed and freezes when paused', () => {
    const e = createEngine({ city: 'tallinn', speed: 60 });
    const t0 = e.snapshot().ts_ms;
    const s1 = e.tick(1000).snap;
    expect(s1.ts_ms - t0).toBe(60_000);
    e.apply({ type: 'setPaused', paused: true }, 'console');
    const s2 = e.tick(1000).snap;
    expect(s2.ts_ms).toBe(s1.ts_ms);
    expect(s2.seq).toBe(s1.seq + 1);
    e.apply({ type: 'setPaused', paused: false }, 'console');
    e.apply({ type: 'setSpeed', speed: 3600 }, 'console');
    expect(e.tick(TICK_MS).snap.ts_ms - s2.ts_ms).toBe(900_000);
  });

  it('same options and seed ⇒ identical snapshots and slow state', () => {
    const a = createEngine({ city: 'valencia', dayType: 'summer', seed: 42, speed: 3600 });
    const b = createEngine({ city: 'valencia', dayType: 'summer', seed: 42, speed: 3600 });
    run(a, 12);
    run(b, 12);
    expect(JSON.stringify(a.snapshot())).toBe(JSON.stringify(b.snapshot()));
    const sa = a.slowState();
    const sb = b.slowState();
    expect(JSON.stringify({ ...sa, plan: { ...sa.plan, solve_ms: 0 } })).toBe(JSON.stringify({ ...sb, plan: { ...sb.plan, solve_ms: 0 } }));
    const c = createEngine({ city: 'valencia', dayType: 'summer', seed: 43, speed: 3600 });
    run(c, 12);
    expect(JSON.stringify(c.snapshot())).not.toBe(JSON.stringify(a.snapshot()));
  }, LONG);

  it('the index facade exports the real engine with 12 months, 30 days and events', () => {
    const sim = createSimulation({ city: 'lviv' });
    const slow = sim.slowState();
    expect(slow.months).toHaveLength(12);
    expect(slow.days).toHaveLength(30);
    expect(slow.events.length).toBeGreaterThan(0);
    expect(slow.plan.batt_kW).toHaveLength(72);
    expect(slow.forecast.pv_kW.p50).toHaveLength(144);
    expect(sim.chatContext().length).toBeLessThanOrEqual(1536);
  });
});

describe('engine: supervisor checks', () => {
  it('slowRev never goes backwards across ticks, reset, setCity and setDayType', () => {
    const e = createEngine({ city: 'tallinn', speed: 3600 });
    let last = e.snapshot().slowRev;
    const check = (): void => {
      const now = e.snapshot().slowRev;
      expect(now).toBeGreaterThanOrEqual(last);
      expect(e.slowState().rev).toBe(now);
      last = now;
    };
    run(e, 3, check);
    for (const cmd of [
      { type: 'reset' } as const, { type: 'setCity', city: 'lviv' } as const, { type: 'setDayType', dayType: 'winter' } as const,
      { type: 'reset', seed: 9 } as const,
    ]) {
      const before = e.snapshot().slowRev;
      expect(e.apply(cmd, 'console').ok).toBe(true);
      const { snap, changed } = e.tick(TICK_MS);
      expect(snap.slowRev).toBeGreaterThan(before);
      expect(changed.length).toBeGreaterThan(0);
      check();
      run(e, 1, check);
    }
  }, LONG);

  it('a rebuild keeps the local hour, speed and pause state', () => {
    const e = createEngine({ city: 'tallinn', speed: 300, startLocalHour: 14.5 });
    e.apply({ type: 'setPaused', paused: true }, 'console');
    e.apply({ type: 'setCity', city: 'valencia' }, 'console');
    const s = e.snapshot();
    expect(s.city).toBe('valencia');
    expect(s.currency).toBe('EUR');
    expect(s.localHour).toBeCloseTo(14.5, 1);
    expect(s.speed).toBe(300);
    expect(s.paused).toBe(true);
    e.apply({ type: 'setCity', city: 'lviv' }, 'console');
    expect(e.snapshot().currency).toBe('UAH');
  });

  const jumpCases: Array<[CityId, DayType]> = [['tallinn', 'average'], ['tallinn', 'winter'], ['helsinki', 'winter'], ['valencia', 'summer'], ['lviv', 'average']];
  for (const [city, dayType] of jumpCases) {
    it(`jumpTo +24 h with the grid up keeps the battery ≥ reserve − 0.5 % at every substep (${city} ${dayType})`, () => {
      const e = createEngine({ city, dayType, startLocalHour: 17, assert: true });
      const hour = e.snapshot().localHour;
      const t0 = e.snapshot().ts_ms;
      expect(e.apply({ type: 'jumpTo', localHour: Math.floor(hour * 100) / 100 }, 'console').ok).toBe(true);
      const snap = e.snapshot();
      expect(snap.ts_ms - t0).toBeGreaterThan(23.9 * HOUR_MS);
      expect(snap.grid.up).toBe(true);
      const d = e.diagnostics();
      expect(d.violations).toEqual([]);
      expect(d.minSocUp_pct).toBeGreaterThanOrEqual(snap.battery.reserve_pct - 0.5);
    }, LONG);
  }

  it('jumpTo with a raised reserve still never dips below it', () => {
    const e = createEngine({ city: 'tallinn', dayType: 'average', startLocalHour: 12 });
    run(e, 0.25);
    // Raised from 20 % to just under the battery's level after the warm start (≈ 44 % at noon).
    expect(e.snapshot().battery.soc_pct).toBeGreaterThan(40);
    e.apply({ type: 'setReserve', pct: 40 }, 'desktop');
    e.apply({ type: 'jumpTo', localHour: 20 }, 'console');
    e.apply({ type: 'jumpTo', localHour: 19.5 }, 'console');
    expect(e.snapshot().battery.soc_pct).toBeGreaterThanOrEqual(39.5);
    expect(e.diagnostics().minSocUp_pct).toBeGreaterThanOrEqual(39.5);
    expect(e.diagnostics().violations).toEqual([]);
  }, LONG);
});
