// Exogenous world for one city × day type: cached per-day truth plus instant lookups (sun, PV, temperature,
// prices). Storm windows and price spikes are part of the world so forecasts and the DP see announced events.
import type { CityId, DayType, Weather } from '../shared/contract';
import { appliancesFor, type ApplianceSpec } from './appliances';
import { CITIES, type CityConfig } from './cities';
import { pvPower } from './pv';
import { normal, rng, seedOf } from './rng';
import { poaClear, sunElev } from './solar';
import { prices, type PriceNow, type Spike } from './tariff';
import { addDays, ANCHOR, local, type LocalTime } from './time';
import { at5, calibratedDayClearness, makeTruth, skyFor, type DayTruth } from './weather';

export interface Window {
  start_ms: number;
  end_ms: number;
}

export interface Exo {
  ts: number;
  lt: LocalTime;
  truth: DayTruth;
  prevTruth: DayTruth;
  sunElev: number;
  poaClear: number;
  k: number;
  poa: number;
  tOut: number;
  pv_kW: number;
  price: PriceNow;
  storm: boolean;
}

export const STORM_CLEARNESS = 0.1;

export class World {
  readonly cfg: CityConfig;
  readonly specs: ApplianceSpec[];
  readonly anchor: string;
  override: Weather | null = null;
  storms: Window[] = [];
  spike: Spike | null = null;
  private cache = new Map<string, DayTruth>();
  private memo: { date: string; truth: DayTruth; prev: DayTruth } | null = null;

  /** `truthFn` replaces the scenario truth (history days, past events). */
  constructor(readonly city: CityId, readonly dayType: DayType, readonly seed: number, private readonly truthFn?: (date: string) => DayTruth) {
    this.cfg = CITIES[city];
    this.specs = appliancesFor(city);
    this.anchor = ANCHOR[dayType];
  }

  setOverride(w: Weather | null): void {
    this.override = w;
    this.cache.clear();
    this.memo = null;
  }

  /** Scenario temperature for a date: the day-type values, with ±1 °C seeded drift on other days. */
  dayTemps(date: string): { mean: number; amp: number } {
    const base = this.cfg.dayTemp[this.dayType];
    if (date === this.anchor) return base;
    const drift = normal(rng(seedOf(this.seed, this.city, date, 'tday')));
    return { mean: base.mean + drift, amp: base.amp };
  }

  truth(date: string): DayTruth {
    const hit = this.cache.get(date);
    if (hit) return hit;
    if (this.truthFn) {
      const t = this.truthFn(date);
      this.cache.set(date, t);
      return t;
    }
    const { sky, snow } = skyFor(this.city, this.dayType, this.override);
    const { mean, amp } = this.dayTemps(date);
    const exact = this.dayType === 'average' && sky === 'auto' && date === this.anchor;
    const cDay = exact ? calibratedDayClearness(this.cfg, date, mean, amp) : undefined;
    const t = makeTruth(this.cfg, date, { sky, snow, tMean: mean, tAmp: amp, seed: this.seed, ...(cDay === undefined ? {} : { cDay }) });
    if (this.cache.size > 16) {
      this.cache.clear();
      this.memo = null;
    }
    this.cache.set(date, t);
    return t;
  }

  inStorm(ts: number): boolean {
    for (const w of this.storms) if (ts >= w.start_ms && ts < w.end_ms) return true;
    return false;
  }

  exo(ts: number, expectedPrice = false): Exo {
    const lt = local(ts, this.city);
    if (!this.memo || this.memo.date !== lt.date) {
      this.memo = { date: lt.date, truth: this.truth(lt.date), prev: this.truth(addDays(lt.date, -1)) };
    }
    const truth = this.memo.truth;
    const prevTruth = this.memo.prev;
    const { lat, lon } = this.cfg.household;
    const pc = poaClear(ts, lat, lon, this.cfg.tilt_deg);
    const storm = this.inStorm(ts);
    let k = at5(truth.k, truth.midnight_ms, ts);
    if (storm) k = Math.min(k, STORM_CLEARNESS);
    const poa = pc * k;
    const tOut = at5(truth.temp, truth.midnight_ms, ts);
    return {
      ts, lt, truth, prevTruth, sunElev: sunElev(ts, lat, lon), poaClear: pc, k, poa, tOut,
      pv_kW: pvPower(this.cfg, poa, tOut, truth.snow), price: prices(this.cfg, lt, truth, ts, this.spike, expectedPrice), storm,
    };
  }

  weatherAt(ts: number): Weather {
    if (this.inStorm(ts)) return 'storm';
    return this.truth(local(ts, this.city).date).weather;
  }
}
