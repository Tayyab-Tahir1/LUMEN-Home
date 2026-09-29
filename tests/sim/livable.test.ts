import { describe, expect, it } from 'vitest';
import type { CityId, DayType, ShedLevel, Weather } from '../../src/shared/contract';
import { createEngine } from '../../src/sim/engine';
import { pvP50 } from '../../src/sim/forecast';
import { buildHorizon, H_STEP_MS } from '../../src/sim/horizon';
import { createLoadState, heatSetpoint, T_FROST, T_LIVABLE } from '../../src/sim/load';
import {
  AUTONOMY_CAP_H, computeAutonomy, DISPLAY_MAX_LEVEL, goalTime, LIVE_ESCALATE_H, simulateIsland, type IslandStart,
} from '../../src/sim/outage';
import type { EngineState } from '../../src/sim/state';
import { localToUtc } from '../../src/sim/time';
import { World } from '../../src/sim/world';

const HOUR_MS = 3_600_000;
const MAX = (AUTONOMY_CAP_H * HOUR_MS) / H_STEP_MS;
const LONG = 120_000;

/** Island start with the car assumed home for the whole look-ahead (no routine). */
function start(city: CityId, dayType: DayType, hour: number, socPct: number, evPct: number, weather: Weather | null = null): IslandStart {
  const w = new World(city, dayType, 3);
  if (weather) w.setOverride(weather);
  const t0 = localToUtc(w.anchor, hour, city);
  const load = createLoadState(w.cfg, w.specs, w.cfg.dayTemp[dayType].mean, w.anchor);
  const h = buildHorizon(w, load, {}, t0, 73);
  const hh = w.cfg.household;
  return {
    cfg: w.cfg, specs: w.specs, h, pv: pvP50(w.cfg, w.seed, h), i0: 0, load, battE: (socPct / 100) * hh.battery.cap_kWh,
    evE: (evPct / 100) * hh.ev.cap_kWh, plugged: true, v2hFloorE: 0.3 * hh.ev.cap_kWh, overrides: {},
  };
}

const DISPLAY_LEVELS: ShedLevel[] = [0, 1, 2, 3, 4];

