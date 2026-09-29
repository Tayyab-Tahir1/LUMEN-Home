import { describe, expect, it } from 'vitest';
import type { Settings } from '../../src/shared/contract';
import { CITIES } from '../../src/sim/cities';
import { createEngine } from '../../src/sim/engine';
import { COMMUTE_MARGIN, islandRoute, nextTripKWh, schedAt, tripKWh, v2hFloorE } from '../../src/sim/evsched';
import { pvP50 } from '../../src/sim/forecast';
import { defaultSettings } from '../../src/sim/history';
import { buildHorizon, H_STEP_MS } from '../../src/sim/horizon';
import { createLoadState } from '../../src/sim/load';
import { computeAutonomy, type IslandStart } from '../../src/sim/outage';
import { localToUtc } from '../../src/sim/time';
import { World } from '../../src/sim/world';

const LONG = 120_000;
const tallinn = CITIES.tallinn;
const at = (date: string, hour: number): number => localToUtc(date, hour, 'tallinn');
const floor10: Settings = { ...defaultSettings('tallinn'), v2hFloor_pct: 10 };
/** Tallinn: 45 km × 0.17 kWh/km. */
const COMMUTE_KWH = 7.65;

describe('commute guard: the car always keeps tomorrow’s drive × 1.3 (item 1)', () => {
  it('the floor is max(owner %, next trip × 1.3) when the trip starts within 24 h, else the owner %', () => {
    expect(COMMUTE_MARGIN).toBe(1.3);
    const cap = tallinn.household.ev.cap_kWh;
    // Monday 20:00 in December: Tuesday's winter trip (× 1.3 cold) × 1.3 margin ≈ 12.9 kWh > 10 % (7.7 kWh).
    const mon = at('2025-12-15', 20);
    const winterTrip = tripKWh(tallinn, at('2025-12-16', 7.75));
    expect(nextTripKWh(tallinn, mon, '07:45')).toBeCloseTo(winterTrip, 9);
    expect(v2hFloorE(floor10, tallinn, mon)).toBeCloseTo(COMMUTE_MARGIN * winterTrip, 9);
    expect(v2hFloorE(floor10, tallinn, mon)).toBeGreaterThanOrEqual(COMMUTE_KWH * 1.3);
    // September: the plain commute × 1.3.
    expect(v2hFloorE(floor10, tallinn, at('2026-09-23', 20))).toBeCloseTo(COMMUTE_KWH * 1.3, 9);
    // The owner's 30 % already covers it.
    expect(v2hFloorE(defaultSettings('tallinn'), tallinn, mon)).toBeCloseTo(0.3 * cap, 9);
    // Friday evening and Saturday: no trip within 24 h → the owner's percentage. Sunday evening: Monday's trip.
    expect(v2hFloorE(floor10, tallinn, at('2025-12-19', 20))).toBeCloseTo(0.1 * cap, 9);
    expect(nextTripKWh(tallinn, at('2025-12-20', 12), '07:45')).toBe(0);
    expect(v2hFloorE(floor10, tallinn, at('2025-12-20', 12))).toBeCloseTo(0.1 * cap, 9);
    expect(v2hFloorE(floor10, tallinn, at('2025-12-21', 20))).toBeCloseTo(COMMUTE_MARGIN * winterTrip, 9);
    // A later departure setting moves the window.
    expect(v2hFloorE({ ...floor10, evDeparture_hhmm: '09:30' }, tallinn, at('2025-12-19', 9))).toBeGreaterThan(0.1 * cap);
  });

  it('the island route carries the same floor at every step (weekday, weekend, Monday again)', () => {
    const t0 = at('2025-12-18', 20); // Thursday 20:00 → Friday trip, the weekend, Monday's trip
    const r = islandRoute(tallinn, floor10, schedAt(tallinn, '07:45', t0), t0, 864, H_STEP_MS);
    for (let k = 0; k < 864; k++) expect(r.floorE[k]).toBeCloseTo(v2hFloorE(floor10, tallinn, t0 + k * H_STEP_MS), 9);
    expect(new Set(Array.from(r.floorE, (x) => x.toFixed(3))).size).toBeGreaterThan(1);
  });

  it('Tallinn at 10 %, weekday evening outage: the car never drops below 7.65 × 1.3 kWh (it keeps the winter trip × 1.3)', () => {
    const e = createEngine({ city: 'tallinn', dayType: 'winter', speed: 300, startLocalHour: 20, assert: true });
    expect(e.apply({ type: 'setEv', v2hFloor_pct: 10 }, 'desktop').ok).toBe(true);
    e.apply({ type: 'setEv', plugged: false }, 'desktop');
    // 18 % (13.9 kWh): just above the guard, so the car reaches it overnight at a shedding level.
    expect(e.apply({ type: 'setEv', plugged: true, arriveSoc_pct: 18 }, 'desktop').ok).toBe(true);
    expect(e.apply({ type: 'startOutage', durationH: null, at: 'now' }, 'console').ok).toBe(true);
    const guard = COMMUTE_MARGIN * tripKWh(tallinn, at('2025-12-16', 7.75));
    let min = Infinity;
    let v2h = 0;
    for (let i = 0; i < 2_000; i++) {
      const s = e.tick(250).snap;
      if (!s.ev.plugged) break;
      min = Math.min(min, s.ev.kWh);
      v2h += s.flows_kW['ev>home'];
    }
    expect(v2h).toBeGreaterThan(0);
    expect(min).toBeGreaterThanOrEqual(COMMUTE_KWH * 1.3);
    expect(min).toBeGreaterThanOrEqual(guard - 0.01);
    expect(min).toBeLessThan(guard + 0.5); // the guard, not the 10 % floor, was the binding limit
    expect(e.diagnostics().violations).toEqual([]);
  }, LONG);

  it('"+ car" shrinks with the guard and is never higher than with the guard off', () => {
    const w = new World('tallinn', 'winter', 3);
    // Monday evenings (Tuesday's trip), Saturday evening (the guard starts Sunday 07:45), Sunday morning.
    const cases = [['2025-12-15', 20, 30, 22, false], ['2025-12-15', 18, 60, 59, false], ['2025-12-15', 20, 10, 18, true],
      ['2025-12-20', 20, 20, 22, true], ['2025-12-21', 7, 20, 20, true]] as const;
    for (const [date, hour, soc, evPct, binds] of cases) {
      const t0 = localToUtc(date, hour, 'tallinn');
      const load = createLoadState(w.cfg, w.specs, w.cfg.dayTemp.winter.mean, date);
      const h = buildHorizon(w, load, {}, t0, 73);
      const hh = w.cfg.household;
      const sched = schedAt(w.cfg, '07:45', t0);
      const route = islandRoute(w.cfg, floor10, sched, t0, h.n, H_STEP_MS);
      const s: IslandStart = {
        cfg: w.cfg, specs: w.specs, h, pv: pvP50(w.cfg, w.seed, h), i0: 0, load, battE: (soc / 100) * hh.battery.cap_kWh,
        evE: (evPct / 100) * hh.ev.cap_kWh, plugged: sched.plugged, v2hFloorE: route.floorE[0] ?? 0, overrides: {}, route,
      };
      const off: IslandStart = { ...s, v2hFloorE: 0.1 * hh.ev.cap_kWh, route: { ...route, floorE: new Float64Array(h.n).fill(0.1 * hh.ev.cap_kWh) } };
      const guarded = computeAutonomy(s, 'sunrise', null, true, {});
      const unguarded = computeAutonomy(off, 'sunrise', null, true, {});
      expect(guarded.shedEv_h).toBeLessThanOrEqual(unguarded.shedEv_h + 1e-9);
      if (binds) expect(guarded.shedEv_h).toBeLessThan(unguarded.shedEv_h - 1);
    }
  }, LONG);
});

