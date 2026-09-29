// Forward projection of the exogenous world and the household's natural (unshed) demand at 5-min steps.
// One projection per re-plan feeds the forecast (36 h), the DP (36 h) and the island autonomy sims (72 h).
import type { ApplianceSpec } from './appliances';
import type { CityConfig } from './cities';
import { cloneLoadState, commitThermal, createLoadOut, evalLoads, specIndex, type LoadState, type Override } from './load';
import { HOUR_MS } from './time';
import type { World } from './world';

export const H_STEP_MS = 5 * 60_000;
export const H_DT = 1 / 12;

export interface Horizon {
  t0: number;
  n: number;
  pv: Float64Array; // kW, truth
  pc: Float64Array; // clear-sky POA kW/m²
  k: Float64Array; // clearness
  tOut: Float64Array;
  poa: Float64Array;
  snow: Uint8Array;
  hour: Float64Array;
  date: string[];
  imp: Float64Array;
  exp: Float64Array;
  energy: Float64Array;
  limit: Float64Array;
  stat: Float64Array; // n × A static (non-thermal) natural demand
  heatNat: Float64Array;
  dhwNat: Float64Array;
  natTotal: Float64Array;
  A: number;
}

export function buildHorizon(world: World, st0: LoadState, overrides: Readonly<Record<string, Override>>, t0: number, hours: number): Horizon {
  const cfg: CityConfig = world.cfg;
  const specs: readonly ApplianceSpec[] = world.specs;
  const A = specs.length;
  const n = Math.round((hours * HOUR_MS) / H_STEP_MS);
  const h: Horizon = {
    t0, n, A, pv: new Float64Array(n), pc: new Float64Array(n), k: new Float64Array(n), tOut: new Float64Array(n),
    poa: new Float64Array(n), snow: new Uint8Array(n), hour: new Float64Array(n), date: new Array<string>(n),
    imp: new Float64Array(n), exp: new Float64Array(n), energy: new Float64Array(n), limit: new Float64Array(n),
    stat: new Float64Array(n * A), heatNat: new Float64Array(n), dhwNat: new Float64Array(n), natTotal: new Float64Array(n),
  };
  const st = cloneLoadState(st0);
  const out = createLoadOut(A);
  const dhwIdx = specIndex(specs, 'dhw');
  const boilerIdx = specIndex(specs, 'boiler');
  const heatIdx = specIndex(specs, 'heat');
  for (let i = 0; i < n; i++) {
    const t = t0 + i * H_STEP_MS + H_STEP_MS / 2;
    const e = world.exo(t);
    h.pv[i] = e.pv_kW;
    h.pc[i] = e.poaClear;
    h.k[i] = e.k;
    h.tOut[i] = e.tOut;
    h.poa[i] = e.poa;
    h.snow[i] = e.truth.snow ? 1 : 0;
    h.hour[i] = e.lt.hour;
    h.date[i] = e.lt.date;
    h.imp[i] = e.price.imp;
    h.exp[i] = e.price.exp;
    h.energy[i] = e.price.energy;
    h.limit[i] = e.price.importLimit_kW;
    const env = { ts: t, lt: e.lt, truth: e.truth, prevTruth: e.prevTruth, tOut: e.tOut, poa: e.poa, sunElev: e.sunElev };
    evalLoads(cfg, specs, env, st, { level: 0, overrides, avgWeek: false, pvSurplus_kW: 0, smart: false, cap_kW: null }, out);
    for (let a = 0; a < A; a++) {
      const kind = specs[a]?.model.kind;
      h.stat[i * A + a] = kind === 'heat' || kind === 'dhw' ? 0 : out.want[a] ?? 0;
    }
    h.heatNat[i] = heatIdx >= 0 ? out.kW[heatIdx] ?? 0 : 0;
    h.dhwNat[i] = dhwIdx >= 0 ? out.kW[dhwIdx] ?? 0 : 0;
    h.natTotal[i] = out.total;
    commitThermal(cfg, specs, { tOut: e.tOut, poa: e.poa, hour: e.lt.hour, date: e.lt.date }, st, out, 1, H_DT, dhwIdx, boilerIdx);
  }
  return h;
}

/** Mean of `src` over consecutive groups of `g` samples. */
export function aggregate(src: Float64Array, g: number, count: number): Float64Array {
  const out = new Float64Array(count);
  for (let j = 0; j < count; j++) {
    let s = 0;
    for (let q = 0; q < g; q++) s += src[j * g + q] ?? 0;
    out[j] = s / g;
  }
  return out;
}
