import { describe, expect, it } from 'vitest';
import type { Command, Role } from '../../src/shared/contract';
import { createEngine } from '../../src/sim/engine';
import { assertSnapshotInvariants } from '../shared/invariants';

const HOUR_MS = 3_600_000;
const LONG = 60_000;

/** Commands as an untrusted client might send them (bypassing the static types). */
const raw = (x: Record<string, unknown>): Command => x as unknown as Command;

describe('commands: validation inside the engine (hub validation is not relied on)', () => {
  const invalid: Array<[string, Command, Role]> = [
    ['NaN reserve', raw({ type: 'setReserve', pct: Number.NaN }), 'desktop'],
    ['reserve > 100', raw({ type: 'setReserve', pct: 101 }), 'mobile'],
    ['string reserve', raw({ type: 'setReserve', pct: '20' }), 'desktop'],
    ['NaN jump', raw({ type: 'jumpTo', localHour: Number.NaN }), 'console'],
    ['jump ≥ 24', raw({ type: 'jumpTo', localHour: 24 }), 'console'],
    ['Infinity spike', raw({ type: 'priceSpike', mult: Number.POSITIVE_INFINITY, startsInH: 1, durationH: 1 }), 'console'],
    ['negative spike start', raw({ type: 'priceSpike', mult: 3, startsInH: -1, durationH: 1 }), 'console'],
    ['NaN storm eta', raw({ type: 'stormWarning', etaH: Number.NaN, outageH: null }), 'console'],
    ['storm outage too long', raw({ type: 'stormWarning', etaH: 2, outageH: 500 }), 'console'],
    ['bad outage duration', raw({ type: 'startOutage', durationH: 5, at: 'now' }), 'console'],
    ['bad outage start', raw({ type: 'startOutage', durationH: 4, at: 'soon' }), 'console'],
    ['bad cause', raw({ type: 'startOutage', durationH: 4, at: 'now', cause: 'aliens' }), 'console'],
    ['unknown city', raw({ type: 'setCity', city: 'paris' }), 'console'],
    ['unknown day type', raw({ type: 'setDayType', dayType: 'spring' }), 'console'],
    ['unknown weather', raw({ type: 'setWeather', weather: 'hail' }), 'console'],
    ['bad speed', raw({ type: 'setSpeed', speed: 7 }), 'console'],
    ['non-integer seed', raw({ type: 'reset', seed: 1.5 }), 'console'],
    ['NaN seed', raw({ type: 'reset', seed: Number.NaN }), 'console'],
    ['NaN EV target', raw({ type: 'setEv', target_pct: Number.NaN }), 'desktop'],
    ['EV target < 20', raw({ type: 'setEv', target_pct: 10 }), 'desktop'],
    ['bad departure', raw({ type: 'setEv', departure_hhmm: '25:99' }), 'mobile'],
    ['NaN arrival SoC', raw({ type: 'setEv', plugged: true, arriveSoc_pct: Number.NaN }), 'desktop'],
    ['V2H floor too low', raw({ type: 'setEv', v2hFloor_pct: 2 }), 'desktop'],
    ['unknown appliance', raw({ type: 'setAppliance', id: 'jacuzzi', override: 'off' }), 'desktop'],
    ['bad override', raw({ type: 'setAppliance', id: 'tv', override: 'maybe' }), 'desktop'],
    ['unknown strategy', raw({ type: 'setStrategy', strategy: 'yolo' }), 'desktop'],
    ['unknown goal', raw({ type: 'setShedGoal', goal: 'forever' }), 'desktop'],
    ['non-boolean guard', raw({ type: 'setStormGuard', enabled: 'yes' }), 'desktop'],
    ['story (server-owned)', { type: 'story', story: null }, 'console'],
    ['proposal (server-owned)', { type: 'resolveProposal', id: 'p1', accept: true }, 'desktop'],
    ['unknown type', raw({ type: 'selfDestruct' }), 'console'],
    ['malformed', raw({}), 'console'],
  ];
  it.each(invalid)('%s → invalid, state untouched', (_name, cmd, role) => {
    const e = createEngine({ city: 'tallinn' });
    const before = JSON.stringify(e.slowState().settings);
    const snap = e.snapshot();
    const res = e.apply(cmd, role);
    expect(res).toMatchObject({ ok: false, code: 'invalid' });
    expect(JSON.stringify(e.slowState().settings)).toBe(before);
    expect(e.snapshot().ts_ms).toBe(snap.ts_ms);
    expect(e.snapshot().city).toBe('tallinn');
  });

  it('console-only commands are forbidden for desktop and mobile', () => {
    const e = createEngine({ city: 'helsinki' });
    for (const role of ['desktop', 'mobile'] as const) {
      for (const cmd of [
        { type: 'setCity', city: 'lviv' }, { type: 'startOutage', durationH: 4, at: 'now' }, { type: 'jumpTo', localHour: 3 },
        { type: 'reset' }, { type: 'setSpeed', speed: 3600 }, { type: 'priceSpike', mult: 3, startsInH: 1, durationH: 1 },
      ] as Command[]) {
        expect(e.apply(cmd, role)).toMatchObject({ ok: false, code: 'forbidden' });
      }
    }
    expect(e.snapshot().city).toBe('helsinki');
    expect(e.snapshot().grid.up).toBe(true);
  });

  it('user commands work from any role and are explained', () => {
    const e = createEngine({ city: 'tallinn' });
    expect(e.apply({ type: 'setReserve', pct: 35 }, 'mobile')).toEqual({ ok: true });
    expect(e.slowState().settings.reserve_pct).toBe(35);
    expect(e.snapshot().battery.reserve_pct).toBe(35);
    expect(e.apply({ type: 'setAppliance', id: 'sauna', override: 'protect' }, 'desktop')).toEqual({ ok: true });
    expect(e.slowState().settings.overrides.sauna).toBe('protect');
    const top = e.slowState().decisions[0];
    expect(top?.kind).toBe('user');
    expect(top?.title.length).toBeGreaterThan(0);
  });
});

