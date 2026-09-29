// Household demand per appliance (SPEC §3.2) and outage shedding levels (SPEC §3.6).
import type { ShedLevel, Tier } from '../shared/contract';
import { daysMatch, daysShare, profileKW, profileMinutes, type ApplianceSpec } from './appliances';
import type { CityConfig } from './cities';
import { rng, seedOf } from './rng';
import { heatDemand, initialIndoor, stepThermal, T_HEAT, type HeatDemand } from './thermal';
import { localToUtc, type LocalTime } from './time';
import type { DayTruth } from './weather';

export type Override = 'auto' | 'on' | 'off' | 'protect';
/** LED lighting: 40 W of always-lit fixtures after dark plus up to 240 W in the evening. */
const LIGHTS_BASE_KW = 0.04;
const LIGHTS_SPAN_KW = 0.24;
export const ST_IDLE = 0;
export const ST_ON = 1;
export const ST_ECO = 2;
export const ST_DEFERRED = 3;
export const ST_SHED = 4;
export const STATUS_NAMES = ['idle', 'on', 'eco', 'deferred', 'shed'] as const;

export interface LoadState {
  tIn: number;
  dhwDone: number; // kWh_th delivered today
  dhwDate: string;
  manual: Float64Array; // manual cycle start (ms) per appliance, NaN = none
  shift: Array<Map<number, number>>; // scheduled start → actual start (deferrals)
}

export interface LoadEnv {
  ts: number;
  lt: LocalTime;
  truth: DayTruth;
  prevTruth: DayTruth;
  tOut: number;
  poa: number; // actual plane irradiance kW/m² (gains)
  sunElev: number;
}

export interface LoadOpts {
  level: ShedLevel;
  overrides: Readonly<Record<string, Override>>;
  avgWeek: boolean;
  pvSurplus_kW: number; // for hot-water solar diversion (Lumen only)
  smart: boolean;
  cap_kW: number | null; // Lumen keeps Σ kW ≤ backup limit in island mode
}

export interface LoadOut {
  want: Float64Array;
  kW: Float64Array;
  status: Uint8Array;
  heat: HeatDemand;
  wantTotal: number;
  total: number;
}

export function createLoadState(cfg: CityConfig, specs: readonly ApplianceSpec[], tOutMean: number, date: string): LoadState {
  return {
    tIn: initialIndoor(cfg.heat, tOutMean),
    dhwDone: 0,
    dhwDate: date,
    manual: new Float64Array(specs.length).fill(NaN),
    shift: specs.map(() => new Map<number, number>()),
  };
}

export function cloneLoadState(s: LoadState): LoadState {
  return { tIn: s.tIn, dhwDone: s.dhwDone, dhwDate: s.dhwDate, manual: s.manual.slice(), shift: s.shift.map((m) => new Map(m)) };
}

export function createLoadOut(n: number): LoadOut {
  return { want: new Float64Array(n), kW: new Float64Array(n), status: new Uint8Array(n),
    heat: { q_kW: 0, el_kW: 0, cooling: false }, wantTotal: 0, total: 0 };
}

const jitterCache = new WeakMap<DayTruth, Map<string, number>>();

/** Seeded ±20 min start jitter (hours) per appliance per day. */
export function jitterH(truth: DayTruth, id: string): number {
  let m = jitterCache.get(truth);
  if (!m) {
    m = new Map();
    jitterCache.set(truth, m);
  }
  let j = m.get(id);
  if (j === undefined) {
    j = ((rng(seedOf(truth.seed, id))() - 0.5) * 40) / 60;
    m.set(id, j);
  }
  return j;
}

const startCache = new WeakMap<DayTruth, Map<string, number[]>>();

