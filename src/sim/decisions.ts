// Decision feed: plan segments over the next 12 h become explained decisions (deduped by overlapping segment),
// plus event decisions (outage, shedding, storm, spike, user changes). Newest first, ≤ 50.
import type { Decision, DecisionKind } from '../shared/contract';
import { explain, type DecisionData } from './explain';
import type { PlanOutput, Refill } from './planning';
import { nextDeparture, tripKWh } from './evsched';
import { markChanged, nextId, type EngineState } from './state';
import { hhmm, local } from './time';

const MAX = 50;
const LOOKAHEAD = 24; // 30-min steps = 12 h
const MIN_GAIN = { EUR: 0.1, UAH: 3 } as const; // smaller wins are not worth a feed entry
/** Info cards that end an alert: "Grid is back" and "The storm has passed" (the only info storm card) always take
 *  the headline; "Loads back on" takes it from the outage and shedding cards. Other info cards only fill an empty one.
 *  Exception: while the grid is down, "The storm has passed" must not un-say "Grid is down since …" — the storm
 *  window ending is not the same as the outage ending, and the island badge would contradict the headline. */
const ENDS_ALERT: ReadonlySet<DecisionKind> = new Set(['grid_restored', 'storm_guard']);
const LOADS_BACK_CLEARS: ReadonlySet<DecisionKind> = new Set(['outage', 'shed', 'restore_loads']);

function takesHeadline(s: EngineState, kind: DecisionKind, severity: Decision['severity']): boolean {
  if (severity !== 'info' || s.headline.decisionId === null) return true;
  const current = s.decisions.find((d) => d.id === s.headline.decisionId)?.kind;
  if (kind === 'storm_guard' && !s.gridUp && current === 'outage') return false;
  if (ENDS_ALERT.has(kind)) return true;
  return kind === 'restore_loads' && current !== undefined && LOADS_BACK_CLEARS.has(current);
}

export function addDecision(s: EngineState, kind: DecisionKind, severity: Decision['severity'], data: DecisionData, impact: number | null): Decision {
  const { title, text } = explain(kind, data, s.world.cfg.household.currency);
  const d: Decision = { id: nextId(s, 'dec'), ts_ms: s.ts, kind, severity, title, text, impact, data };
  if (takesHeadline(s, kind, severity)) s.headline = { text: title, decisionId: d.id };
  s.decisions.unshift(d);
  if (s.decisions.length > MAX) s.decisions.length = MAX;
  markChanged(s, 'decisions');
  return d;
}

type Kind = 'grid_charge' | 'hold' | 'export' | 'ev_schedule' | 'ev_v2h' | null;

function battKind(o: PlanOutput, k: number, reserveE: number): Kind {
  const r = o.roll;
  if ((r.gridIn_kWh[k] ?? 0) > 0.05) return 'grid_charge';
  if (r.battMode[k] === 'discharge' && (r.batt_kW[k] ?? 0) < -0.1 && (r.grid_kW[k] ?? 0) < -0.1) return 'export';
  const heldE = ((r.soc_pct[k] ?? 0) / 100) * o.problem.battCap - reserveE;
  if (r.battMode[k] === 'hold' && heldE > 1 && (r.grid_kW[k] ?? 0) > 0.1) return 'hold';
  return null;
}

function evKind(o: PlanOutput, k: number): Kind {
  const m = o.roll.evMode[k];
  if (m === 'charge' && (o.roll.ev_kW[k] ?? 0) > 0.1) return 'ev_schedule';
  if (m === 'v2h' && (o.roll.ev_kW[k] ?? 0) < -0.1) return 'ev_v2h';
  return null;
}

/** Runs of the same kind; runs separated by ≤ maxGap steps merge (a night of car charging is one session). */
function segments(n: number, kindAt: (k: number) => Kind, maxGap: number): Array<{ kind: Exclude<Kind, null>; a: number; b: number }> {
  const out: Array<{ kind: Exclude<Kind, null>; a: number; b: number }> = [];
  for (let k = 0; k < n; k++) {
    const kind = kindAt(k);
    if (!kind) continue;
    const last = out[out.length - 1];
    if (last && last.kind === kind && k - last.b <= maxGap) last.b = k + 1;
    else out.push({ kind, a: k, b: k + 1 });
  }
  return out;
}

function peakAfter(o: PlanOutput, from: number): { p: number; k: number } {
  let best = { p: -Infinity, k: from };
  for (let k = from; k < Math.min(o.problem.K, from + LOOKAHEAD); k++) {
    const p = o.problem.pImp[k] ?? 0;
    if (p > best.p) best = { p, k };
  }
  return best;
}

