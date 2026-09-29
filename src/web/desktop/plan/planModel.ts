// Pure helpers behind the Plan page: mode segments, cheap/peak price windows, the shared time axis and lookups.
import type { Currency, Series } from '../../../shared/contract';
import { localParts } from '../../../shared/format';
import { hourLabel, localTicks } from '../lib/time';

const MIN_MS = 60_000;
const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export interface Segment<M extends string> {
  mode: M;
  /** Index of the first step (inclusive) and the step after the last (exclusive). */
  i0: number;
  i1: number;
  start_ms: number;
  end_ms: number;
}

/** Merge consecutive equal modes into time segments. */
export function mergeSegments<M extends string>(modes: readonly M[], t0_ms: number, step_min: number): Segment<M>[] {
  const out: Segment<M>[] = [];
  const step = step_min * MIN_MS;
  let i0 = 0;
  for (let i = 1; i <= modes.length; i++) {
    const cur = modes[i0];
    if (cur === undefined) break;
    if (i < modes.length && modes[i] === cur) continue;
    out.push({ mode: cur, i0, i1: i, start_ms: t0_ms + i0 * step, end_ms: t0_ms + i * step });
    i0 = i;
  }
  return out;
}

/** Linear-interpolated quantile of an ascending-sorted array. */
export function quantile(sorted: readonly number[], q: number): number {
  if (sorted.length === 0) return 0;
  const pos = (sorted.length - 1) * Math.min(1, Math.max(0, q));
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  const a = sorted[lo] ?? 0;
  const b = sorted[hi] ?? a;
  return a + (b - a) * (pos - lo);
}

export type PriceBand = 'cheap' | 'mid' | 'peak';

export interface PriceClasses {
  cheapMax: number;
  peakMin: number;
  bands: PriceBand[];
}

/**
 * Cheapest ~25 % and dearest ~25 % of steps. A step only counts as cheap (peak) when it is also strictly below
 * (above) the median, so a flat two-rate tariff tints its cheap night rate but never paints the whole day "peak".
 */
export function classifyPrices(values: readonly number[], frac = 0.25): PriceClasses {
  const sorted = [...values].sort((a, b) => a - b);
  const cheapMax = quantile(sorted, frac);
  const median = quantile(sorted, 0.5);
  const peakMin = quantile(sorted, 1 - frac);
  const bands = values.map((v): PriceBand => {
    if (v <= cheapMax && v < median) return 'cheap';
    if (v >= peakMin && v > median) return 'peak';
    return 'mid';
  });
  return { cheapMax, peakMin, bands };
}

/**
 * Cheap and peak windows as merged time segments (mid-price stretches dropped). Steps are averaged into
 * `blockMin` blocks first, so 15-min price noise does not shred the tint into slivers.
 */
export function priceWindows(values: readonly number[], t0_ms: number, step_min: number, blockMin = 60): Segment<PriceBand>[] {
  const per = Math.max(1, Math.round(blockMin / step_min));
  const blocks: number[] = [];
  for (let i = 0; i < values.length; i += per) {
    const chunk = values.slice(i, i + per);
    blocks.push(chunk.reduce((a, b) => a + b, 0) / chunk.length);
  }
  const bands = classifyPrices(blocks).bands;
  const perStep = values.map((_, i) => bands[Math.floor(i / per)] ?? 'mid');
  return mergeSegments(perStep, t0_ms, step_min).filter((s) => s.mode !== 'mid');
}

/** "Thu" for a timestamp in the household's local time. */
export function weekdayLabel(ts_ms: number, utcOffset_min: number): string {
  return WEEKDAYS[localParts(ts_ms, utcOffset_min).weekday] ?? '';
}

/** "Thu 03:15". */
export function dayTimeLabel(ts_ms: number, utcOffset_min: number): string {
  return `${weekdayLabel(ts_ms, utcOffset_min)} ${hourLabel(ts_ms, utcOffset_min)}`;
}

export interface AxisTick {
  t: number;
  label: string;
  /** Local midnight: labelled with the weekday instead of 00:00. */
  day: boolean;
}

/** Local-time ticks every `everyH` hours; a local midnight tick is labelled with its weekday ("Thu"). */
export function axisTicks(from_ms: number, to_ms: number, utcOffset_min: number, everyH = 3): AxisTick[] {
  return localTicks(from_ms, to_ms, utcOffset_min, everyH).map((t) => {
    const p = localParts(t, utcOffset_min);
    const day = p.hour === 0 && p.minute === 0;
    return { t, day, label: day ? weekdayLabel(t, utcOffset_min) : hourLabel(t, utcOffset_min) };
  });
}

/** Local midnights inside (from, to]. */
export function dayBoundaries(from_ms: number, to_ms: number, utcOffset_min: number): number[] {
  return localTicks(from_ms + 1, to_ms, utcOffset_min, 24);
}

