// Island forward simulation, shedding-level choice and the three autonomy numbers (SPEC §3.6).
import type { Autonomy, ShedGoal, ShedLevel } from '../shared/contract';
import type { ApplianceSpec } from './appliances';
import type { CityConfig } from './cities';
import { BM, dispatch, EM, islandSupply_kW, newFlowInput, O_BATT_E, O_EV_E, O_LEN, O_SERVED, O_UNSERVED } from './flows';
import { H_DT, H_STEP_MS, type Horizon } from './horizon';
import type { EvRoute } from './evsched';
import { EV_ETA, etaBatt, ISLAND_FLOOR } from './house';
import { applyLevel, cloneLoadState, commitThermal, createLoadOut, specIndex, type LoadOpts, type LoadState, type Override } from './load';
import { HOUR_MS } from './time';

export const AUTONOMY_CAP_H = 72;
const UNSERVED_TOL_KWH = 0.01;

export interface IslandStart {
  cfg: CityConfig;
  specs: readonly ApplianceSpec[];
  h: Horizon;
  /** PV the island assumes: the forecast P50 for live autonomy and shedding (M4), the truth only for replays. */
  pv: Float64Array;
  i0: number; // horizon index of "now"
  load: LoadState;
  battE: number;
  /** Car energy when it is next home (an away car: after its trip). */
  evE: number;
  plugged: boolean;
  v2hFloorE: number;
  overrides: Readonly<Record<string, Override>>;
  /** The car's routine from i0 on (it leaves with its energy, comes back with that minus the trip). Absent: the car
   *  stays as it is now (`plugged`, `v2hFloorE`) for the whole look-ahead. */
  route?: EvRoute;
}

export interface IslandResult {
  hours: number; // until the first unserved kWh (≤ 72)
  steps: number;
  fromBatt: number;
  fromEv: number;
  fromPv: number;
  unserved: number;
  minSocPct: number;
  endBattE: number;
}

const O = new Float64Array(O_LEN);

/** 5-min island sim via the one dispatch function; stops at the first unserved kWh or after `maxSteps`. */
export function simulateIsland(s: IslandStart, level: ShedLevel, useEv: boolean, managed: boolean, maxSteps: number, stopOnUnserved = true): IslandResult {
  const { cfg, specs, h } = s;
  const hh = cfg.household;
  const A = specs.length;
  const st = cloneLoadState(s.load);
  const out = createLoadOut(A);
  const x = newFlowInput();
  const dhwIdx = specIndex(specs, 'dhw');
  const boilerIdx = specIndex(specs, 'boiler');
  x.dt_h = H_DT;
  x.gridUp = false;
  x.backup_kW = hh.backup_kW;
  x.inverter_kW = hh.inverter_kW;
  x.battCap = hh.battery.cap_kWh;
  x.battCharge_kW = hh.battery.charge_kW;
  x.battDischarge_kW = hh.battery.discharge_kW;
  x.etaB = etaBatt(cfg);
  x.battIslandFloorE = ISLAND_FLOOR * hh.battery.cap_kWh;
  x.battFloorE = x.battIslandFloorE;
  x.battMode = BM.island;
  x.evPlugged = s.plugged;
  x.evMode = EM.off;
  x.evCap = hh.ev.cap_kWh;
  x.evCharger_kW = hh.ev.charger_kW;
  x.evV2h_kW = hh.ev.v2h_kW;
  x.etaEv = EV_ETA;
  x.evV2hFloorE = s.v2hFloorE;
  x.v2hEnabled = useEv;
  let b = s.battE;
  let e = s.evE;
  const r: IslandResult = { hours: 0, steps: 0, fromBatt: 0, fromEv: 0, fromPv: 0, unserved: 0, minSocPct: (100 * b) / x.battCap, endBattE: b };
  const n = Math.min(maxSteps, h.n - s.i0);
  const opts: LoadOpts = { level, overrides: s.overrides, avgWeek: false, pvSurplus_kW: 0, smart: managed, cap_kW: null };
  const route = s.route;
  let k = 0;
  for (; k < n; k++) {
    const i = s.i0 + k;
    if (route) {
      e = Math.max(0, e - (route.trip[k] ?? 0));
      x.evPlugged = route.plugged[k] === 1;
      x.evV2hFloorE = route.floorE[k] ?? s.v2hFloorE;
    }
    const pv = s.pv[i] ?? 0;
    opts.pvSurplus_kW = Math.max(0, pv - (h.natTotal[i] ?? 0) + (h.dhwNat[i] ?? 0));
    const env = { tOut: h.tOut[i] ?? 0, poa: h.poa[i] ?? 0, hour: h.hour[i] ?? 0, date: h.date[i] ?? '' };
    x.pv_kW = pv;
    x.battE = b;
    x.evE = e;
    if (managed) opts.cap_kW = islandSupply_kW(x);
    applyLevel(cfg, specs, env, st, h.stat, i * A, opts, out);
    x.demand_kW = out.total;
    dispatch(x, O);
    r.fromBatt += (O[7] ?? 0) * H_DT;
    r.fromEv += (O[10] ?? 0) * H_DT;
    r.fromPv += (O[0] ?? 0) * H_DT;
    r.unserved += (O[O_UNSERVED] ?? 0) * H_DT;
    b = O[O_BATT_E] ?? b;
    e = O[O_EV_E] ?? e;
    r.minSocPct = Math.min(r.minSocPct, (100 * b) / x.battCap);
    const frac = out.total > 1e-9 ? Math.min(1, (O[O_SERVED] ?? 0) / out.total) : 1;
    commitThermal(cfg, specs, env, st, out, frac, H_DT, dhwIdx, boilerIdx);
    if (stopOnUnserved && r.unserved > UNSERVED_TOL_KWH) break;
  }
  r.steps = k;
  r.hours = Math.min(AUTONOMY_CAP_H, (k * H_STEP_MS) / HOUR_MS);
  r.endBattE = b;
  return r;
}