function segmentData(s: EngineState, o: PlanOutput, kind: Exclude<Kind, null>, a: number, b: number): { data: DecisionData; gain: number } {
  const p = o.problem;
  const r = o.roll;
  const city = s.city;
  const t = (k: number): string => hhmm(p.t0 + k * 30 * 60_000, city);
  const rte = p.etaB * p.etaB;
  let kWh = 0;
  let pw = 0;
  let w = 0;
  for (let k = a; k < b; k++) {
    const e = kind === 'grid_charge' ? r.gridIn_kWh[k] ?? 0
      : kind === 'ev_schedule' ? (r.ev_kW[k] ?? 0) * p.dt_h
        : kind === 'ev_v2h' ? -(r.ev_kW[k] ?? 0) * p.dt_h
          : kind === 'export' ? -(r.batt_kW[k] ?? 0) * p.dt_h : Math.max(0, r.grid_kW[k] ?? 0) * p.dt_h;
    const price = kind === 'export' ? p.pExp[k] ?? 0 : p.pImp[k] ?? 0;
    kWh += e;
    pw += e * price;
    w += e;
  }
  const price = w > 1e-9 ? pw / w : p.pImp[a] ?? 0;
  // A window that starts after the current step is a plan, not the present: its card and headline say so.
  const base: DecisionData = { start: t(a), end: t(b), kWh, price, later: a > 0 ? 1 : 0 };
  const peak = peakAfter(o, b);
  if (kind === 'grid_charge') {
    const gain = kWh * (peak.p * rte - price) - p.cDegB * (1 + rte) * kWh;
    return { data: { ...base, kW: kWh / ((b - a) * p.dt_h), peak: peak.p, peakAt: t(peak.k), deltaPct: 100 * (1 - price / Math.max(1e-9, peak.p)), gain }, gain };
  }
  if (kind === 'hold') {
    const heldE = Math.max(0, ((r.soc_pct[a] ?? 0) / 100) * p.battCap - p.reserveE) * p.etaB;
    const gain = Math.min(kWh, heldE) * (peak.p - price);
    return { data: { ...base, soc: r.soc_pct[a] ?? 0, peak: peak.p, peakAt: t(peak.k), gain }, gain };
  }
  if (kind === 'export') {
    const refill = Math.min(...p.pImp);
    const gain = kWh * (price - refill / rte) - p.cDegB * (1 + rte) * kWh;
    return { data: { ...base, gain }, gain };
  }
  if (kind === 'ev_schedule') {
    const onArrival = arrivalPrice(s, (b - a) * p.dt_h);
    const gain = Math.max(0, kWh * (onArrival - price));
    const dep = s.ev.departAt;
    let last = b - 1;
    for (let k = b; k < p.K && (p.trip[k] ?? 0) <= 0; k++) last = k;
    return { data: { ...base, soc: ((r.evEndE[last] ?? 0) / p.evCap) * 100, departure: dep ? hhmm(dep, city) : 'Monday', gain }, gain };
  }
  const refill = Math.min(...p.pImp);
  const gain = kWh * (price - refill / (p.etaEv * p.etaEv)) - p.cDegEV * kWh;
  const floorE = p.v2hFloorAt?.[a] ?? p.v2hFloorE;
  return { data: { ...base, refill, floor: (100 * floorE) / p.evCap, gain, ...commuteKept(s, p.t0 + a * 30 * 60_000, floorE) }, gain };
}

/** When the commute guard lifts the car's floor above the owner's %: what it keeps, and for which drive. */
function commuteKept(s: EngineState, t: number, floorE: number): DecisionData {
  const cfg = s.world.cfg;
  if (floorE <= (s.settings.v2hFloor_pct / 100) * cfg.household.ev.cap_kWh + 0.05) return {};
  const dep = nextDeparture(cfg, s.settings.evDeparture_hhmm, t);
  const kWhPerKm = tripKWh(cfg, dep) / cfg.ev.kmPerWeekday; // the season's consumption (winter uses more)
  const when = local(dep, s.city).date === local(t, s.city).date ? 'today’s' : 'tomorrow’s';
  return { keep_kWh: floorE, keep_km: floorE / kWhPerKm, trip_km: cfg.ev.kmPerWeekday, when };
}

/** Price the baseline would have paid: charging at full power from the moment the car was plugged in. */
function arrivalPrice(s: EngineState, hours: number): number {
  const from = s.ev.plugged ? Math.max(s.evPluggedAt, s.ts - 24 * 3_600_000) : s.ts;
  const n = Math.max(1, Math.round(hours * 4));
  let sum = 0;
  for (let i = 0; i < n; i++) sum += s.world.exo(from + (i + 0.5) * 15 * 60_000).price.imp;
  return sum / n;
}

