// Today's supply mix for the home + car, derived from the day totals (the contract has no per-edge daily energy).
import type { DayTotals, Source } from '../../../shared/contract';

export interface Contribution {
  /** Share of today's home + car supply per source, 0–1; sums to 1 when anything was used. */
  share: Record<Source, number>;
  kWh: Record<Source, number>;
  total_kWh: number;
}

const ORDER: readonly Source[] = ['pv', 'battery', 'ev', 'grid'];
const nonNeg = (v: number): number => (Number.isFinite(v) && v > 0 ? v : 0);

/**
 * fromGrid ≈ import, fromBattery ≈ battery out, fromEv ≈ V2H, fromPv = (home + car) − the rest.
 * Every part is clamped at zero and the shares are normalised so they always add up to 100 %.
 */
export function contribution(t: DayTotals): Contribution {
  const used = nonNeg(t.home_kWh) + nonNeg(t.ev_kWh);
  const grid = nonNeg(t.import_kWh);
  const battery = nonNeg(t.battOut_kWh);
  const ev = nonNeg(t.v2h_kWh);
  const pv = nonNeg(used - grid - battery - ev);
  const kWh: Record<Source, number> = { pv, battery, ev, grid };
  const sum = pv + battery + ev + grid;
  const share = { pv: 0, battery: 0, ev: 0, grid: 0 } as Record<Source, number>;
  if (sum > 0) for (const s of ORDER) share[s] = kWh[s] / sum;
  return { share, kWh, total_kWh: sum };
}

/** Whole percentages that add up to exactly 100 (largest remainder); all zeros stay zeros. */
export function roundedPercents<K extends string>(share: Record<K, number>, keys: readonly K[]): Record<K, number> {
  const out = {} as Record<K, number>;
  const total = keys.reduce((a, k) => a + nonNeg(share[k]), 0);
  if (total <= 0) {
    for (const k of keys) out[k] = 0;
    return out;
  }
  const raw = keys.map((k) => ({ k, v: (nonNeg(share[k]) / total) * 100 }));
  for (const r of raw) out[r.k] = Math.floor(r.v);
  let left = 100 - raw.reduce((a, r) => a + Math.floor(r.v), 0);
  const byRemainder = [...raw].sort((a, b) => (b.v - Math.floor(b.v)) - (a.v - Math.floor(a.v)));
  for (const r of byRemainder) {
    if (left <= 0) break;
    out[r.k] += 1;
    left -= 1;
  }
  return out;
}