describe('the V2H decision says when the commute guard lifts the floor (item 2)', () => {
  const v2hCards = (floor: number): string[] => {
    const e = createEngine({ city: 'tallinn', dayType: 'winter', speed: 3600, startLocalHour: 12 });
    expect(e.apply({ type: 'setEv', v2hFloor_pct: floor }, 'desktop').ok).toBe(true);
    // Today's evening segment was announced at creation; the next evening's card is planned with the new floor.
    const from = e.snapshot().ts_ms;
    for (let i = 0; i < 110; i++) e.tick(250);
    return e.slowState().decisions.filter((d) => d.kind === 'ev_v2h' && d.ts_ms >= from).map((d) => d.text);
  };

  it('at 10 % the card names the lifted floor and what it keeps for tomorrow’s drive', () => {
    const cards = v2hCards(10);
    expect(cards.length).toBeGreaterThan(0);
    for (const text of cards) {
      expect(text).toMatch(/stays above 17\s?%/);
      expect(text).toMatch(/The car keeps 12\.9\skWh \(≈ 59 km\) for tomorrow’s 45 km drive\./);
    }
  }, LONG);

  it('at 30 % the owner floor already covers the drive: no extra sentence', () => {
    for (const text of v2hCards(30)) {
      expect(text).toMatch(/stays above 30\s?%/);
      expect(text).not.toMatch(/keeps .* drive/);
    }
  }, LONG);
});