/** Scheduled (jittered) cycle starts of one appliance on one local day. */
export function cycleStarts(cfg: CityConfig, spec: ApplianceSpec, truth: DayTruth, dow: number, avgWeek: boolean): number[] {
  if (spec.model.kind !== 'cycle') return [];
  let m = startCache.get(truth);
  if (!m) {
    m = new Map();
    startCache.set(truth, m);
  }
  const key = `${spec.id}|${avgWeek ? 'a' : dow}`;
  const hit = m.get(key);
  if (hit) return hit;
  const j = spec.jitter ? jitterH(truth, spec.id) : 0;
  const out: number[] = [];
  for (const slot of spec.model.slots) {
    if (avgWeek || daysMatch(slot.days, dow)) out.push(localToUtc(truth.date, slot.at + j, cfg.id));
  }
  m.set(key, out);
  return out;
}

function cycleWant(cfg: CityConfig, spec: ApplianceSpec, i: number, env: LoadEnv, st: LoadState, avgWeek: boolean): number {
  if (spec.model.kind !== 'cycle') return 0;
  const profile = spec.model.profile;
  const share = avgWeek ? daysShare(spec.model.slots[0]?.days ?? 'all') : 1;
  let kW = 0;
  const shifts = st.shift[i];
  const prevDow = (env.lt.dow + 6) % 7;
  for (const [truth, dow] of [[env.truth, env.lt.dow], [env.prevTruth, prevDow]] as const) {
    for (const s of cycleStarts(cfg, spec, truth, dow, avgWeek)) {
      const start = shifts?.get(s) ?? s;
      kW += profileKW(profile, (env.ts - start) / 60_000) * share;
    }
  }
  const man = st.manual[i] ?? NaN;
  if (!Number.isNaN(man)) kW += profileKW(profile, (env.ts - man) / 60_000);
  return kW;
}

/** Demand that does not depend on thermal or tank state. */
export function staticWant(cfg: CityConfig, spec: ApplianceSpec, i: number, env: LoadEnv, st: LoadState, avgWeek: boolean): number {
  const h = env.lt.hour;
  const m = spec.model;
  switch (m.kind) {
    case 'constant':
      return m.kW;
    case 'duty': {
      const phase = (env.truth.seed % 1000) / 1000 * m.periodMin;
      const minute = (env.ts / 60_000 + phase + i * 7) % m.periodMin;
      return minute < m.onMin ? m.kW : 0;
    }
    case 'lights': {
      if (env.sunElev >= 3 || h < 6 || h >= 23.5) return 0;
      const w = h >= 17 && h < 22.5 ? 1 : h < 9 ? 0.5 : 0.2;
      return LIGHTS_BASE_KW + LIGHTS_SPAN_KW * w;
    }
    case 'window': {
      if (m.months && !m.months.includes(env.lt.m)) return 0;
      const j = spec.jitter ? jitterH(env.truth, spec.id) : 0;
      let kW = 0;
      for (const w of m.windows) {
        if (!avgWeek && !daysMatch(w.days, env.lt.dow)) continue;
        if (h >= w.from + j && h < w.to + j) kW += m.kW * (avgWeek ? daysShare(w.days) : 1);
      }
      return kW;
    }
    case 'cycle':
      return cycleWant(cfg, spec, i, env, st, avgWeek);
    case 'bursts':
      return h >= m.from && h < m.to && ((h - m.from) % m.everyH) * 60 < m.minutes ? m.kW : 0;
    case 'boiler':
      return env.truth.tMean < 13 ? m.kW : 0;
    default:
      return 0;
  }
}

/** Minimal thermal / tank state and instant conditions used by `applyLevel`. */
export interface LevelEnv {
  tOut: number;
  poa: number;
  hour: number;
  date: string;
}

const dhwFactors = new WeakMap<CityConfig, Float64Array>();

/**
 * Seasonal hot-water need: colder mains water in winter, warmer in summer (± ~1.2 % per °C of the month's mean
 * temperature against the annual mean, within 0.8–1.2).
 */