describe('commands: outage lifecycle and event log', () => {
  it('startOutage → island (no grid edges, Σ home ≤ backup) → live event → restore finalises it', () => {
    const e = createEngine({ city: 'tallinn', dayType: 'winter', speed: 3600, startLocalHour: 18, assert: true });
    const backup = e.slowState().household.backup_kW;
    expect(e.apply({ type: 'startOutage', durationH: 12, at: 'now' }, 'console')).toEqual({ ok: true });
    let snap = e.snapshot();
    expect(snap.grid.up).toBe(false);
    expect(snap.grid.outage?.restoreEta_ms).toBe(snap.ts_ms + 12 * HOUR_MS);
    expect(snap.battery.mode).toBe('island');
    let live = e.slowState().events[0];
    expect(live?.live).toBe(true);
    expect(live?.end_ms).toBeNull();
    expect(e.slowState().decisions.some((d) => d.kind === 'outage')).toBe(true);
    for (let i = 0; i < 16; i++) {
      snap = e.tick(250).snap;
      assertSnapshotInvariants(snap);
      expect(snap.flows_kW['grid>home'] + snap.flows_kW['grid>battery'] + snap.flows_kW['grid>ev']).toBe(0);
      expect(snap.home.served_kW).toBeLessThanOrEqual(backup + 1e-9);
    }
    live = e.slowState().events[0];
    expect(live?.live).toBe(true);
    expect(live?.duration_h).toBeCloseTo(4, 5);
    // Islanded, the car at home covers the house first (item 5); the event books where the energy came from.
    expect(live?.fromEv_kWh).toBeGreaterThan(0);
    expect((live?.fromEv_kWh ?? 0) + (live?.fromBattery_kWh ?? 0)).toBeGreaterThan(1);
    expect(e.apply({ type: 'restoreGrid' }, 'console')).toEqual({ ok: true });
    const done = e.slowState().events[0];
    expect(done?.id).toBe(live?.id);
    expect(done?.live).toBe(false);
    expect(done?.end_ms).toBe(e.snapshot().ts_ms);
    expect(done?.duration_h).toBeCloseTo(4, 5);
    expect(e.snapshot().grid.up).toBe(true);
    expect(e.slowState().decisions.some((d) => d.kind === 'grid_restored')).toBe(true);
    expect(e.apply({ type: 'restoreGrid' }, 'console')).toEqual({ ok: true });
    expect(e.diagnostics().violations).toEqual([]);
  }, LONG);

  it('a timed outage ends by itself at its restore ETA', () => {
    const e = createEngine({ city: 'valencia', speed: 3600, startLocalHour: 10 });
    e.apply({ type: 'startOutage', durationH: 1, at: 'now' }, 'console');
    expect(e.apply({ type: 'startOutage', durationH: 1, at: 'now' }, 'console')).toMatchObject({ ok: false, code: 'invalid' });
    for (let i = 0; i < 6; i++) e.tick(250);
    expect(e.snapshot().grid.up).toBe(true);
    const ev = e.slowState().events[0];
    expect(ev?.live).toBe(false);
    expect(ev?.duration_h).toBeCloseTo(1, 1);
  }, LONG);

  it('at "night" fast-forwards to 20:00 through the ledger before the grid fails', () => {
    const e = createEngine({ city: 'lviv', startLocalHour: 9, assert: true });
    const lifeBefore = e.diagnostics().life.home;
    e.apply({ type: 'startOutage', durationH: 4, at: 'night', cause: 'emergency' }, 'console');
    const snap = e.snapshot();
    expect(snap.localHour).toBeCloseTo(20, 5);
    expect(snap.grid.outage?.cause).toBe('emergency');
    expect(e.diagnostics().life.home - lifeBefore).toBeGreaterThan(3);
    expect(e.diagnostics().violations).toEqual([]);
  }, LONG);

  it('storm warning: Storm Guard pre-charges towards 100 % and says what protection costs', () => {
    const e = createEngine({ city: 'tallinn', dayType: 'average', speed: 3600, startLocalHour: 12, assert: true });
    expect(e.apply({ type: 'stormWarning', etaH: 6, outageH: 8 }, 'console')).toEqual({ ok: true });
    const d = e.slowState().decisions[0];
    expect(d?.kind).toBe('storm_guard');
    expect(d?.text).toMatch(/Cost of protection/);
    expect(e.snapshot().grid.storm?.guard).toBe('precharging');
    for (let i = 0; i < 28 && e.snapshot().grid.up; i++) e.tick(250);
    expect(e.snapshot().grid.up).toBe(false);
    expect(e.slowState().events[0]?.minSoc_pct).toBeGreaterThan(95);
  }, LONG);
});

