// Exogenous truth per local day (SPEC §0.3, §3.1): 5-min clearness k(t), temperature, snow, spot noise and
// appliance jitter — a pure function of (city, date, weather, seed). Lumen, the baseline and the forecasts all
// read the same truth, so savings are fair and forecast bands are checkable.
import type { CityId, DayType, Weather } from '../shared/contract';
import { CITIES, type CityConfig } from './cities';
import { monthClearness, pvgisDaily, sampleDay, solveClearness, CLEARNESS_CAP } from './pv';
import { beta, normal, rng, seedOf, type Rng } from './rng';
import { poaClear, sunTimes } from './solar';
import { HOUR_MS, localToUtc, parseDate } from './time';

export const STEP_MS = 5 * 60_000;
export const N5 = 301; // 25 h of 5-min samples (DST-long days) + 1
export const N15 = 101;

export type SkyMode = 'auto' | 'clear' | 'partly' | 'overcast' | 'rain' | 'storm';

/** Rain: a heavy, dark cloud deck. Daily clearness 0.32 of clear-sky POA — between partly (0.6) and overcast (0.22),
 *  since rain cells pass and diffuse light still gets through between showers. */
export const RAIN_CLEARNESS = 0.32;

export interface DayTruth {
  city: CityId;
  date: string;
  midnight_ms: number;
  weather: Weather; // label shown in the UI
  c_day: number;
  snow: boolean;
  k: Float64Array; // clearness multiplier on clear-sky POA, 5-min from local midnight
  temp: Float64Array; // ambient °C, 5-min
  tMean: number;
  spotDay: number; // relative day-level spot deviation
  spot15: Float64Array; // €/kWh additive noise per 15-min slot
  sunrise_ms: number;
  sunset_ms: number;
  seed: number; // for appliance jitter
}

export interface TruthParams {
  sky: SkyMode;
  snow: boolean;
  tMean: number;
  tAmp: number;
  cDay?: number; // forces the daily clearness (history representative days, first average day)
  seed: number;
}

const SKY: Record<Exclude<SkyMode, 'auto'>, { c: number; sigma: number; cap: number }> = {
  clear: { c: 0.98, sigma: 0.02, cap: 1.0 },
  partly: { c: 0.6, sigma: 0.25, cap: 1.1 },
  overcast: { c: 0.22, sigma: 0.05, cap: 1.0 },
  rain: { c: RAIN_CLEARNESS, sigma: 0.08, cap: 1.0 },
  storm: { c: 0.1, sigma: 0.03, cap: 1.0 },
};

export function skyLabel(c: number): Weather {
  if (c >= 0.75) return 'clear';
  if (c >= 0.4) return 'partly';
  return 'overcast';
}

/** Default sky per day type: summer → clear, average → auto, winter → overcast (Valencia winter → clear). */
export function defaultSky(city: CityId, dayType: DayType): SkyMode {
  if (dayType === 'summer') return 'clear';
  if (dayType === 'winter') return city === 'valencia' ? 'clear' : 'overcast';
  return 'auto';
}

export function skyFor(city: CityId, dayType: DayType, override: Weather | null): { sky: SkyMode; snow: boolean } {
  if (override === 'snow') return { sky: defaultSky(city, dayType), snow: true };
  if (override) return { sky: override, snow: false };
  return { sky: defaultSky(city, dayType), snow: false };
}

/** Clearness that reproduces the PVGIS daily mean on this very date (used for the first "Average day"). */
export function calibratedDayClearness(cfg: CityConfig, date: string, tMean: number, tAmp: number): number {
  const { y, m, d } = parseDate(date);
  const s = sampleDay(cfg, y, m, d, tMean, tAmp);
  return Math.min(CLEARNESS_CAP, solveClearness(cfg, s, pvgisDaily(cfg, y, m)));
}

function arSeries(r: Rng, n: number, rho: number, sigma: number): Float64Array {
  const out = new Float64Array(n);
  const innov = sigma * Math.sqrt(1 - rho * rho);
  let x = sigma * normal(r);
  for (let i = 0; i < n; i++) {
    out[i] = x;
    x = rho * x + innov * normal(r);
  }
  return out;
}