const SUSTAIN_STEPS = 12; // solar must carry the house for 1 h
const TODAY_UNTIL_H = 11; // after 11:00 a sunny spell later today does not count as "solar takes over"

/** Critical and critical + essential (incl. heating and hot water) natural demand at step i. */
function coreDemand(s: IslandStart, i: number): { crit: number; core: number } {
  const { h, specs } = s;
  const A = specs.length;
  let crit = 0;
  let core = (h.heatNat[i] ?? 0) + (h.dhwNat[i] ?? 0);
  for (let a = 0; a < A; a++) {
    const tier = specs[a]?.tier;
    const d = h.stat[i * A + a] ?? 0;
    if (tier !== 'comfort') core += d;
    if (tier === 'critical') crit += d;
  }
  return { crit, core };
}

/**
 * Goal instant: the restore ETA, the 72 h cap, or when solar takes over — the first time from the next sunrise
 * (from now if before 11:00) that P50 PV covers critical + essential demand for a whole hour, + 1 h margin. If solar
 * never does (overcast Nordic winter), when it covers the critical loads for an hour. If solar never carries even
 * the critical loads within the look-ahead (a snowed-over roof in a Nordic winter), the next local sunrise + 1 h —
 * never the 72 h cap, which would otherwise force live shedding to treat "wait for the cap" as unreachable by any
 * livable level and escalate straight to frost protection.
 */
