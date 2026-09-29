import { describe, expect, it } from 'vitest';
import type { CityId, DayType, SimSnapshot } from '../../src/shared/contract';
import { CITIES } from '../../src/sim/cities';
import { createEngine } from '../../src/sim/engine';
import { O_IMPORT, O_LEN } from '../../src/sim/flows';
import { etaBatt, EV_ETA } from '../../src/sim/house';
import { addRolling, BUCKET_MS, last24, newRolling, type Stores } from '../../src/sim/rolling';

const HOUR_MS = 3_600_000;
const LONG = 240_000;

type Last24 = NonNullable<SimSnapshot['last24']>;

function last24Of(s: SimSnapshot): Last24 {
  const l = s.last24;
  if (!l) throw new Error('last24 missing');
  return l;
}

describe('warm start: the engine simulates the preceding 24 h (A3)', () => {
  it('creation: last24 spans the trailing 24 h, today runs since local midnight, the car keeps its weekday schedule', () => {
    const e = createEngine({ city: 'tallinn', dayType: 'average' });
    const s = e.snapshot();
    const l = last24Of(s);
    expect(l.from_ms).toBe(s.ts_ms - 24 * HOUR_MS);
    // 17:30 on a Wednesday: 17.5 h of household use since midnight, the car still on its way home (back 17:45).
    expect(s.localHour).toBeCloseTo(17.5, 6);
    expect(s.today.home_kWh).toBeGreaterThan(5);
    expect(s.ev.plugged).toBe(false);
    const t = s.today;
    expect(Math.abs(t.pv_kWh + t.import_kWh + t.battOut_kWh + t.v2h_kWh - (t.home_kWh + t.ev_kWh + t.battIn_kWh + t.export_kWh))).toBeLessThan(1e-6);
    // History ends the day before; the warm-up never duplicates a history day.
    const days = e.slowState().days;
    expect(new Set(days.map((d) => d.date)).size).toBe(days.length);
  });

  it('ledger closure across the warm-start boundary; last24 = the life ledger of the warm-up, then rolls exactly', () => {
    const e = createEngine({ city: 'tallinn', dayType: 'winter', speed: 3600, assert: true });
    const d0 = e.diagnostics();
    const cost = (d: typeof d0): number => d.life.importCost - d.life.exportCredit;
    const base = (d: typeof d0): number => d.lifeBase.importCost - d.lifeBase.exportCredit;
    expect(last24Of(e.snapshot()).cost).toBeCloseTo(cost(d0), 9);
    expect(last24Of(e.snapshot()).baselineCost).toBeCloseTo(base(d0), 9);
    const history: Array<{ ts: number; cost: number; base: number }> = [{ ts: e.snapshot().ts_ms, cost: cost(d0), base: base(d0) }];
    for (let i = 0; i < 30 * 4; i++) {
      const snap = e.tick(250).snap;
      const d = e.diagnostics();
      history.push({ ts: snap.ts_ms, cost: cost(d), base: base(d) });
      const ago = history.find((h) => h.ts === snap.ts_ms - 24 * HOUR_MS);
      if (ago) {
        expect(last24Of(snap).cost).toBeCloseTo(cost(d) - ago.cost, 6);
        expect(last24Of(snap).baselineCost).toBeCloseTo(base(d) - ago.base, 6);
      }
    }
    const d1 = e.diagnostics();
    const eta = etaBatt(CITIES.tallinn);
    expect(Math.abs(d1.battE - d1.warm.battE0 - (eta * d1.life.battIn - d1.life.battOut / eta))).toBeLessThan(1e-6);
    const l = d1.life;
    expect(Math.abs(l.pv + l.import + l.battOut + l.v2h - (l.home + l.ev + l.export + l.battIn))).toBeLessThan(1e-6);
    expect(d1.violations).toEqual([]);
  }, LONG);
});