/** True (and remembered) when a segment of this kind does not overlap one already explained. */
function isNew(s: EngineState, kind: string, start: number, end: number): boolean {
  const list = (s.announced.get(kind) ?? []).filter((x) => x.end > s.ts - 12 * 3_600_000);
  const hit = list.find((x) => start < x.end && end > x.start);
  if (hit) {
    hit.start = Math.min(hit.start, start);
    hit.end = Math.max(hit.end, end);
  } else {
    list.push({ start, end });
  }
  s.announced.set(kind, list);
  return !hit;
}

/** Diff the fresh plan against already-announced segments and post one decision per new segment. */
export function planDecisions(s: EngineState, o: PlanOutput): void {
  const reserveE = o.problem.reserveE;
  const n = Math.min(LOOKAHEAD, o.problem.K);
  const minGain = MIN_GAIN[s.world.cfg.household.currency];
  const segs = [...segments(n, (k) => battKind(o, k, reserveE), 2), ...segments(n, (k) => evKind(o, k), LOOKAHEAD)];
  const refill = o.refill;
  const refillStages = refill ? Math.floor((refill.deadline_ms - o.problem.t0) / (30 * 60_000)) : -1;
  for (const seg of segs) {
    const start = o.problem.t0 + seg.a * 30 * 60_000;
    const end = o.problem.t0 + seg.b * 30 * 60_000;
    const { data, gain } = segmentData(s, o, seg.kind, seg.a, seg.b);
    if (refill && seg.kind === 'grid_charge' && seg.a < refillStages) continue;
    const worth = seg.kind === 'ev_schedule' || (seg.kind === 'grid_charge' ? gain > 0 : gain >= minGain);
    if (!worth || !isNew(s, seg.kind, start, end)) continue;
    addDecision(s, seg.kind, 'action', data, gain > 0 ? gain : null);
  }
  if (refill) refillDecision(s, o, refill, refillStages);
  curtailDecision(s, o);
  if (!refill) noArbitrageDecision(s, o);
}

/** One card per refill episode: when (first–last charging slot), at what price, and what it has to beat. */
function refillDecision(s: EngineState, o: PlanOutput, refill: Refill, stages: number): void {
  const p = o.problem;
  let kWh = 0;
  let paid = 0;
  let a = -1;
  let b = -1;
  for (let k = 0; k < Math.min(stages, p.K); k++) {
    const e = o.roll.gridIn_kWh[k] ?? 0;
    if (e <= 0.02) continue;
    if (a < 0) a = k;
    b = k + 1;
    kWh += e;
    paid += e * (p.pImp[k] ?? 0);
  }
  const episode = s.refillBy ?? refill.deadline_ms;
  if (a < 0 || !isNew(s, 'refill', episode, episode + 1)) return;
  const t = (k: number): string => hhmm(p.t0 + k * 30 * 60_000, s.city);
  addDecision(s, 'grid_charge', 'action', {
    refill: 1, reserve: s.settings.reserve_pct, start: t(a), end: t(b), price: paid / kWh, kWh,
    deadline: hhmm(refill.deadline_ms, s.city), risk: refill.risk ?? '',
  }, null);
}

function curtailDecision(s: EngineState, o: PlanOutput): void {
  const f = o.forecast;
  let a = -1;
  let b = -1;
  for (let j = 0; j < Math.min(48, f.exportPrice.length); j++) {
    const neg = (f.exportPrice[j] ?? 0) < 0 && (f.pv_kW.p50[j] ?? 0) > (f.load_kW.p50[j] ?? 0) + 0.5;
    if (neg && a < 0) a = j;
    if (neg) b = j + 1;
  }
  if (a < 0) return;
  const start = f.pv_kW.t0_ms + a * 15 * 60_000;
  const end = f.pv_kW.t0_ms + b * 15 * 60_000;
  if (!isNew(s, 'curtail', start, end)) return;
  addDecision(s, 'curtail', 'info', { price: Math.min(...f.exportPrice.slice(a, b)), start: hhmm(start, s.city), end: hhmm(end, s.city) }, null);
}

function noArbitrageDecision(s: EngineState, o: PlanOutput): void {
  const today = s.todayDate;
  if (s.noArbDate === today) return;
  const p = o.problem;
  const day = Array.from(p.pImp.slice(0, 48));
  const spread = Math.max(...day) - Math.min(...day);
  const rte = p.etaB * p.etaB;
  const gridIn = o.roll.gridIn_kWh.reduce((x, y) => x + y, 0);
  if (spread * rte >= 2 * p.cDegB || gridIn > 0.05) return;
  s.noArbDate = today;
  addDecision(s, 'no_arbitrage', 'info', { spread, rte: rte * 100, wear: 2 * p.cDegB }, null);
}
