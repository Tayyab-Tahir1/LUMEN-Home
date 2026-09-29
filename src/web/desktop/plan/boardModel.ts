// Everything the Plan board derives from slow state (forecast, plan, settings): computed once per slow update.
import type { BattMode, EvMode, Forecast, Plan, Settings } from '../../../shared/contract';
import {
  axisTicks,
  dayBoundaries,
  evHiddenSteps,
  evLaneModes,
  localTimesOfDay,
  mergeSegments,
  priceWindows,
  seriesEnd,
  stepIndex,
  type AxisTick,
  type PriceBand,
  type Segment,
} from './planModel';
import type { BoardLayout, BoardScales } from './planLayout';
import { socPoints, type SocPt } from './planPaths';

export interface BoardModel {
  t0: number;
  t1: number;
  priceWindows: Segment<PriceBand>[];
  batt: Segment<BattMode>[];
  ev: Segment<EvMode>[];
  /** Car mode per plan step as the lane shows it (see evLaneModes). */
  evLane: EvMode[];
  evHidden: boolean[];
  batterySoc: SocPt[];
  carSoc: SocPt[];
  departures: number[];
  ticks: AxisTick[];
  days: number[];
}

export function boardModel(fc: Forecast, plan: Plan, settings: Settings, utcOffset: number): BoardModel {
  const t0 = fc.pv_kW.t0_ms;
  const t1 = seriesEnd(fc.pv_kW);
  const evHidden = evHiddenSteps(plan.evMode);
  const evLane = evLaneModes(plan.evMode, fc.pv_kW.p50, fc.pv_kW, plan);
  return {
    t0,
    t1,
    priceWindows: priceWindows(fc.price.p50, fc.price.t0_ms, fc.price.step_min),
    batt: mergeSegments(plan.battMode, plan.t0_ms, plan.step_min),
    ev: mergeSegments(evLane, plan.t0_ms, plan.step_min),
    evLane,
    evHidden,
    batterySoc: socPoints(plan.soc_pct, [], plan.t0_ms, plan.step_min),
    carSoc: socPoints(plan.evSoc_pct, evHidden, plan.t0_ms, plan.step_min),
    departures: localTimesOfDay(t0, t1, utcOffset, settings.evDeparture_hhmm),
    ticks: axisTicks(t0, t1, utcOffset, 3),
    days: dayBoundaries(t0, t1, utcOffset),
  };
}

/** Linear interpolation of a SoC polyline at `t`; null inside a gap or outside the samples. */
export function socAt(pts: readonly SocPt[], t: number): number | null {
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    if (!a || !b || t < a.t || t > b.t) continue;
    if (a.v === null || b.v === null) return a.v ?? null;
    const f = b.t === a.t ? 0 : (t - a.t) / (b.t - a.t);
    return a.v + (b.v - a.v) * f;
  }
  return null;
}

export interface HoverDot {
  key: string;
  y: number;
  color: string;
}

/** Crosshair dots (board y) for forecast step `i`, sampled at the step's midpoint `t`. */
export function hoverDots(fc: Forecast, plan: Plan, model: BoardModel, s: BoardScales, layout: BoardLayout, i: number, t: number): HoverDot[] {
  const { rows } = layout;
  const dots: HoverDot[] = [
    { key: 'pv', y: rows.pv.top + s.yPv(fc.pv_kW.p50[i] ?? 0), color: 'var(--color-pv)' },
    { key: 'load', y: rows.load.top + s.yLoad(fc.load_kW.p50[i] ?? 0), color: 'var(--color-home)' },
    { key: 'price', y: rows.price.top + s.yPrice((fc.price.p50[i] ?? 0) * s.price.factor), color: 'var(--color-ink)' },
  ];
  const soc = socAt(model.batterySoc, t);
  if (soc !== null) dots.push({ key: 'soc', y: rows.soc.top + s.ySoc(soc), color: 'var(--color-battery)' });
  const car = socAt(model.carSoc, t);
  const k = stepIndex(t, plan.t0_ms, plan.step_min, plan.evMode.length);
  if (car !== null && plan.evMode[k] !== 'away') dots.push({ key: 'car', y: rows.soc.top + s.ySoc(car), color: 'var(--color-ev)' });
  return dots;
}