describe('rolling 24 h comparison (A3)', () => {
  it('energy bought for later counts at the cheapest price of the window, not as a loss', () => {
    const r = newRolling();
    const flow = (importKW: number): Float64Array => { const f = new Float64Array(O_LEN); f[O_IMPORT] = importKW; return f; };
    const st = (evL: number, evB: number): Stores => ({ battL: 5, evL, battB: 5, evB, etaB: 0.9, etaEv: EV_ETA });
    const t0 = 1_000 * BUCKET_MS;
    // Both sides pay 0.30 for the house all day; at 0.10 Lumen charges the car 11 kWh (AC) the baseline has not yet.
    for (let k = 0; k < 287; k++) addRolling(r, t0 + k * BUCKET_MS, flow(1), flow(1), 0.3, 0, 1 / 12, st(20, 20));
    addRolling(r, t0 + 287 * BUCKET_MS, flow(1 + 132), flow(1), 0.1, 0, 1 / 12, st(20, 20));
    const l = last24(r, false, st(20 + 11 * EV_ETA, 20));
    expect(l.baselineCost - l.cost).toBeCloseTo(-1.1, 9);
    expect(l.savings).toBeCloseTo(0, 9);
    // A store emptied instead is charged at that same price: no gain from running the car down.
    expect(last24(r, false, st(20 - 11 * EV_ETA, 20)).savings).toBeCloseTo(-2.2, 9);
  });

  const cases: Array<[CityId, DayType]> = [];
  for (const c of ['tallinn', 'helsinki', 'valencia', 'lviv'] as const) {
    for (const d of ['average', 'summer', 'winter'] as const) cases.push([c, d]);
  }
  it.each(cases)('%s %s: without manual outages, storms or boosts Lumen is never behind over the last 24 h, at any hour of 48 h', (city, dayType) => {
    const e = createEngine({ city, dayType, speed: 3600 });
    let worst = Infinity;
    for (let i = 0; i < 48 * 4; i++) {
      const s = e.tick(250).snap;
      // Lviv winter keeps its published queue windows (19–23 and 09–13); every other case has no outage at all.
      if (!(city === 'lviv' && dayType === 'winter')) expect(s.grid.up).toBe(true);
      worst = Math.min(worst, last24Of(s).savings);
    }
    expect(worst).toBeGreaterThanOrEqual(-0.05);
  }, LONG);

  it('with an outage the baseline never keeps more of the home on', () => {
    const e = createEngine({ city: 'tallinn', dayType: 'winter', speed: 3600 });
    e.apply({ type: 'startOutage', durationH: 12, at: 'now' }, 'console');
    let kept = 0;
    for (let i = 0; i < 30 * 4; i++) {
      const l = last24Of(e.tick(250).snap);
      expect(l.baselineUnserved_kWh).toBeGreaterThanOrEqual(l.unserved_kWh - 1e-9);
      kept = Math.max(kept, l.baselineUnserved_kWh - l.unserved_kWh);
    }
    expect(kept).toBeGreaterThan(1);
  }, LONG);
});

describe('month records (M8)', () => {
  it('a 31-day month closes with all 31 days, the wire still shows the last 30', () => {
    const e = createEngine({ city: 'tallinn', dayType: 'winter', speed: 3600 });
    const byDate = new Map(e.slowState().days.map((d) => [d.date, d]));
    for (let i = 0; i < 20 && !e.slowState().months.some((m) => m.month === '2025-12'); i++) {
      e.apply({ type: 'jumpTo', localHour: 12 }, 'console');
      for (const d of e.slowState().days) byDate.set(d.date, d);
    }
    const dec = e.slowState().months.find((m) => m.month === '2025-12');
    const days = [...byDate.values()].filter((d) => d.date.startsWith('2025-12'));
    expect(days).toHaveLength(31);
    expect(dec?.home_kWh).toBeCloseTo(days.reduce((a, d) => a + d.home_kWh, 0), 6);
    expect(dec?.pv_kWh).toBeCloseTo(days.reduce((a, d) => a + d.pv_kWh, 0), 6);
    expect(e.slowState().days).toHaveLength(30);
  }, LONG);
});

describe('last24 ignores a direct car-energy set (R5)', () => {
  it('unplugging and replugging at a set SoC moves no money: savings unchanged (±0.01)', () => {
    const e = createEngine({ city: 'tallinn', dayType: 'average', speed: 300, startLocalHour: 17.5 });
    for (let i = 0; i < 70; i++) e.tick(250);
    const before = last24Of(e.snapshot()).savings;
    e.apply({ type: 'setEv', plugged: false }, 'desktop');
    expect(e.apply({ type: 'setEv', plugged: true, arriveSoc_pct: 50 }, 'desktop').ok).toBe(true);
    expect(last24Of(e.snapshot()).savings).toBeCloseTo(before, 2);
    expect(Math.abs(last24Of(e.snapshot()).savings - before)).toBeLessThanOrEqual(0.01);
  }, 120_000);
});