export function dhwSeasonFactor(cfg: CityConfig, month: number): number {
  let f = dhwFactors.get(cfg);
  if (!f) {
    const annual = cfg.tempMonthly.reduce((a, b) => a + b, 0) / 12;
    f = new Float64Array(12).map((_, i) => Math.min(1.2, Math.max(0.8, 1 - 0.012 * ((cfg.tempMonthly[i] ?? annual) - annual))));
    dhwFactors.set(cfg, f);
  }
  return f[month - 1] ?? 1;
}

function monthOf(date: string): number {
  return (date.charCodeAt(5) - 48) * 10 + (date.charCodeAt(6) - 48);
}

function dhwKW(cfg: CityConfig, env: LevelEnv, st: LoadState, opts: LoadOpts, level: ShedLevel): { want: number; kW: number } {
  const full = cfg.dhw.kWhThPerDay * dhwSeasonFactor(cfg, monthOf(env.date));
  const done = st.dhwDate === env.date ? st.dhwDone : 0;
  const required = env.hour >= 16 ? full : env.hour >= 5 ? full / 2 : 0;
  const scheduled = done < required - 1e-9;
  const solar = opts.smart && opts.pvSurplus_kW >= 0.8 * cfg.dhw.el_kW && done < full - 1e-9;
  const want = scheduled ? cfg.dhw.el_kW : 0;
  if (level >= 5) return { want, kW: 0 };
  if (level >= 3) return { want, kW: solar ? cfg.dhw.el_kW : 0 };
  return { want, kW: scheduled || solar ? cfg.dhw.el_kW : 0 };
}

/** Level 4 "cool but livable": the house drifts down to this and is held there (°C). */
export const T_LIVABLE = 16;
/** Level 5 survival: frost protection only (°C). */
export const T_FROST = 10;

/** Heating setpoint by shedding level: 21 °C, 19 °C at level 3, then drift down to 16 °C (4) or 10 °C (5) and hold. */
export function heatSetpoint(level: ShedLevel, tIn: number, ov: Override): number | null {
  if (ov === 'off') return null;
  if (ov === 'on') return T_HEAT + 1.5;
  if (ov === 'protect' || level < 3) return T_HEAT;
  if (level === 3) return T_HEAT - 2;
  const hold = level === 4 ? T_LIVABLE : T_FROST;
  return tIn > hold ? null : hold;
}

/** Tier used for shedding; air conditioning counts as comfort while cooling. */
export function effectiveTier(spec: ApplianceSpec, cooling: boolean): Tier {
  return spec.model.kind === 'heat' && cooling ? 'comfort' : spec.tier;
}

const scratchStatic = new Float64Array(32);

/** Full evaluation for the live step: static demand of every appliance, then the shedding level. */
export function evalLoads(cfg: CityConfig, specs: readonly ApplianceSpec[], env: LoadEnv, st: LoadState, opts: LoadOpts, out: LoadOut): void {
  for (let i = 0; i < specs.length; i++) {
    const spec = specs[i] as ApplianceSpec;
    scratchStatic[i] = spec.model.kind === 'heat' || spec.model.kind === 'dhw' ? 0 : staticWant(cfg, spec, i, env, st, opts.avgWeek);
  }
  applyLevel(cfg, specs, { tOut: env.tOut, poa: env.poa, hour: env.lt.hour, date: env.lt.date }, st, scratchStatic, 0, opts, out);
}

/**
 * Apply overrides, shedding level and (Lumen, island) the backup-limit cap to precomputed static demands.
 * Shared verbatim by the live step and the island forward simulation.
 */