/** Build k(t) around c_day with AR(1) ρ = 0.8, then rescale so the POA-weighted mean is exactly c_day. */
function clearnessSeries(cfg: CityConfig, midnight: number, c: number, sigma: number, cap: number, r: Rng): Float64Array {
  const noise = arSeries(r, N5, 0.8, sigma);
  const w = new Float64Array(N5);
  const { lat, lon } = cfg.household;
  for (let i = 0; i < N5; i++) w[i] = poaClear(midnight + i * STEP_MS, lat, lon, cfg.tilt_deg);
  const k = new Float64Array(N5);
  for (let i = 0; i < N5; i++) k[i] = Math.min(cap, Math.max(0.03, c + (noise[i] ?? 0)));
  for (let iter = 0; iter < 3; iter++) {
    let num = 0;
    let den = 0;
    for (let i = 0; i < N5; i++) {
      num += (k[i] ?? 0) * (w[i] ?? 0);
      den += w[i] ?? 0;
    }
    if (num <= 0 || den <= 0) break;
    const s = (c * den) / num;
    for (let i = 0; i < N5; i++) k[i] = Math.min(cap, Math.max(0.02, (k[i] ?? 0) * s));
  }
  return k;
}

export function makeTruth(cfg: CityConfig, date: string, p: TruthParams): DayTruth {
  const midnight = localToUtc(date, 0, cfg.id);
  const { m } = parseDate(date);
  const r = rng(seedOf(p.seed, cfg.id, date, p.sky, 'sky'));
  let c: number;
  let sigma: number;
  let cap: number;
  if (p.sky === 'auto') {
    c = p.cDay ?? beta(r, monthClearness(cfg, m), 4);
    sigma = 0.6 * c * (1 - c) + 0.02;
    cap = c < 0.9 ? 1.1 : 1.0;
  } else {
    const s = SKY[p.sky];
    c = p.cDay ?? s.c;
    sigma = s.sigma;
    cap = s.cap;
  }
  const k = clearnessSeries(cfg, midnight, c, sigma, cap, r);
  const tr = rng(seedOf(p.seed, cfg.id, date, 'temp'));
  const tNoise = arSeries(tr, N5, 0.97, 0.7);
  const temp = new Float64Array(N5);
  for (let i = 0; i < N5; i++) {
    const h = (i * STEP_MS) / HOUR_MS;
    temp[i] = p.tMean + p.tAmp * Math.cos((2 * Math.PI * (h - 15)) / 24) + (tNoise[i] ?? 0);
  }
  const sr = rng(seedOf(p.seed, cfg.id, date, 'spot'));
  const spotDay = Math.max(-0.35, Math.min(0.35, 0.12 * normal(sr)));
  const spot15 = new Float64Array(N15);
  for (let i = 0; i < N15; i++) spot15[i] = 0.008 * normal(sr);
  const st = sunTimes(midnight, cfg.household.lat, cfg.household.lon);
  const weather: Weather = p.snow ? 'snow' : p.sky === 'auto' ? skyLabel(c) : p.sky;
  return {
    city: cfg.id, date, midnight_ms: midnight, weather, c_day: c, snow: p.snow, k, temp, tMean: p.tMean,
    spotDay, spot15, sunrise_ms: st.sunrise_ms, sunset_ms: st.sunset_ms, seed: seedOf(p.seed, cfg.id, date, 'jitter'),
  };
}

/** Linear interpolation into a 5-min series. */
export function at5(series: Float64Array, midnight: number, ts: number): number {
  const x = (ts - midnight) / STEP_MS;
  const i = Math.max(0, Math.min(N5 - 2, Math.floor(x)));
  const f = Math.max(0, Math.min(1, x - i));
  return (series[i] ?? 0) * (1 - f) + (series[i + 1] ?? 0) * f;
}

export function cityConfig(city: CityId): CityConfig {
  return CITIES[city];
}