/** Every local occurrence of "HH:MM" within [from, to]. */
export function localTimesOfDay(from_ms: number, to_ms: number, utcOffset_min: number, hhmm: string): number[] {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return [];
  const off = utcOffset_min * MIN_MS;
  const firstMidnight = Math.floor((from_ms + off) / DAY_MS) * DAY_MS - off;
  const out: number[] = [];
  for (let day = firstMidnight; day <= to_ms; day += DAY_MS) {
    const t = day + h * HOUR_MS + m * MIN_MS;
    if (t >= from_ms && t <= to_ms) out.push(t);
  }
  return out;
}

/** Index of the step containing `t`, clamped to [0, n − 1]; −1 for an empty series. */
export function stepIndex(t: number, t0_ms: number, step_min: number, n: number): number {
  if (n <= 0) return -1;
  const i = Math.floor((t - t0_ms) / (step_min * MIN_MS));
  return Math.min(n - 1, Math.max(0, i));
}

/** End of a series' horizon. */
export function seriesEnd(s: Series): number {
  return s.t0_ms + s.p50.length * s.step_min * MIN_MS;
}

export interface PriceUnit {
  /** Multiply €/kWh (or ₴/kWh) by this to get the display unit. */
  factor: number;
  unit: string;
}

/** Display unit for price axes, matching shared formatPrice: c/kWh for EUR, ₴/kWh for UAH. */
export function priceUnit(currency: Currency): PriceUnit {
  return currency === 'EUR' ? { factor: 100, unit: 'c/kWh' } : { factor: 1, unit: '₴/kWh' };
}

export interface NiceScale {
  domain: [number, number];
  ticks: number[];
}

/**
 * Domain with ~8 % headroom above `max` (and below a negative `min`), plus round ticks (1, 2 or 5 × 10ⁿ) inside it.
 * The step is the nice value closest (in log terms) to span / target, so rows keep 3–4 readable ticks.
 */
export function niceScale(min: number, max: number, target = 3): NiceScale {
  const lo = Math.min(0, min) * (min < 0 ? 1.08 : 1);
  const hi = Math.max(max, 1e-9) * 1.08;
  const raw = (hi - lo) / target;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step =
    [1, 2, 5, 10]
      .map((m) => m * mag)
      .reduce((best, c) => (Math.abs(Math.log(c / raw)) < Math.abs(Math.log(best / raw)) ? c : best), mag);
  const ticks: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) ticks.push(Math.round(v / step) * step);
  return { domain: [lo, hi], ticks };
}

/** Plain-language saving vs the "without Lumen" baseline; share is null when the baseline is not positive. */
export function savings(cost: number, baselineCost: number): { amount: number; share: number | null } {
  const amount = baselineCost - cost;
  return { amount, share: baselineCost > 0 ? amount / baselineCost : null };
}

/**
 * Steps whose car SoC is hidden: the car is away. The first away step keeps its start value (the car leaves with
 * it), so the line runs right up to the departure; a plan that starts with the car away hides from step 0.
 */
export function evHiddenSteps(modes: readonly string[]): boolean[] {
  return modes.map((m, i) => m === 'away' && (i === 0 || modes[i - 1] === 'away'));
}

/** Index of the largest value above `floor`, or −1 when none is. The first of equal maxima wins. */
export function argMax(values: readonly number[], floor = -Infinity): number {
  let best = -1;
  values.forEach((v, i) => {
    if (v > floor && (best < 0 || v > (values[best] ?? -Infinity))) best = i;
  });
  return best;
}

/** Decimals needed to print every tick exactly (0–2). */
export function tickDecimals(ticks: readonly number[]): number {
  for (let d = 0; d < 2; d++) {
    if (ticks.every((v) => Math.abs(v * 10 ** d - Math.round(v * 10 ** d)) < 1e-6)) return d;
  }
  return 2;
}

/** Tooltip footnote for a price step: its band and whether the price is still an estimate. */
export function priceNote(band: PriceBand, estimated: boolean): string | null {
  const bandText = band === 'cheap' ? 'One of the cheapest hours' : band === 'peak' ? 'One of the dearest hours' : null;
  if (bandText && estimated) return `${bandText}, price not yet published`;
  if (estimated) return 'Price not yet published';
  return bandText;
}

/**
 * Car modes as shown on the lane: "solar" (charge from surplus only) while the forecast has no sun to charge from
 * is shown as plugged in and waiting, so the lane never claims solar charging at night.
 */
export function evLaneModes<M extends string>(
  modes: readonly M[],
  pvP50: readonly number[],
  fc: { t0_ms: number; step_min: number },
  plan: { t0_ms: number; step_min: number },
  minKw = 0.2,
): Array<M | 'off'> {
  return modes.map((m, k) => {
    if (m !== 'solar') return m;
    const from = plan.t0_ms + k * plan.step_min * MIN_MS;
    const i0 = Math.max(0, Math.floor((from - fc.t0_ms) / (fc.step_min * MIN_MS)));
    const per = Math.max(1, Math.round(plan.step_min / fc.step_min));
    const slice = pvP50.slice(i0, i0 + per);
    const mean = slice.length ? slice.reduce((a, b) => a + b, 0) / slice.length : 0;
    return mean >= minKw ? m : 'off';
  });
}
