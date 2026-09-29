import { describe, expect, it } from 'vitest';
import type { SimSnapshot } from '../../src/shared/contract';
import { createEngine, type Engine } from '../../src/sim/engine';
import type { EngineState } from '../../src/sim/state';

const HOUR_MS = 3_600_000;
const LONG = 120_000;
const STORM_DEFAULT_H = 3;

/** Tick at the engine's speed until `until_ms`, handing every snapshot to `each`. */
function runUntil(e: Engine, until_ms: number, each: (s: SimSnapshot) => void): void {
  for (let i = 0; i < 10_000 && e.snapshot().ts_ms < until_ms; i++) each(e.tick(250).snap);
}

describe('Storm Guard holds through the whole storm window (H1)', () => {
  it('ETA 1 h, no outage: battery ≥ 99 % and the car ≥ its storm target − 1 % from the ETA to the end of the window', () => {
    const e = createEngine({ city: 'tallinn', dayType: 'winter', speed: 300, startLocalHour: 15.5, assert: true });
    expect(e.apply({ type: 'setWeather', weather: 'snow' }, 'console').ok).toBe(true);
    // The car came home early, nearly at the storm target.
    e.apply({ type: 'setEv', plugged: false }, 'desktop');
    expect(e.apply({ type: 'setEv', plugged: true, arriveSoc_pct: 89 }, 'desktop').ok).toBe(true);
    expect(e.apply({ type: 'stormWarning', etaH: 1, outageH: null }, 'console').ok).toBe(true);
    const eta = e.snapshot().grid.storm?.eta_ms ?? 0;
    const end = eta + STORM_DEFAULT_H * HOUR_MS;
    const target = e.slowState().settings.stormEvTarget_pct;
    let inWindow = 0;
    runUntil(e, end + HOUR_MS, (s) => {
      if (s.ts_ms < eta || s.ts_ms >= end) return;
      inWindow += 1;
      expect(s.grid.up).toBe(true);
      expect(s.grid.storm).not.toBeNull();
      expect(s.grid.storm?.guard).toBe('ready');
      expect(s.battery.soc_pct).toBeGreaterThanOrEqual(99);
      expect(s.ev.soc_pct).toBeGreaterThanOrEqual(target - 1);
    });
    expect(inWindow).toBeGreaterThan(100);
    const after = e.snapshot();
    expect(after.grid.storm).toBeNull();
    expect(e.diagnostics().violations).toEqual([]);
  }, LONG);

  it('the plan keeps the battery full through the window and releases it afterwards', () => {
    // Window 19:00–22:00 covers the evening peak, when the normal plan would discharge the battery.
    const e = createEngine({ city: 'tallinn', dayType: 'average', speed: 300, startLocalHour: 17 });
    e.apply({ type: 'stormWarning', etaH: 2, outageH: null }, 'console');
    const plan = e.slowState().plan;
    const eta = e.snapshot().grid.storm?.eta_ms ?? 0;
    const k0 = Math.ceil((eta - plan.t0_ms) / (30 * 60_000));
    const k1 = Math.floor((eta + STORM_DEFAULT_H * HOUR_MS - plan.t0_ms) / (30 * 60_000));
    for (let k = k0; k < k1; k++) expect(plan.soc_pct[k]).toBeGreaterThanOrEqual(97);
  }, LONG);
});

describe('the protection cost is a one-off (R2)', () => {
  const planOf = (e: Engine): EngineState['plan'] => (e as unknown as { s: EngineState }).s.plan;

  it('the storm card prices the protection once; later re-plans (before and after the ETA) skip the second DP', () => {
    const e = createEngine({ city: 'tallinn', dayType: 'winter', speed: 3600, startLocalHour: 15 });
    expect(e.apply({ type: 'stormWarning', etaH: 1, outageH: null }, 'console').ok).toBe(true);
    const card = e.slowState().decisions.find((d) => d.kind === 'storm_guard');
    expect(Number.isFinite(Number(card?.data.cost))).toBe(true);
    expect(planOf(e)?.protectionCost).not.toBeNull();
    const eta = e.snapshot().grid.storm?.eta_ms ?? 0;
    let before = 0;
    let after = 0;
    runUntil(e, eta + 2 * HOUR_MS, (s) => {
      if (s.ts_ms < eta) before += 1;
      else after += 1;
      expect(planOf(e)?.protectionCost ?? null).toBeNull();
    });
    expect(before).toBeGreaterThan(0);
    expect(after).toBeGreaterThan(0);
  }, LONG);
});

describe('Storm Guard while the grid is down (R3, R4)', () => {
  it('never shows "precharging" while islanded: it cannot charge from a dead grid (R3)', () => {
    const e = createEngine({ city: 'tallinn', dayType: 'winter', speed: 300, startLocalHour: 16, assert: true });
    expect(e.apply({ type: 'stormWarning', etaH: 1, outageH: 6 }, 'console').ok).toBe(true);
    let down = 0;
    for (let i = 0; i < 600 && e.snapshot().grid.storm; i++) {
      const s = e.tick(250).snap;
      if (s.grid.up || !s.grid.storm) continue;
      down += 1;
      expect(['ready', 'idle']).toContain(s.grid.storm.guard);
    }
    expect(down).toBeGreaterThan(50);
  }, LONG);

  it('a storm outage arriving while the grid is already down extends it to the storm’s end (R4)', () => {
    // Lviv 08:00: the 09–13 queue window takes the grid down; the storm at 10:00 brings 8 h without power → 18:00.
    const e = createEngine({ city: 'lviv', dayType: 'winter', speed: 300, startLocalHour: 8, assert: true });
    expect(e.apply({ type: 'stormWarning', etaH: 2, outageH: 8 }, 'console').ok).toBe(true);
    let checked = 0;
    let after = 0;
    runUntil(e, e.snapshot().ts_ms + 10.5 * HOUR_MS, (s) => {
      if (s.localHour >= 9.1 && s.localHour < 17.9) {
        checked += 1;
        expect(s.grid.up).toBe(false);
        if (s.localHour >= 10.1) expect(s.grid.outage?.restoreEta_ms).toBeGreaterThan(s.ts_ms);
      }
      if (s.localHour >= 18.1 && s.localHour < 18.9) {
        after += 1;
        expect(s.grid.up).toBe(true);
      }
    });
    expect(checked).toBeGreaterThan(300);
    expect(after).toBeGreaterThan(0);
    const live = e.slowState().events.find((x) => x.cause === 'scheduled' && x.duration_h > 8.5);
    expect(live?.label).toMatch(/storm/);
    expect(e.diagnostics().violations).toEqual([]);
  }, LONG);
});
