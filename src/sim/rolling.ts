// Rolling 24 h comparison with the "without Lumen" baseline (contract `last24`): 5-min buckets in a ring, filled on
// every substep for both sides. Calendar days are unfair when Lumen moves charging past midnight; a trailing window
// is not, once it accounts for energy bought for later: `cost` and `baselineCost` are cash, and `savings` adds the
// difference in energy each side put into its battery and car over the window (AC energy, valued at the window's
// cheapest import price). So Lumen charging the car tonight for tomorrow is not shown as a loss, and energy stored
// at a higher price than that never counts as a gain.
import type { SimSnapshot } from '../shared/contract';
import { O_EXPORT, O_IMPORT, O_UNSERVED } from './flows';
import { etaBatt, EV_ETA } from './house';
import { energyCost } from './ledger';
import type { EngineState } from './state';

export const BUCKET_MS = 5 * 60_000;
export const BUCKETS = 288; // 24 h
const F = 6; // Lumen import cost, export credit, unserved; baseline import cost, export credit, unserved
const S = 4; // at bucket start: Lumen battery, Lumen car, baseline battery, baseline car (kWh)

export interface Rolling {
  sums: Float64Array;
  state0: Float64Array;
  pMin: Float64Array;
  head: number; // absolute index (ts / BUCKET_MS) of the newest bucket, −1 while empty
}

/** Stored energy of both sides; `etaB`/`etaEv` convert it back to the AC energy it took to store. */
export interface Stores {
  battL: number;
  evL: number;
  battB: number;
  evB: number;
  etaB: number;
  etaEv: number;
}

export type Last24 = NonNullable<SimSnapshot['last24']>;

export function storesOf(s: EngineState): Stores {
  return { battL: s.lumen.battE, evL: s.lumen.evE, battB: s.base.battE, evB: s.base.evE, etaB: etaBatt(s.world.cfg), etaEv: EV_ETA };
}

export function newRolling(): Rolling {
  return { sums: new Float64Array(BUCKETS * F), state0: new Float64Array(BUCKETS * S), pMin: new Float64Array(BUCKETS), head: -1 };
}

function openBucket(r: Rolling, b: number, st: Stores): void {
  const i = b % BUCKETS;
  r.sums.fill(0, i * F, i * F + F);
  r.state0.set([st.battL, st.evL, st.battB, st.evB], i * S);
  r.pMin[i] = Infinity;
}

/** Add one substep of both sides (flows in kW over dt_h) to the bucket containing `ts`. */
export function addRolling(r: Rolling, ts: number, lumen: Float64Array, base: Float64Array, pImp: number, pExp: number, dt_h: number, st: Stores): void {
  const b = Math.floor(ts / BUCKET_MS);
  if (r.head < 0 || b - r.head >= BUCKETS) {
    for (let k = 0; k < BUCKETS; k++) openBucket(r, b - k, st);
    r.head = b;
  }
  while (r.head < b) {
    r.head += 1;
    openBucket(r, r.head, st);
  }
  const i = b % BUCKETS;
  const o = i * F;
  const s = r.sums;
  s[o] = (s[o] ?? 0) + pImp * (lumen[O_IMPORT] ?? 0) * dt_h;
  s[o + 1] = (s[o + 1] ?? 0) + pExp * (lumen[O_EXPORT] ?? 0) * dt_h;
  s[o + 2] = (s[o + 2] ?? 0) + (lumen[O_UNSERVED] ?? 0) * dt_h;
  s[o + 3] = (s[o + 3] ?? 0) + pImp * (base[O_IMPORT] ?? 0) * dt_h;
  s[o + 4] = (s[o + 4] ?? 0) + pExp * (base[O_EXPORT] ?? 0) * dt_h;
  s[o + 5] = (s[o + 5] ?? 0) + (base[O_UNSERVED] ?? 0) * dt_h;
  r.pMin[i] = Math.min(r.pMin[i] ?? Infinity, pImp);
}

/** A command set the car's energy directly (arrived at a given SoC): no flow moved it, so shift every bucket's start
 *  by each side's jump and neither side books it as stored (or lost) energy. */
export function shiftCarStores(r: Rolling, dLumen: number, dBase: number): void {
  for (let i = 0; i < BUCKETS; i++) {
    r.state0[i * S + 1] = (r.state0[i * S + 1] ?? 0) + dLumen;
    r.state0[i * S + 3] = (r.state0[i * S + 3] ?? 0) + dBase;
  }
}

/** The trailing 24 h (the newest 288 buckets); a capped export scheme (Valencia) caps the credit per window. */
export function last24(r: Rolling, capCredit: boolean, now: Stores): Last24 {
  const sum = new Float64Array(F);
  let pMin = Infinity;
  for (let i = 0; i < BUCKETS; i++) {
    for (let f = 0; f < F; f++) sum[f] = (sum[f] ?? 0) + (r.sums[i * F + f] ?? 0);
    pMin = Math.min(pMin, r.pMin[i] ?? Infinity);
  }
  const oldest = ((Math.max(0, r.head) + 1) % BUCKETS) * S;
  const at = (k: number): number => r.state0[oldest + k] ?? 0;
  const stored = (now.battL - at(0) - (now.battB - at(2))) / now.etaB + (now.evL - at(1) - (now.evB - at(3))) / now.etaEv;
  const cost = energyCost(sum[0] ?? 0, sum[1] ?? 0, capCredit);
  const baselineCost = energyCost(sum[3] ?? 0, sum[4] ?? 0, capCredit);
  const price = Number.isFinite(pMin) ? Math.max(0, pMin) : 0;
  return {
    from_ms: (Math.max(0, r.head) - BUCKETS + 1) * BUCKET_MS, cost, baselineCost, savings: baselineCost - cost + price * stored,
    unserved_kWh: sum[2] ?? 0, baselineUnserved_kWh: sum[5] ?? 0,
  };
}
