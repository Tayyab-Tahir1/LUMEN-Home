// Data for the Home 24 h strip: recorded actuals (left of "now"), forecast bands and plan blocks (right of "now").
import type { BattMode, EvMode, Forecast, Plan } from '../../../shared/contract';
import type { ActualSample } from './recorder';

const HOUR = 3_600_000;
export const STRIP_SPAN_MS = 24 * HOUR;
export const MAX_PAST_MS = 6 * HOUR;

export interface BandPoint {
  t: number;
  lo: number;
  mid: number;
  hi: number;
}

export interface PriceStep {
  t0: number;
  t1: number;
  price: number;
  known: boolean;
}

export type BlockKind = 'battCharge' | 'battExport' | 'evCharge' | 'evSolar' | 'v2h';

export interface PlanBlock {
  kind: BlockKind;
  t0: number;
  t1: number;
}

export interface StripData {
  start: number;
  end: number;
  now: number;
  actual: ActualSample[];
  pv: BandPoint[];
  load: BandPoint[];
  prices: PriceStep[];
  blocks: PlanBlock[];
  /** Cheapest / dearest quartile thresholds of the future prices. */
  cheapBelow: number;
  peakAbove: number;
  maxKw: number;
}

function battKind(m: BattMode): BlockKind | null {
  if (m === 'charge') return 'battCharge';
  if (m === 'discharge') return 'battExport';
  return null;
}

function evKind(m: EvMode): BlockKind | null {
  if (m === 'charge') return 'evCharge';
  if (m === 'solar') return 'evSolar';
  if (m === 'v2h') return 'v2h';
  return null;
}

/** Merge consecutive equal plan steps into blocks, clipped to [from, to]. */
export function planBlocks(plan: Plan, from: number, to: number): PlanBlock[] {
  const out: PlanBlock[] = [];
  const step = plan.step_min * 60_000;
  const push = (kind: BlockKind | null, t0: number): void => {
    if (!kind) return;
    const t1 = t0 + step;
    if (t1 <= from || t0 >= to) return;
    const last = [...out].reverse().find((b) => b.kind === kind);
    if (last && last.t1 === t0) last.t1 = Math.min(to, t1);
    else out.push({ kind, t0: Math.max(from, t0), t1: Math.min(to, t1) });
  };
  plan.battMode.forEach((m, k) => push(battKind(m), plan.t0_ms + k * step));
  plan.evMode.forEach((m, k) => push(evKind(m), plan.t0_ms + k * step));
  return out;
}

function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const i = Math.min(sorted.length - 1, Math.max(0, Math.round(q * (sorted.length - 1))));
  return sorted[i] ?? 0;
}

export function buildStrip(now: number, actual: readonly ActualSample[], forecast: Forecast, plan: Plan): StripData {
  const past = actual.filter((s) => s.t <= now && s.t >= now - MAX_PAST_MS);
  const earliest = past[0]?.t ?? now;
  const start = Math.max(now - MAX_PAST_MS, earliest);
  const end = start + STRIP_SPAN_MS;
  const band = (s: Forecast['pv_kW']): BandPoint[] => {
    const pts: BandPoint[] = [];
    s.p50.forEach((mid, i) => {
      const t = s.t0_ms + i * s.step_min * 60_000;
      if (t < now - s.step_min * 60_000 || t > end) return;
      pts.push({ t: Math.max(t, now), lo: s.p10[i] ?? mid, mid, hi: s.p90[i] ?? mid });
    });
    return pts;
  };
  const prices: PriceStep[] = [];
  const ps = forecast.price;
  const stepMs = ps.step_min * 60_000;
  ps.p50.forEach((p, i) => {
    const t0 = ps.t0_ms + i * stepMs;
    const t1 = t0 + stepMs;
    if (t1 <= now || t0 >= end) return;
    prices.push({ t0: Math.max(t0, now), t1: Math.min(t1, end), price: p, known: t0 < forecast.priceKnownUntil_ms });
  });
  const sorted = prices.map((p) => p.price).sort((a, b) => a - b);
  const pv = band(forecast.pv_kW);
  const load = band(forecast.load_kW);
  const maxKw = Math.max(1, ...pv.map((p) => p.hi), ...load.map((p) => p.mid), ...past.map((s) => Math.max(s.pv, s.load)));
  return {
    start, end, now, actual: past, pv, load, prices,
    blocks: planBlocks(plan, now, end),
    cheapBelow: quantile(sorted, 0.25),
    peakAbove: quantile(sorted, 0.75),
    maxKw,
  };
}
