// Re-plan: project the world, issue the forecast, build the 36 h DP problem and run the active strategy.
import type { Forecast, Plan, Settings } from '../shared/contract';
import { evPresence, floorSeries, v2hFloorE, type EvSched } from './evsched';
import { BM, EM, type FlowInput } from './flows';
import { buildForecast, pvP50 } from './forecast';
import { buildHorizon, type Horizon } from './horizon';
import { EV_ETA, etaBatt, ISLAND_FLOOR } from './house';
import type { LoadState } from './load';
import { rollout, solvePlan, stormEndOf, type DpProblem, type Rollout, type Step } from './optimizer';
import { knownUntil } from './tariff';
import { HOUR_MS, local } from './time';
import type { Window, World } from './world';

export const PLAN_K = 72;
export const PLAN_STEP_MS = 30 * 60_000;
export const HORIZON_H = 73; // 72 h autonomy after a plan issued up to 15 min ago

export interface PlanInputs {
  world: World;
  settings: Settings;
  now: number;
  battE: number;
  evE: number;
  ev: EvSched;
  windows: readonly Window[];
  /** Pending or ongoing storm: Storm Guard wants a full battery (and car at its storm target) from ETA to end. */
  storm: { eta_ms: number; end_ms: number } | null;
  gridUp: boolean;
  /** Reserve refill due by (anchored when the battery first sat below the reserve with the grid up). */
  refillBy: number | null;
  /** Known upcoming risks (published queue windows, a pending storm) that a reserve refill must beat. */
  risks: readonly Risk[];
  load: LoadState;
  /** Also price Storm Guard (a second DP without it): only for the storm-warning card, never on routine re-plans. */
  protectionCost?: boolean;
  nb?: number;
  ne?: number;
}

export interface Risk {
  at_ms: number;
  kind: 'queue' | 'storm';
}

/** Reserve refill after an outage: back at the reserve before the next known risk, or within 8 h. */
export interface Refill {
  deadline_ms: number;
  risk: Risk['kind'] | null;
}

export const REFILL_WITHIN_MS = 8 * 3_600_000;
const REFILL_TOL = 0.005; // fraction of battery capacity

/** A refill is due when the grid is up and the battery sits below the reserve (e.g. right after an outage). */
export function refillDue(gridUp: boolean, battE: number, reserveE: number, cap: number): boolean {
  return gridUp && battE < reserveE - REFILL_TOL * cap;
}

export function refillFor(inp: Pick<PlanInputs, 'gridUp' | 'battE' | 'now' | 'risks' | 'refillBy'>, reserveE: number, cap: number): Refill | null {
  if (!refillDue(inp.gridUp, inp.battE, reserveE, cap)) return null;
  let refill: Refill = { deadline_ms: inp.refillBy ?? inp.now + REFILL_WITHIN_MS, risk: null };
  for (const r of inp.risks) if (r.at_ms > inp.now && r.at_ms < refill.deadline_ms) refill = { deadline_ms: r.at_ms, risk: r.kind };
  return refill;
}

export interface PlanOutput {
  horizon: Horizon;
  /** 5-min P50 PV over the whole horizon (island autonomy and shedding decide from it, not from the truth). */
  pvP50: Float64Array;
  forecast: Forecast;
  plan: Plan;
  roll: Rollout;
  problem: DpProblem;
  protectionCost: number | null;
  refill: Refill | null;
}

/** Wall-clock for solve-time diagnostics only (the simulated clock never reads it). */
const perf = (globalThis as { performance?: { now(): number } }).performance;
const nowMs = (): number => perf?.now() ?? 0;

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? (s[Math.floor(s.length / 2)] ?? 0) : 0;
}

function vatOf(w: World): number {
  return w.cfg.tariff.kind === 'spot' ? w.cfg.tariff.vat : 1;
}

/** Median import price over the last 12 h (terminal value of stored energy). */
function trailingMedian(w: World, now: number): number {
  const xs: number[] = [];
  for (let t = now - 12 * HOUR_MS; t < now; t += PLAN_STEP_MS) xs.push(w.exo(t).price.imp);
  return median(xs);
}

function overlaps(ws: readonly Window[], a: number, b: number): boolean {
  for (const w of ws) if (Math.min(b, w.end_ms) - Math.max(a, w.start_ms) > (b - a) / 2) return true;
  return false;
}