export function goalTime(s: IslandStart, goal: ShedGoal, restoreEta: number | null): { goal: ShedGoal; goal_ms: number | null } {
  const { h } = s;
  const now = h.t0 + s.i0 * H_STEP_MS;
  const cap = now + AUTONOMY_CAP_H * HOUR_MS;
  if (goal === 'max') return { goal, goal_ms: cap };
  if (goal === 'restore' && restoreEta !== null) return { goal, goal_ms: Math.min(cap, restoreEta) };
  let i = s.i0;
  if ((h.hour[i] ?? 0) >= TODAY_UNTIL_H) while (i < h.n && h.date[i] === h.date[s.i0]) i++;
  const at = (k: number): number => Math.min(cap, h.t0 + (k - SUSTAIN_STEPS + 1) * H_STEP_MS + HOUR_MS);
  let run = 0;
  let critRun = 0;
  let critAt: number | null = null;
  for (; i < h.n; i++) {
    const pv = s.pv[i] ?? 0;
    const d = coreDemand(s, i);
    run = pv > 0 && pv >= d.core ? run + 1 : 0;
    if (run >= SUSTAIN_STEPS) return { goal: 'sunrise', goal_ms: at(i) };
    critRun = pv > d.crit + 0.1 ? critRun + 1 : 0;
    if (critAt === null && critRun >= SUSTAIN_STEPS) critAt = at(i);
  }
  return { goal: 'sunrise', goal_ms: critAt ?? nextSunUpPlus1h(s, cap) };
}

/** First step at/after now the sun is up (clear-sky POA > 0, so weather can never push this out) with the forecast
 *  P50 PV actually producing, + 1 h margin. Falls back to the cap only if the look-ahead never sees daylight. */
function nextSunUpPlus1h(s: IslandStart, cap: number): number {
  const { h } = s;
  for (let i = s.i0; i < h.n; i++) {
    if ((h.pc[i] ?? 0) > 0 && (s.pv[i] ?? 0) > 0) return Math.min(cap, h.t0 + i * H_STEP_MS + HOUR_MS);
  }
  return cap;
}

/** Appliance ids switched off (shed or deferred) at a level. */
export function shedIdsFor(specs: readonly ApplianceSpec[], level: ShedLevel, overrides: Readonly<Record<string, Override>>): string[] {
  const ids: string[] = [];
  for (const s of specs) {
    const ov = overrides[s.id] ?? 'auto';
    if (ov === 'protect' || ov === 'on') continue;
    const off = (level >= 1 && s.deferrable) || (level >= 2 && s.tier === 'comfort') || (level >= 5 && s.tier === 'essential');
    if (off) ids.push(s.id);
  }
  return ids;
}

/** The deepest level a displayed backup number may count: level 4 keeps the house at 16 °C. Level 5 (frost protection,
 *  essentials off) is a live last resort only, never a promise on screen. */
export const DISPLAY_MAX_LEVEL = 4;
const SURVIVAL: ShedLevel = 5;

interface Sweep {
  /** Display: lowest level ≤ 4 that lasts the whole 72 h look-ahead, else the longest-lasting level ≤ 4. */
  display: { level: ShedLevel; hours: number };
  /** Live shedding: lowest level ≤ 4 that reaches the goal; else level 4; level 5 only as a last resort. */
  live: ShedLevel;
  liveHours: number;
}

/** Below this many hours at level 4 (the deepest livable level, with the car when it can help), live shedding
 *  escalates to level 5 (frost protection) as a last resort. At or above it, level 4 is the floor — a full battery
 *  and a home car are never read as "no livable level reaches the goal" just because the goal itself is far off. */
export const LIVE_ESCALATE_H = 3;

/** Hours at each livable level (lightest first) until one lasts the look-ahead; both choices come from one pass. */
function sweep(s: IslandStart, useEv: boolean, goalSteps: number, maxSteps: number): Sweep {
  let best: { level: ShedLevel; hours: number } = { level: 0, hours: -1 };
  let live: { level: ShedLevel; hours: number } | null = null;
  let levelFour: { hours: number } = { hours: 0 };
  for (let L = 0 as ShedLevel; L <= DISPLAY_MAX_LEVEL; L = (L + 1) as ShedLevel) {
    const r = simulateIsland(s, L, useEv, true, maxSteps);
    if (live === null && r.steps >= goalSteps) live = { level: L, hours: r.hours };
    if (r.hours > best.hours) best = { level: L, hours: r.hours };
    if (L === DISPLAY_MAX_LEVEL) levelFour = { hours: r.hours };
    if (r.steps >= maxSteps) {
      const chosen = live ?? { level: L, hours: r.hours };
      return { display: { level: L, hours: r.hours }, live: chosen.level, liveHours: chosen.hours };
    }
  }
  if (live !== null) return { display: best, live: live.level, liveHours: live.hours };
  // No level ≤ 4 reaches the goal (a goal far beyond what any livable level can hold). Stay at level 4 — the
  // deepest livable level — unless even that can't hold for 3 h from now, the only case that still escalates.
  if (levelFour.hours >= LIVE_ESCALATE_H) return { display: best, live: DISPLAY_MAX_LEVEL, liveHours: levelFour.hours };
  const survival = simulateIsland(s, SURVIVAL, useEv, true, maxSteps);
  return { display: best, live: SURVIVAL, liveHours: survival.hours };
}