export function applyLevel(cfg: CityConfig, specs: readonly ApplianceSpec[], env: LevelEnv, st: LoadState, stat: Float64Array, offset: number, opts: LoadOpts, out: LoadOut): void {
  const { level } = opts;
  out.heat = NO_HEAT;
  let wt = 0;
  let t = 0;
  for (let i = 0; i < specs.length; i++) {
    const spec = specs[i] as ApplianceSpec;
    const ov = opts.overrides[spec.id] ?? 'auto';
    let want = 0;
    let kW = 0;
    let status = ST_IDLE;
    if (spec.model.kind === 'heat') {
      const natural = heatDemand(cfg.heat, st.tIn, env.tOut, env.poa, T_HEAT);
      const actual = heatDemand(cfg.heat, st.tIn, env.tOut, env.poa, heatSetpoint(level, st.tIn, ov));
      const shedCooling = actual.cooling && level >= 2 && ov !== 'protect' && ov !== 'on';
      want = natural.el_kW;
      out.heat = shedCooling ? { q_kW: 0, el_kW: 0, cooling: true } : actual;
      kW = out.heat.el_kW;
      if (ov === 'off') status = ST_IDLE;
      else if (shedCooling) status = ST_SHED;
      else if (kW + 1e-6 < want) status = kW > 0 || level < 5 ? ST_ECO : ST_SHED;
      else status = kW > 0 ? ST_ON : ST_IDLE;
    } else if (spec.model.kind === 'dhw') {
      const d = dhwKW(cfg, env, st, opts, ov === 'protect' || ov === 'on' ? 0 : level);
      want = d.want;
      kW = ov === 'off' ? 0 : ov === 'on' ? cfg.dhw.el_kW : d.kW;
      status = kW > 0 ? ST_ON : want > 0 ? (level >= 5 ? ST_SHED : ST_ECO) : ST_IDLE;
    } else {
      want = stat[offset + i] ?? 0;
      kW = want;
      status = kW > 1e-9 ? ST_ON : ST_IDLE;
      if (ov === 'off') {
        kW = 0;
        status = ST_IDLE;
      } else if (ov === 'on' && spec.model.kind !== 'cycle') {
        kW = nominalKW(spec);
        status = ST_ON;
      } else if (ov !== 'protect' && ov !== 'on' && want > 0) {
        const r = shedStatic(spec, level, want);
        kW = r.kW;
        status = r.status;
      }
    }
    // Demand includes load Lumen adds on purpose (solar hot water, "on" overrides): shed = demand − drawn ≥ 0.
    want = Math.max(want, kW);
    out.want[i] = want;
    out.kW[i] = kW;
    out.status[i] = status;
    wt += want;
    t += kW;
  }
  out.wantTotal = wt;
  out.total = opts.cap_kW !== null && t > opts.cap_kW ? capToLimit(specs, opts, out, t) : t;
}

const NO_HEAT: HeatDemand = { q_kW: 0, el_kW: 0, cooling: false };

function nominalKW(spec: ApplianceSpec): number {
  const m = spec.model;
  if (m.kind === 'constant' || m.kind === 'duty' || m.kind === 'window' || m.kind === 'bursts' || m.kind === 'boiler') return m.kW;
  if (m.kind === 'lights') return LIGHTS_BASE_KW + LIGHTS_SPAN_KW;
  return 0;
}

function shedStatic(spec: ApplianceSpec, level: ShedLevel, want: number): { kW: number; status: number } {
  if (level >= 1 && spec.deferrable) return { kW: 0, status: ST_DEFERRED };
  if (level >= 2 && spec.tier === 'comfort') return { kW: 0, status: ST_SHED };
  if (level >= 5 && spec.tier === 'essential') return { kW: 0, status: ST_SHED };
  if (level >= 4 && spec.id === 'cooking') return { kW: Math.min(want, 1.1), status: want > 1.1 ? ST_ECO : ST_ON };
  if (level >= 3 && spec.model.kind === 'lights') return { kW: want * 0.6, status: ST_ECO };
  return { kW: want, status: ST_ON };
}

