// EV presence: weekday commute (depart settings.evDeparture_hhmm, back at 17:45), plugged all weekend.
import type { Settings } from '../shared/contract';
import type { CityConfig } from './cities';
import { seasonOf } from './cities';
import { addDays, dayOfWeek, HOUR_MS, local, localToUtc, parseHhmm } from './time';

export interface EvSched {
  plugged: boolean;
  departAt: number | null; // next departure while plugged
  returnAt: number | null; // expected return while away
}

export const WINTER_TRIP_FACTOR = 1.3;

export function tripKWh(cfg: CityConfig, ts: number): number {
  const m = local(ts, cfg.id).m;
  const base = cfg.ev.kmPerWeekday * cfg.household.ev.kWhPerKm;
  return seasonOf(m) === 'winter' ? base * WINTER_TRIP_FACTOR : base;
}

export function departureHour(hhmm: string): number {
  return parseHhmm(hhmm) ?? 7.75;
}

/** Next weekday departure strictly after ts. */
export function nextDeparture(cfg: CityConfig, hhmm: string, ts: number): number {
  const h = departureHour(hhmm);
  const today = local(ts, cfg.id).date;
  for (let i = 0; i < 9; i++) {
    const date = addDays(today, i);
    const dow = dayOfWeek(date);
    if (dow === 0 || dow === 6) continue;
    const t = localToUtc(date, h, cfg.id);
    if (t > ts) return t;
  }
  return ts + 7 * 24 * HOUR_MS;
}

/** Return time for a departure (same day at the city's return hour, at least 1 h later). */
export function returnFor(cfg: CityConfig, departAt: number): number {
  const r = localToUtc(local(departAt, cfg.id).date, cfg.ev.returnHour, cfg.id);
  return r > departAt + HOUR_MS ? r : departAt + 10 * HOUR_MS;
}

export function pluggedSched(cfg: CityConfig, hhmm: string, ts: number): EvSched {
  return { plugged: true, departAt: nextDeparture(cfg, hhmm, ts), returnAt: null };
}

/** Where the car is at `ts` on its routine: away between a weekday departure and the return, else plugged in. */
export function schedAt(cfg: CityConfig, hhmm: string, ts: number): EvSched {
  const lt = local(ts, cfg.id);
  const dep = departureHour(hhmm);
  const weekday = lt.dow >= 1 && lt.dow <= 5;
  if (weekday && lt.hour >= dep && lt.hour < cfg.ev.returnHour) {
    return { plugged: false, departAt: null, returnAt: returnFor(cfg, localToUtc(lt.date, dep, cfg.id)) };
  }
  return pluggedSched(cfg, hhmm, ts);
}

export function awaySched(cfg: CityConfig, ts: number): EvSched {
  return { plugged: false, departAt: null, returnAt: returnFor(cfg, ts) };
}

/** Presence mask + departure trip energy over a horizon of `n` steps of `step_ms` (`stayHome`: departures skipped). */
export function evPresence(cfg: CityConfig, hhmm: string, s0: EvSched, t0: number, n: number, step_ms: number, stayHome = false): { plugged: Uint8Array; trip: Float64Array } {
  const plugged = new Uint8Array(n);
  const trip = new Float64Array(n);
  let s: EvSched = { ...s0 };
  for (let k = 0; k < n; k++) {
    const t = t0 + k * step_ms;
    const tEnd = t + step_ms;
    if (s.plugged && s.departAt !== null && s.departAt < tEnd && stayHome) {
      s = pluggedSched(cfg, hhmm, s.departAt);
    } else if (s.plugged && s.departAt !== null && s.departAt < tEnd) {
      trip[k] = tripKWh(cfg, s.departAt);
      s = { plugged: false, departAt: null, returnAt: returnFor(cfg, s.departAt) };
    } else if (!s.plugged && s.returnAt !== null && s.returnAt <= t) {
      s = pluggedSched(cfg, hhmm, s.returnAt);
    }
    plugged[k] = s.plugged ? 1 : 0;
  }
  return { plugged, trip };
}

/** The car over an island look-ahead (step k from "now"): presence, the trip energy leaving at each departure, and the
 *  V2H floor it must keep. */
export interface EvRoute {
  plugged: Uint8Array;
  trip: Float64Array;
  floorE: Float64Array;
}

/** Margin on the next trip that V2H always leaves in the car: detours and a cold battery (the commute guard). */
export const COMMUTE_MARGIN = 1.3;
/** A trip counts for the guard when it starts within this long ("tomorrow's drive"); weekends fall back to the %. */
const TRIP_WINDOW_MS = 24 * HOUR_MS;

/** Energy of the next weekday trip when it starts within 24 h of `ts`, else 0 (weekend, no trip tomorrow). */
export function nextTripKWh(cfg: CityConfig, ts: number, hhmm: string): number {
  const dep = nextDeparture(cfg, hhmm, ts);
  return dep - ts <= TRIP_WINDOW_MS ? tripKWh(cfg, dep) : 0;
}

/** The car's V2H floor: the owner's percentage, lifted to keep the next trip × 1.3 (commute guard). */
export function v2hFloorE(settings: Settings, cfg: CityConfig, ts: number): number {
  const pct = (settings.v2hFloor_pct / 100) * cfg.household.ev.cap_kWh;
  return Math.max(pct, COMMUTE_MARGIN * nextTripKWh(cfg, ts, settings.evDeparture_hhmm));
}

/** `v2hFloorE` at t0 + k·step for k < n, with one departure lookup per trip. */
export function floorSeries(settings: Settings, cfg: CityConfig, t0: number, n: number, step_ms: number): Float64Array {
  const hhmm = settings.evDeparture_hhmm;
  const pct = (settings.v2hFloor_pct / 100) * cfg.household.ev.cap_kWh;
  const out = new Float64Array(n);
  let dep = nextDeparture(cfg, hhmm, t0);
  let guarded = Math.max(pct, COMMUTE_MARGIN * tripKWh(cfg, dep));
  for (let k = 0; k < n; k++) {
    const t = t0 + k * step_ms;
    if (t >= dep) {
      dep = nextDeparture(cfg, hhmm, t);
      guarded = Math.max(pct, COMMUTE_MARGIN * tripKWh(cfg, dep));
    }
    out[k] = dep - t <= TRIP_WINDOW_MS ? guarded : pct;
  }
  return out;
}

/** The car's routine over an island look-ahead (the grid is down throughout), starting from where it is now (`s0`):
 *  departures are skipped when the owner keeps the car home in an outage; the floor keeps the commute. */
export function islandRoute(cfg: CityConfig, settings: Settings, s0: EvSched, t0: number, n: number, step_ms: number): EvRoute {
  const { plugged, trip } = evPresence(cfg, settings.evDeparture_hhmm, s0, t0, n, step_ms, settings.evStayHomeInOutage);
  return { plugged, trip, floorE: floorSeries(settings, cfg, t0, n, step_ms) };
}
