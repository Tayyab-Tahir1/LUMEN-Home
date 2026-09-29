// Import/export prices per city (SPEC §3.3). VAT and network fees apply to import only.
import type { CityConfig, PvpcParams, Season, SpotParams, TwoZoneParams } from './cities';
import { seasonOf } from './cities';
import { localToUtc, addDays, isWeekend, type LocalTime, HOUR_MS } from './time';
import type { DayTruth } from './weather';

export interface Spike {
  start_ms: number;
  end_ms: number;
  mult: number;
}

export interface PriceNow {
  imp: number;
  exp: number;
  period: string;
  nextChange_ms: number;
  importLimit_kW: number;
  energy: number; // energy component before adders (spot or PVPC energy)
}

const SHAPE: Record<Season, readonly [number, number, number, number]> = {
  winter: [0.45, 0.6, 0.05, 0.3],
  equinox: [0.35, 0.55, 0.25, 0.25],
  summer: [0.25, 0.55, 0.6, 0.2],
};

const phi = (h: number, mu: number, sigma: number): number => Math.exp(-((h - mu) ** 2) / (2 * sigma * sigma));

/** Centered intraday shape (morning + evening peaks, solar dip, night valley). */
export function dayShape(season: Season, h: number): number {
  const [am, ae, s, n] = SHAPE[season];
  return am * phi(h, 8, 1.3) + ae * phi(h, 18.5, 1.8) - s * phi(h, 13, 2.5) - n * (phi(h, 3.5, 2.5) + phi(h, 27.5, 2.5));
}

function spikeMult(spike: Spike | null, ts: number): number {
  return spike && ts >= spike.start_ms && ts < spike.end_ms ? spike.mult : 1;
}

function slot15(truth: DayTruth, ts: number): number {
  const i = Math.floor((ts - truth.midnight_ms) / (15 * 60_000));
  return truth.spot15[Math.max(0, Math.min(truth.spot15.length - 1, i))] ?? 0;
}

/** Nord Pool spot (€/kWh) at a local time; `expected` drops the seeded noise (price forecast P50). */
export function spot(p: SpotParams, lt: LocalTime, truth: DayTruth, ts: number, expected: boolean): number {
  const season = seasonOf(lt.m);
  const wk = isWeekend(lt.dow) ? 0.88 : 1;
  const base = p.base[season] * (1 + dayShape(season, lt.hour)) * wk;
  if (expected) return base;
  return base * (1 + truth.spotDay) + slot15(truth, ts);
}

function pvpcPeriod(lt: LocalTime): 'P1' | 'P2' | 'P3' {
  const h = lt.hour;
  if (isWeekend(lt.dow) || h < 8) return 'P3';
  if ((h >= 10 && h < 14) || (h >= 18 && h < 22)) return 'P1';
  return 'P2';
}

const PVPC_EDGES = [8, 10, 14, 18, 22, 24];

function nextEdge(lt: LocalTime, city: CityConfig['id'], edges: readonly number[]): number {
  for (const e of edges) if (e > lt.hour + 1e-9) return localToUtc(lt.date, e, city);
  return localToUtc(addDays(lt.date, 1), edges[0] ?? 0, city);
}

function pvpc(p: PvpcParams, lt: LocalTime, truth: DayTruth, ts: number, spike: Spike | null, expected: boolean, cfg: CityConfig): PriceNow {
  const period = pvpcPeriod(lt);
  const level = period === 'P1' ? p.p1 : period === 'P2' ? p.p2 : p.p3;
  const market = expected ? 1 : 1 + 0.3 * truth.spotDay;
  const imp = level * (1 + p.shapeAmp * dayShape(seasonOf(lt.m), lt.hour)) * market * spikeMult(spike, ts);
  const nextChange_ms = isWeekend(lt.dow) ? localToUtc(addDays(lt.date, 1), 0, cfg.id) : nextEdge(lt, cfg.id, PVPC_EDGES);
  return { imp, exp: p.export, period, nextChange_ms, importLimit_kW: period === 'P3' ? p.limitValley_kW : p.limitPeak_kW, energy: imp };
}

function twoZone(p: TwoZoneParams, lt: LocalTime, ts: number, spike: Spike | null, cfg: CityConfig): PriceNow {
  const night = lt.hour >= p.nightFrom || lt.hour < p.nightTo;
  const imp = (night ? p.night : p.day) * spikeMult(spike, ts);
  return { imp, exp: p.export, period: night ? 'night' : 'day', nextChange_ms: nextEdge(lt, cfg.id, [p.nightTo, p.nightFrom]),
    importLimit_kW: cfg.household.importLimit_kW, energy: imp };
}

export function prices(cfg: CityConfig, lt: LocalTime, truth: DayTruth, ts: number, spike: Spike | null, expected = false): PriceNow {
  const t = cfg.tariff;
  if (t.kind === 'pvpc') return pvpc(t, lt, truth, ts, spike, expected, cfg);
  if (t.kind === 'twozone') return twoZone(t, lt, ts, spike, cfg);
  const sp = spot(t, lt, truth, ts, expected) * spikeMult(spike, ts);
  const weekday = !isWeekend(lt.dow);
  const imp = (sp + t.margin + t.network(weekday, lt.hour) + t.fees) * t.vat;
  const next = Math.floor(ts / (15 * 60_000)) * 15 * 60_000 + 15 * 60_000;
  return { imp, exp: sp - t.exportMargin, period: 'spot', nextChange_ms: next, importLimit_kW: cfg.household.importLimit_kW, energy: sp };
}

/** End of the period for which prices are published (Nord Pool 13:45 local, PVPC 20:15, fixed tariffs always). */
export function knownUntil(cfg: CityConfig, lt: LocalTime, ts: number): number {
  const t = cfg.tariff;
  if (t.kind === 'twozone') return ts + 48 * HOUR_MS;
  const publish = t.kind === 'pvpc' ? 20.25 : 13.75;
  const days = lt.hour >= publish ? 2 : 1;
  return localToUtc(addDays(lt.date, days), 0, cfg.id);
}