export function buildProblem(inp: PlanInputs, f: Forecast, t0: number, h: Horizon): DpProblem {
  const { world, settings } = inp;
  const cfg = world.cfg;
  const hh = cfg.household;
  const K = PLAN_K;
  const avg = (arr: number[], k: number): number => ((arr[2 * k] ?? 0) + (arr[2 * k + 1] ?? 0)) / 2;
  const pv = new Float64Array(K);
  const load = new Float64Array(K);
  const pImp = new Float64Array(K);
  const pExp = new Float64Array(K);
  const limit = new Float64Array(K);
  const up = new Uint8Array(K);
  for (let k = 0; k < K; k++) {
    pv[k] = avg(f.pv_kW.p50, k);
    load[k] = avg(f.load_kW.p50, k);
    pImp[k] = avg(f.price.p50, k);
    pExp[k] = avg(f.exportPrice, k);
    let lim = Infinity;
    for (let q = 0; q < 6; q++) lim = Math.min(lim, h.limit[6 * k + q] ?? hh.importLimit_kW);
    limit[k] = lim;
    up[k] = overlaps(inp.windows, t0 + k * PLAN_STEP_MS, t0 + (k + 1) * PLAN_STEP_MS) ? 0 : 1;
  }
  const pres = evPresence(cfg, settings.evDeparture_hhmm, inp.ev, t0, K, PLAN_STEP_MS);
  const maxP = Math.max(...pImp);
  const minP = Math.min(...pImp);
  const etaB = etaBatt(cfg);
  const pTilde = trailingMedian(world, inp.now);
  const guard = settings.stormGuard && inp.storm !== null && inp.storm.end_ms > t0;
  const stormStage = guard && inp.storm ? Math.max(0, Math.floor((inp.storm.eta_ms - t0) / PLAN_STEP_MS)) : -1;
  const stormEnd = guard && inp.storm ? Math.min(K, Math.ceil((inp.storm.end_ms - t0) / PLAN_STEP_MS)) : -1;
  const stormOn = stormStage >= 0 && stormStage < K;
  const reserveE = (settings.reserve_pct / 100) * hh.battery.cap_kWh;
  const refill = refillFor(inp, reserveE, hh.battery.cap_kWh);
  // State at the start of the last stage that ends before the deadline (conservative: the grid may drop mid-stage).
  const refillStage = refill ? Math.max(1, Math.min(K - 1, Math.floor((refill.deadline_ms - t0) / PLAN_STEP_MS))) : -1;
  return {
    t0, K, dt_h: 0.5, pv, load, pImp, pExp, limit, up, plugged: pres.plugged, trip: pres.trip,
    battCap: hh.battery.cap_kWh, battCharge_kW: hh.battery.charge_kW, battDischarge_kW: hh.battery.discharge_kW, etaB,
    reserveE, islandFloorE: ISLAND_FLOOR * hh.battery.cap_kWh, refillStage, refillE: reserveE,
    inverter_kW: hh.inverter_kW, backup_kW: hh.backup_kW, exportLimit_kW: hh.importLimit_kW, evCap: hh.ev.cap_kWh,
    evMaxE: evLimitE(settings, hh.ev.cap_kWh, stormOn), evCharger_kW: hh.ev.charger_kW, evV2h_kW: hh.ev.v2h_kW, etaEv: EV_ETA, v2hFloorE: v2hFloorE(settings, cfg, t0),
    v2hFloorAt: floorSeries(settings, cfg, t0, K, PLAN_STEP_MS), v2hEnabled: settings.v2hEnabled, evTargetE: (settings.evTarget_pct / 100) * hh.ev.cap_kWh, cDegB: cfg.degCost.battery,
    cDegEV: cfg.degCost.ev, lambda: 5 * maxP, M: 3 * maxP, stormStage: stormOn ? stormStage : -1, stormEnd: stormOn ? stormEnd : -1,
    Ms: 10 * maxP, stormEvE: (settings.stormEvTarget_pct / 100) * hh.ev.cap_kWh,
    termB: Math.max(0, (pTilde - cfg.degCost.battery) * etaB), termE: (0.95 * Math.max(0, minP)) / EV_ETA,
    b0: inp.battE, e0: inp.evE, Nb: inp.nb ?? 21, Ne: inp.ne ?? 21,
  };
}

/** The car's charge limit: the user's target, raised to the Storm Guard target while a storm is pending. */
export function evLimitE(settings: Settings, cap: number, storm: boolean): number {
  return (Math.max(settings.evTarget_pct, storm ? settings.stormEvTarget_pct : 0) / 100) * cap;
}

/** The car is at its charge limit (the target, or the storm target during a storm): nothing left to boost. */
export function evAtLimit(settings: Settings, cap: number, storm: boolean, evE: number): boolean {
  return evE >= evLimitE(settings, cap, storm) - 0.001 * cap;
}

function nextDepartureStage(p: DpProblem, k: number): number {
  for (let j = k; j < p.K; j++) if ((p.trip[j] ?? 0) > 0) return j;
  return -1;
}