describe('livable levels (item 0): level 4 is cool but livable, level 5 is survival', () => {
  it('level 4 holds 16 °C, level 5 holds frost protection at 10 °C; protected / manual overrides keep their meaning', () => {
    expect(T_LIVABLE).toBe(16);
    expect(T_FROST).toBe(10);
    expect(heatSetpoint(4, 19, 'auto')).toBeNull(); // drifts down to 16 °C first
    expect(heatSetpoint(4, 15.9, 'auto')).toBe(16);
    expect(heatSetpoint(5, 12, 'auto')).toBeNull();
    expect(heatSetpoint(5, 9.8, 'auto')).toBe(10);
    expect(heatSetpoint(5, 9.8, 'protect')).toBe(21);
    expect(heatSetpoint(3, 20, 'auto')).toBe(19);
  });

  it('the displayed numbers are the most achievable over levels 0–4 only; level 5 is never counted', () => {
    for (const [city, dayType, soc] of [['tallinn', 'winter', 52], ['helsinki', 'winter', 60], ['lviv', 'winter', 60], ['tallinn', 'average', 40]] as const) {
      const s = start(city, dayType, 20, soc, 59);
      const a = computeAutonomy(s, 'sunrise', null, true, {});
      const best = (useEv: boolean): number => Math.max(...DISPLAY_LEVELS.map((L) => simulateIsland(s, L, useEv, true, MAX).hours));
      expect(a.shed_h).toBeCloseTo(Math.max(a.asIs_h, best(false)), 9);
      expect(a.shedEv_h).toBeCloseTo(Math.max(a.shed_h, best(true)), 9);
      expect(a.level[1]).toBeLessThanOrEqual(DISPLAY_MAX_LEVEL);
      expect(a.level[2]).toBeLessThanOrEqual(DISPLAY_MAX_LEVEL);
    }
  }, LONG);

  it('Tallinn winter 20:00 on the live engine: a livable shed number below 72 h, and the car adds more than 6 h', () => {
    const e = createEngine({ city: 'tallinn', dayType: 'winter', speed: 60, startLocalHour: 20 });
    const a = e.snapshot().autonomy;
    expect(a.shed_h).toBeLessThan(AUTONOMY_CAP_H);
    expect(a.shedEv_h).toBeGreaterThan(a.shed_h + 6);
    expect(a.level[1]).toBeLessThanOrEqual(DISPLAY_MAX_LEVEL);
    expect(a.level[2]).toBeLessThanOrEqual(DISPLAY_MAX_LEVEL);
  }, LONG);

  it('the live level escalates to 5 only when level 4 (with the car when it can help) cannot hold 3 h from now', () => {
    for (const [city, dayType, hour, soc, evPct, goal] of [
      ['tallinn', 'winter', 20, 52, 59, 'max'], ['tallinn', 'winter', 20, 30, 30, 'sunrise'], ['tallinn', 'winter', 20, 95, 80, 'sunrise'],
      ['valencia', 'summer', 21, 50, 60, 'sunrise'], ['helsinki', 'winter', 20, 40, 35, 'max'],
    ] as const) {
      const s = start(city, dayType, hour, soc, evPct);
      const a = computeAutonomy(s, goal, null, true, {});
      const now = s.h.t0;
      const goalSteps = Math.max(1, Math.min(MAX, Math.ceil(((goalTime(s, goal, null).goal_ms ?? now) - now) / H_STEP_MS)));
      const lighterReaches = DISPLAY_LEVELS.some((L) => simulateIsland(s, L, true, true, goalSteps).steps >= goalSteps);
      if (lighterReaches) {
        expect(a.liveLevel).toBeLessThanOrEqual(DISPLAY_MAX_LEVEL);
      } else {
        // No level ≤ 4 reaches the goal: level 4 stays the floor as long as it (with the car) holds ≥ 3 h.
        const level4WithCar = simulateIsland(s, DISPLAY_MAX_LEVEL, true, true, MAX).hours;
        expect(a.liveLevel).toBe(level4WithCar >= LIVE_ESCALATE_H ? DISPLAY_MAX_LEVEL : 5);
      }
    }
    // A genuinely desperate reserve — battery and car both at their floors — still escalates.
    const desperate = start('tallinn', 'winter', 18.5, 5, 30, 'snow');
    expect(computeAutonomy(desperate, 'sunrise', null, true, {}).liveLevel).toBe(5);
  }, LONG);

  it('live escalation to level 5 is announced: frost protection, essentials off, critical loads kept', () => {
    const e = createEngine({ city: 'tallinn', dayType: 'winter', speed: 60, startLocalHour: 20 });
    expect(e.apply({ type: 'setEv', v2hEnabled: false }, 'desktop').ok).toBe(true);
    expect(e.apply({ type: 'setShedGoal', goal: 'max' }, 'desktop').ok).toBe(true);
    // Force a genuinely desperate reserve (battery at its island floor) so even level 4 cannot hold 3 h — the
    // only case that still escalates to survival.
    const es = (e as unknown as { s: EngineState }).s;
    es.lumen.battE = 0.05 * es.world.cfg.household.battery.cap_kWh;
    expect(e.apply({ type: 'startOutage', durationH: null, at: 'now' }, 'console').ok).toBe(true);
    const snap = e.tick(250).snap;
    const frost = e.slowState().decisions.find((d) => d.kind === 'shed' && d.data.frost === 1);
    expect(frost?.title).toBe('Heating eased to frost protection');
    expect(frost?.text).toMatch(/frost protection \(10 °C\)/);
    expect(frost?.severity).toBe('alert');
    expect(snap.autonomy.shedIds).toContain('lights');
    const byId = new Map(snap.appliances.map((x) => [x.id, x]));
    expect(byId.get('lights')?.kW ?? 1).toBe(0);
    expect(byId.get('fridge')?.status).not.toBe('shed');
    // The displayed numbers stay livable: never the level-5 figure.
    expect(snap.autonomy.level[1]).toBeLessThanOrEqual(DISPLAY_MAX_LEVEL);
  }, LONG);

  it('with a goal a lighter level reaches, the live path never goes to level 5', () => {
    const e = createEngine({ city: 'tallinn', dayType: 'winter', speed: 60, startLocalHour: 20 });
    expect(e.apply({ type: 'startOutage', durationH: 1, at: 'now' }, 'console').ok).toBe(true);
    const snap = e.tick(250).snap;
    expect(snap.autonomy.shedIds).not.toContain('lights');
    expect(e.slowState().decisions.some((d) => d.data.frost === 1)).toBe(false);
  }, LONG);

  // S2d: the Tallinn storm story's live shedding jumped straight to frost protection (level 5, 10 °C) the moment
  // the grid failed, even with the battery at 100 % and the car at 76 % — reserves that could hold 16 °C (level 4)
  // for well over a day. Under snow, solar never carries even the critical loads, so the old goalTime fallback to
  // the 72 h cap made no level ≤ 4 "reach the goal", and the sweep escalated straight to survival.
  it('S2d: under snow at 18:30 with the battery full and the car home, the outage start does not jump to frost protection', () => {
    const s = start('tallinn', 'winter', 18.5, 100, 76, 'snow');
    const a = computeAutonomy(s, 'sunrise', null, true, {});
    expect(a.liveLevel).toBeLessThanOrEqual(DISPLAY_MAX_LEVEL);
  }, LONG);

  it('S2d: the same outage with the battery at the island floor and the car at its V2H floor still escalates to level 5', () => {
    const s = start('tallinn', 'winter', 18.5, 5, 30, 'snow'); // 5 % = ISLAND_FLOOR, 30 % = the default V2H floor
    const a = computeAutonomy(s, 'sunrise', null, true, {});
    expect(a.liveLevel).toBe(5);
  }, LONG);

  it('S2d: under snow the sunrise goal is the next local sunrise + 1 h, never the 72 h cap', () => {
    const s = start('tallinn', 'winter', 18.5, 100, 76, 'snow');
    const t0 = s.h.t0;
    const cap = t0 + AUTONOMY_CAP_H * HOUR_MS;
    const g = goalTime(s, 'sunrise', null);
    expect(g.goal).toBe('sunrise');
    expect(g.goal_ms).not.toBe(cap);
    const hoursAway = ((g.goal_ms ?? 0) - t0) / HOUR_MS;
    expect(hoursAway).toBeGreaterThan(4); // well past today's (already-passed) sunset
    expect(hoursAway).toBeLessThan(24); // reaches tomorrow's sunrise, not the 72 h cap
  }, LONG);
});