const CAR_MIN_KWH = 0.5; // less than this above the floor is not worth a third number

/** The car is home, or comes home within the look-ahead, with energy above its V2H floor. */
function carCanHelp(s: IslandStart, maxSteps: number): boolean {
  const r = s.route;
  if (!r) return s.plugged && s.evE > s.v2hFloorE + CAR_MIN_KWH;
  let e = s.evE;
  const n = Math.min(maxSteps, r.plugged.length);
  for (let k = 0; k < n; k++) {
    e -= r.trip[k] ?? 0;
    if (r.plugged[k] === 1 && e > (r.floorE[k] ?? s.v2hFloorE) + CAR_MIN_KWH) return true;
  }
  return false;
}

export interface AutonomyResult extends Autonomy {
  /** Level Lumen applies when islanded (goal-chosen), and how long the house lasts at it. Not on the wire. */
  liveLevel: ShedLevel;
  liveHours: number;
}

/**
 * The three autonomy numbers, each the MOST the house can last with that means at a livable level (≤ 4, so less sun
 * never shows more hours and the figure never assumes a house at frost protection): as-is (L0, no car), smart
 * shedding (lowest level ≤ 4 lasting the 72 h look-ahead, else the longest-lasting one) and smart + car (the same
 * with V2H down to its floor). `level` reports those display levels and `reaches` whether each displayed value
 * reaches the goal. Live shedding uses a separate, goal-chosen level: the lowest level ≤ 4 that reaches the goal
 * (with the car when it can help), escalating to level 5 only when none does; `shedIds` lists what it switches off.
 */
export function computeAutonomy(s: IslandStart, goal: ShedGoal, restoreEta: number | null, v2hEnabled: boolean, overridesForIds: Readonly<Record<string, Override>>): AutonomyResult {
  const now = s.h.t0 + s.i0 * H_STEP_MS;
  const maxSteps = Math.round((AUTONOMY_CAP_H * HOUR_MS) / H_STEP_MS);
  const g = goalTime(s, goal, restoreEta);
  const goalSteps = Math.max(1, Math.min(maxSteps, Math.ceil(((g.goal_ms ?? now) - now) / H_STEP_MS)));
  const goalH = (goalSteps * H_STEP_MS) / HOUR_MS;
  const asIs = simulateIsland(s, 0, false, false, maxSteps).hours;
  const smart = sweep(s, false, goalSteps, maxSteps);
  const car = v2hEnabled && carCanHelp(s, maxSteps) ? sweep(s, true, goalSteps, maxSteps) : smart;
  const shed = Math.max(asIs, smart.display.hours);
  const shedEv = Math.max(shed, car.display.hours);
  const liveLevel = car.live;
  const reach = (hrs: number): boolean => hrs + 1e-9 >= Math.min(goalH, AUTONOMY_CAP_H);
  return {
    computed_ms: now, goal: g.goal, goal_ms: g.goal_ms, asIs_h: asIs, shed_h: shed, shedEv_h: shedEv,
    level: [0, smart.display.level, car.display.level], reaches: [reach(asIs), reach(shed), reach(shedEv)],
    shedIds: shedIdsFor(s.specs, liveLevel, overridesForIds), liveLevel, liveHours: car.liveHours,
  };
}