/** EV charging that starts as late as possible and still reaches the target by departure. */
function latestStartEv(p: DpProblem, k: number, e: number, x: FlowInput): number {
  if (!x.evPlugged) return EM.off;
  const d = nextDepartureStage(p, k);
  if (d < 0 || e >= p.evTargetE) return EM.solar;
  const needH = (p.evTargetE - e) / (p.etaEv * p.evCharger_kW);
  return (d - k) * p.dt_h <= needH + 0.25 ? EM.charge : EM.solar;
}

function stormPrecharge(p: DpProblem, k: number, b: number, e: number, x: FlowInput): Step | null {
  if (p.stormStage < 0 || k >= stormEndOf(p) || !x.gridUp) return null;
  return {
    bm: b < p.battCap - 0.05 ? BM.charge : BM.hold, cmd_kW: p.battCharge_kW,
    em: x.evPlugged && e < p.stormEvE ? EM.charge : EM.solar, evCap_kW: Infinity,
  };
}

/** Rule-based refill for the `self` strategy: charge the reserve back as late as possible before the deadline. */
function latestRefill(p: DpProblem, k: number, b: number, x: FlowInput): Step | null {
  const stage = p.refillStage ?? -1;
  const target = p.refillE ?? 0;
  if (stage < 0 || k >= stage || b >= target || !x.gridUp) return null;
  const needH = (target - b) / (p.etaB * p.battCharge_kW);
  return (stage - k) * p.dt_h <= needH + 0.5 ? { bm: BM.charge, cmd_kW: p.battCharge_kW, em: EM.solar, evCap_kW: Infinity } : null;
}

export function selfPolicy(p: DpProblem): (k: number, b: number, e: number, x: FlowInput) => Step {
  return (k, b, e, x) => {
    const guard = stormPrecharge(p, k, b, e, x);
    if (guard) return guard;
    const ev = latestStartEv(p, k, e, x);
    const refill = latestRefill(p, k, b, x);
    return refill ? { ...refill, em: ev } : { bm: BM.self, cmd_kW: 0, em: ev, evCap_kW: Infinity };
  };
}

export function backupPolicy(p: DpProblem): (k: number, b: number, e: number, x: FlowInput) => Step {
  return (k, b, e, x) => stormPrecharge(p, k, b, e, x) ?? {
    bm: b < p.battCap - 0.05 ? BM.charge : BM.hold, cmd_kW: p.battCharge_kW, em: latestStartEv(p, k, e, x), evCap_kW: Infinity,
  };
}

/** "Without Lumen": self-consumption battery, EV charges at full power on plug-in to the target, no V2H. */
export function baselinePolicy(p: DpProblem): (k: number, b: number, e: number, x: FlowInput) => Step {
  return (_k, _b, e, x) => ({
    bm: BM.self, cmd_kW: 0, em: x.evPlugged && e < p.evTargetE - 0.01 ? EM.charge : EM.off, evCap_kW: Infinity,
  });
}

export function replan(inp: PlanInputs): PlanOutput {
  const { world } = inp;
  const t0 = Math.floor(inp.now / (15 * 60_000)) * 15 * 60_000;
  const horizon = buildHorizon(world, inp.load, inp.settings.overrides, t0, HORIZON_H);
  const ku = knownUntil(world.cfg, local(inp.now, world.city), inp.now);
  const forecast = buildForecast(world.cfg, world.seed, horizon, ku, vatOf(world)).forecast;
  const problem = buildProblem(inp, forecast, t0, horizon);
  const start = nowMs();
  let roll: Rollout;
  let protectionCost: number | null = null;
  const strategy = inp.settings.strategy;
  if (strategy === 'smart') {
    roll = solvePlan(problem);
    if (inp.protectionCost && problem.stormStage >= 0) protectionCost = roll.cost - solvePlan({ ...problem, stormStage: -1 }).cost;
  } else {
    roll = rollout(problem, strategy === 'self' ? selfPolicy(problem) : backupPolicy(problem));
  }
  const solve_ms = nowMs() - start;
  const base = rollout(problem, baselinePolicy(problem), true, false);
  const plan: Plan = {
    computed_ms: inp.now, solve_ms, t0_ms: t0, step_min: 30, batt_kW: roll.batt_kW, ev_kW: roll.ev_kW, grid_kW: roll.grid_kW,
    soc_pct: roll.soc_pct, evSoc_pct: roll.evSoc_pct, battMode: roll.battMode, evMode: roll.evMode, cost: roll.cost,
    baselineCost: base.cost,
  };
  const reserveE = problem.reserveE;
  return {
    horizon, pvP50: pvP50(world.cfg, world.seed, horizon), forecast, plan, roll, problem, protectionCost,
    refill: refillFor(inp, reserveE, problem.battCap),
  };
}