describe('boostEv (M6)', () => {
  it('charges at full power to the charge target, not to 100 %, then hands back to the plan', () => {
    const e = createEngine({ city: 'tallinn', dayType: 'average', speed: 300, startLocalHour: 19, assert: true });
    e.apply({ type: 'setEv', plugged: false }, 'desktop');
    expect(e.apply({ type: 'setEv', plugged: true, arriveSoc_pct: 40 }, 'desktop').ok).toBe(true);
    const target = e.slowState().settings.evTarget_pct;
    expect(e.apply({ type: 'boostEv' }, 'mobile').ok).toBe(true);
    expect(e.slowState().decisions[0]?.text).toBe(`Full power to ${target}%, regardless of price.`);
    const s0 = e.tick(250).snap;
    expect(s0.ev.mode).toBe('charge');
    expect(s0.ev.kW).toBeGreaterThan(0.9 * e.slowState().household.ev.charger_kW);
    let reached = false;
    let top = 0;
    for (let i = 0; i < 400; i++) {
      const s = e.tick(250).snap;
      top = Math.max(top, s.ev.soc_pct);
      if (!reached && s.ev.soc_pct >= target - 0.5) reached = true;
    }
    expect(reached).toBe(true);
    expect(top).toBeLessThanOrEqual(target + 0.5);
    expect(e.snapshot().ev.mode).not.toBe('charge');
    expect(e.diagnostics().violations).toEqual([]);
    // Nothing left to boost: the command says so instead of charging past the target.
    expect(e.apply({ type: 'boostEv' }, 'mobile').ok).toBe(false);
  }, LONG);
});
