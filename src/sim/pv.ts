// PV power and monthly calibration against PVGIS (SPEC §3.1). The 14 % PVGIS system loss lives ONLY here (PR).
import type { CityId } from '../shared/contract';
import type { CityConfig } from './cities';
import { poaClear } from './solar';
import { daysInMonth, HOUR_MS, utcOffsetMin } from './time';

export const PR = 0.86;
export const CLEARNESS_CAP = 0.97;
const TEMP_COEF = 0.0037; // 1/K
const NOCT_SLOPE = 0.03; // °C per W/m²

/** AC power (kW) from plane irradiance (kW/m², already cloud-scaled) and ambient temperature. */
export function pvPower(cfg: CityConfig, poa: number, ambient_C: number, snow: boolean): number {
  if (poa <= 0) return 0;
  const tCell = ambient_C + NOCT_SLOPE * poa * 1000;
  const fT = 1 - TEMP_COEF * (tCell - 25);
  const p = cfg.household.pv_kWp * poa * PR * fT * (snow ? 0.03 : 1);
  return Math.max(0, Math.min(cfg.household.inverter_kW, p));
}

export interface DaySamples {
  poa: Float64Array; // clear-sky kW/m²
  temp: Float64Array; // ambient °C
  dt_h: number;
}

/** Energy (kWh) of a sampled day (or month) at constant clearness c. */
export function energyAtClearness(cfg: CityConfig, s: DaySamples, c: number): number {
  let e = 0;
  for (let i = 0; i < s.poa.length; i++) e += pvPower(cfg, (s.poa[i] ?? 0) * c, s.temp[i] ?? 0, false);
  return e * s.dt_h;
}

/** Constant clearness that makes the sampled energy equal `target_kWh` (uncapped, bisection). */
export function solveClearness(cfg: CityConfig, s: DaySamples, target_kWh: number): number {
  let lo = 0;
  let hi = 1.3;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (energyAtClearness(cfg, s, mid) < target_kWh) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** Clear-sky samples (10-min) of one local day with a cosine temperature profile. */
export function sampleDay(cfg: CityConfig, y: number, m: number, d: number, tMean: number, tAmp: number): DaySamples {
  const steps = 144;
  const poa = new Float64Array(steps);
  const temp = new Float64Array(steps);
  const noon = Date.UTC(y, m - 1, d, 12);
  const midnight = Date.UTC(y, m - 1, d) - utcOffsetMin(cfg.id, noon) * 60_000;
  const { lat, lon } = cfg.household;
  for (let i = 0; i < steps; i++) {
    const h = (i + 0.5) / 6;
    poa[i] = poaClear(midnight + h * HOUR_MS, lat, lon, cfg.tilt_deg);
    temp[i] = tMean + tAmp * Math.cos((2 * Math.PI * (h - 15)) / 24);
  }
  return { poa, temp, dt_h: 1 / 6 };
}

function concat(parts: DaySamples[]): DaySamples {
  const n = parts.reduce((a, p) => a + p.poa.length, 0);
  const poa = new Float64Array(n);
  const temp = new Float64Array(n);
  let o = 0;
  for (const p of parts) {
    poa.set(p.poa, o);
    temp.set(p.temp, o);
    o += p.poa.length;
  }
  return { poa, temp, dt_h: parts[0]?.dt_h ?? 1 / 6 };
}

export interface MonthCalibration {
  cbar: number; // capped mean clearness
  raw: number; // uncapped solution
  clear_kWh: number; // monthly energy at clearness 1
}

const calCache = new Map<CityId, MonthCalibration[]>();
const CAL_YEAR = 2025;

/** Per-month mean clearness c̄_m so that Σ days PV(c̄_m) = PVGIS_m·kWp, capped at 0.97. */
export function monthCalibration(cfg: CityConfig): MonthCalibration[] {
  const hit = calCache.get(cfg.id);
  if (hit) return hit;
  const out: MonthCalibration[] = [];
  for (let m = 1; m <= 12; m++) {
    const days = daysInMonth(CAL_YEAR, m);
    const parts: DaySamples[] = [];
    const t = cfg.tempMonthly[m - 1] ?? 0;
    for (let d = 1; d <= days; d++) parts.push(sampleDay(cfg, CAL_YEAR, m, d, t, cfg.tempAmp));
    const s = concat(parts);
    const target = (cfg.pvgis[m - 1] ?? 0) * cfg.household.pv_kWp;
    const raw = solveClearness(cfg, s, target);
    out.push({ cbar: Math.min(CLEARNESS_CAP, raw), raw, clear_kWh: energyAtClearness(cfg, s, 1) });
  }
  calCache.set(cfg.id, out);
  return out;
}

export function monthClearness(cfg: CityConfig, month: number): number {
  return monthCalibration(cfg)[month - 1]?.cbar ?? 0.5;
}

/** PVGIS mean daily energy (kWh) for a month. */
export function pvgisDaily(cfg: CityConfig, y: number, month: number): number {
  return ((cfg.pvgis[month - 1] ?? 0) * cfg.household.pv_kWp) / daysInMonth(y, month);
}