/** Drop comfort, then essential loads (largest first) until Σ kW ≤ cap; critical and protected loads stay. */
function capToLimit(specs: readonly ApplianceSpec[], opts: LoadOpts, out: LoadOut, total0: number): number {
  const cap = opts.cap_kW ?? Infinity;
  let total = total0;
  for (const tier of ['comfort', 'essential'] as const) {
    while (total > cap + 1e-9) {
      let best = -1;
      let bestKW = 0;
      for (let i = 0; i < specs.length; i++) {
        const spec = specs[i] as ApplianceSpec;
        const ov = opts.overrides[spec.id] ?? 'auto';
        if (ov === 'protect' || ov === 'on') continue;
        if (effectiveTier(spec, out.heat.cooling) !== tier) continue;
        const k = out.kW[i] ?? 0;
        if (k > bestKW) {
          best = i;
          bestKW = k;
        }
      }
      if (best < 0) break;
      total -= bestKW;
      out.kW[best] = 0;
      out.status[best] = ST_SHED;
      if ((specs[best] as ApplianceSpec).model.kind === 'heat') out.heat = { q_kW: 0, el_kW: 0, cooling: out.heat.cooling };
    }
  }
  return total;
}

/** Advance indoor temperature and hot-water tank; `servedFrac` scales delivered power under shortfall. */
export function commitThermal(cfg: CityConfig, specs: readonly ApplianceSpec[], env: LevelEnv, st: LoadState, out: LoadOut, servedFrac: number, dt_h: number, dhwIdx: number, boilerIdx: number): void {
  if (st.dhwDate !== env.date) {
    st.dhwDate = env.date;
    st.dhwDone = 0;
  }
  if (dhwIdx >= 0) st.dhwDone += (out.kW[dhwIdx] ?? 0) * servedFrac * cfg.dhw.cop * dt_h;
  let q: number;
  if (cfg.heat.kind === 'gas') {
    const gasOn = boilerIdx >= 0 && (out.kW[boilerIdx] ?? 0) * servedFrac > 0;
    q = gasOn ? heatDemand(cfg.heat, st.tIn, env.tOut, env.poa, T_HEAT).q_kW : 0;
  } else {
    q = out.heat.q_kW * servedFrac;
  }
  st.tIn = stepThermal(cfg.heat, st.tIn, env.tOut, env.poa, q, dt_h);
}

export function specIndex(specs: readonly ApplianceSpec[], kind: ApplianceSpec['model']['kind']): number {
  return specs.findIndex((s) => s.model.kind === kind);
}

/** Clear finished manual cycles (override "on" starts a single run). Returns ids whose run just ended. */
export function expireManual(specs: readonly ApplianceSpec[], st: LoadState, ts: number): string[] {
  const ended: string[] = [];
  for (let i = 0; i < specs.length; i++) {
    const man = st.manual[i] ?? NaN;
    const spec = specs[i] as ApplianceSpec;
    if (!Number.isNaN(man) && spec.model.kind === 'cycle' && ts - man > profileMinutes(spec.model.profile) * 60_000) {
      st.manual[i] = NaN;
      ended.push(spec.id);
    }
  }
  return ended;
}

/** Push a deferred cycle's start forward so it restarts once shedding ends. */
export function pushDeferred(cfg: CityConfig, specs: readonly ApplianceSpec[], env: LoadEnv, st: LoadState, out: LoadOut, until: number): void {
  for (let i = 0; i < specs.length; i++) {
    const spec = specs[i] as ApplianceSpec;
    if (out.status[i] !== ST_DEFERRED || (out.want[i] ?? 0) <= 0 || spec.model.kind !== 'cycle') continue;
    const prevDow = (env.lt.dow + 6) % 7;
    const dur = profileMinutes(spec.model.profile) * 60_000;
    for (const [truth, dow] of [[env.truth, env.lt.dow], [env.prevTruth, prevDow]] as const) {
      for (const s of cycleStarts(cfg, spec, truth, dow, false)) {
        const start = st.shift[i]?.get(s) ?? s;
        if (env.ts >= start && env.ts < start + dur) st.shift[i]?.set(s, until);
      }
    }
  }
}
