// P10/P50/P90 forecasts (SPEC §0.3): truth + lead-time-dependent seeded error. Errors are keyed by the TARGET
// 15-min slot, so successive issues converge smoothly to the truth as lead time shrinks.
import type { Forecast, Series } from '../shared/contract';
import type { CityConfig } from './cities';
import { aggregate, type Horizon } from './horizon';
import { pvPower } from './pv';
import { normal, rng, seedOf } from './rng';
import { HOUR_MS, local } from './time';

export const F_STEP_MIN = 15;
export const F_POINTS = 144; // 36 h
const Z90 = 1.2816;
const zCache = new Map<string, Float64Array>();

/** AR(1) standard-normal error per 15-min slot of a local day (ρ = 0.9), seeded by purpose. */
function zSlot(seed: number, cfg: CityConfig, ts: number, purpose: string): number {
  const lt = local(ts, cfg.id);
  const key = `${seed}|${cfg.id}|${lt.date}|${purpose}`;
  let z = zCache.get(key);
  if (!z) {
    const r = rng(seedOf(key));
    z = new Float64Array(100);
    let x = normal(r);
    for (let i = 0; i < 100; i++) {
      z[i] = x;
      x = 0.9 * x + Math.sqrt(1 - 0.81) * normal(r);
    }
    if (zCache.size > 256) zCache.clear();
    zCache.set(key, z);
  }
  return z[Math.min(99, Math.floor(lt.hour * 4))] ?? 0;
}

export function pvSigma(leadH: number, c: number): number {
  return (0.03 + 0.12 * Math.min(1, leadH / 24)) * (0.4 + 2.4 * c * (1 - c));
}

export function loadSigma(leadH: number): number {
  return 0.08 + 0.1 * Math.min(1, leadH / 24);
}

export interface ForecastBuild {
  forecast: Forecast;
  pvTruth15: Float64Array;
  loadTruth15: Float64Array;
  impTruth15: Float64Array;
}

const G = 3; // 5-min samples per 15-min point

/** Clearness error of 15-min point j: σ from the lead time and the slot's mean clearness, times its seeded z. */
function pvSlotError(cfg: CityConfig, seed: number, h: Horizon, j: number): { sk: number; zk: number } {
  const t = h.t0 + j * F_STEP_MIN * 60_000;
  let c = 0;
  for (let q = 0; q < G; q++) c += (h.k[j * G + q] ?? 0) / G;
  return { sk: pvSigma((t - h.t0) / HOUR_MS, Math.min(1, c)), zk: zSlot(seed, cfg, t, 'pv') };
}

/** PV of 5-min sample i with the clearness shifted by `dk`. */
function pvShifted(cfg: CityConfig, h: Horizon, i: number, dk: number): number {
  const kc = Math.min(1.1, Math.max(0.02, (h.k[i] ?? 0) + dk));
  return pvPower(cfg, (h.pc[i] ?? 0) * kc, h.tOut[i] ?? 0, (h.snow[i] ?? 0) === 1);
}

/** 5-min P50 PV over the whole horizon (the forecast P50 before 15-min averaging): what Lumen expects, not the truth. */
export function pvP50(cfg: CityConfig, seed: number, h: Horizon): Float64Array {
  const out = new Float64Array(h.n);
  for (let j = 0; j * G < h.n; j++) {
    const { sk, zk } = pvSlotError(cfg, seed, h, j);
    for (let i = j * G; i < Math.min(h.n, (j + 1) * G); i++) out[i] = pvShifted(cfg, h, i, sk * zk);
  }
  return out;
}

/**
 * Build the 36 h forecast from a horizon whose t0 is the issue time (aligned to 15 min).
 * `knownUntil` marks the end of published prices (exact before, uncertain after).
 */
export function buildForecast(cfg: CityConfig, seed: number, h: Horizon, knownUntil: number, vat: number): ForecastBuild {
  const n = F_POINTS;
  const g = G;
  const pv: Series = { t0_ms: h.t0, step_min: F_STEP_MIN, p10: [], p50: [], p90: [] };
  const load: Series = { t0_ms: h.t0, step_min: F_STEP_MIN, p10: [], p50: [], p90: [] };
  const price: Series = { t0_ms: h.t0, step_min: F_STEP_MIN, p10: [], p50: [], p90: [] };
  const exportPrice: number[] = [];
  const temp_C: number[] = [];
  const loadTruth15 = aggregate(h.natTotal, g, n);
  const pvTruth15 = aggregate(h.pv, g, n);
  const impTruth15 = aggregate(h.imp, g, n);
  const expTruth15 = aggregate(h.exp, g, n);
  const energy15 = aggregate(h.energy, g, n);
  const temp15 = aggregate(h.tOut, g, n);
  for (let j = 0; j < n; j++) {
    const t = h.t0 + j * F_STEP_MIN * 60_000;
    const leadH = (t - h.t0) / HOUR_MS;
    const { sk, zk } = pvSlotError(cfg, seed, h, j);
    let p10 = 0;
    let p50 = 0;
    let p90 = 0;
    for (let i = j * g; i < (j + 1) * g; i++) {
      p50 += pvShifted(cfg, h, i, sk * zk) / g;
      p10 += pvShifted(cfg, h, i, sk * (zk - Z90)) / g;
      p90 += pvShifted(cfg, h, i, sk * (zk + Z90)) / g;
    }
    pv.p10.push(p10);
    pv.p50.push(p50);
    pv.p90.push(p90);
    const lt = loadTruth15[j] ?? 0;
    const sl = loadSigma(leadH);
    const zl = zSlot(seed, cfg, t, 'load');
    load.p50.push(Math.max(0, lt * (1 + sl * zl)));
    load.p10.push(Math.max(0, lt * (1 + sl * (zl - Z90))));
    load.p90.push(Math.max(0, lt * (1 + sl * (zl + Z90))));
    const imp = impTruth15[j] ?? 0;
    const exp = expTruth15[j] ?? 0;
    if (t < knownUntil) {
      price.p10.push(imp);
      price.p50.push(imp);
      price.p90.push(imp);
      exportPrice.push(exp);
    } else {
      const sp = 0.2 * Math.max(0.02, Math.abs(energy15[j] ?? 0)) * vat;
      const zp = zSlot(seed, cfg, t, 'price');
      price.p50.push(imp + sp * zp);
      price.p10.push(imp + sp * (zp - Z90));
      price.p90.push(imp + sp * (zp + Z90));
      exportPrice.push(cfg.tariff.kind === 'spot' ? exp + (sp / vat) * zp : exp);
    }
    temp_C.push(temp15[j] ?? 0);
  }
  return {
    forecast: { issued_ms: h.t0, pv_kW: pv, load_kW: load, price, exportPrice, temp_C, priceKnownUntil_ms: knownUntil },
    pvTruth15, loadTruth15, impTruth15,
  };
}
