// Geometry of the stacked Plan board: one shared time axis, fixed row heights, and the y-scales of every row.
import { scaleLinear, type ScaleLinear } from 'd3-scale';
import type { Currency, Forecast } from '../../../shared/contract';
import { niceScale, priceUnit, seriesEnd, type PriceUnit } from './planModel';

export const GUTTER = 148;
export const RIGHT_PAD = 20;
const GAP = 12;

export type RowKey = 'top' | 'pv' | 'load' | 'price' | 'split' | 'batt' | 'ev' | 'soc' | 'axis';

const ROW_HEIGHTS: ReadonlyArray<[RowKey, number]> = [
  ['top', 18],
  ['pv', 84],
  ['load', 84],
  ['price', 104],
  ['split', 22],
  ['batt', 30],
  ['ev', 30],
  ['soc', 132],
  ['axis', 22],
];

export interface Row {
  key: RowKey;
  top: number;
  height: number;
}

export interface BoardLayout {
  rows: Record<RowKey, Row>;
  /** Total SVG height. */
  height: number;
  /** Bottom of the last chart row (the axis sits below it). */
  plotBottom: number;
}

export function boardLayout(): BoardLayout {
  const rows = {} as Record<RowKey, Row>;
  let top = 0;
  for (const [key, height] of ROW_HEIGHTS) {
    rows[key] = { key, top, height };
    top += height + (key === 'top' || key === 'soc' || key === 'batt' ? 6 : GAP);
  }
  const axis = rows.axis;
  return { rows, height: axis.top + axis.height, plotBottom: rows.soc.top + rows.soc.height };
}

export type Linear = ScaleLinear<number, number>;

export interface BoardScales {
  t0: number;
  t1: number;
  x: Linear;
  /** Solar and home use share one kW scale so the two rows compare at a glance. */
  yPv: Linear;
  yLoad: Linear;
  kwTicks: number[];
  yPrice: Linear;
  priceTicks: number[];
  price: PriceUnit;
  ySoc: Linear;
  socTicks: number[];
}

const PAD_TOP = 8;
const PAD_BOTTOM = 2;

export function boardScales(fc: Forecast, currency: Currency, plotW: number, layout: BoardLayout): BoardScales {
  const t0 = fc.pv_kW.t0_ms;
  const t1 = seriesEnd(fc.pv_kW);
  const x = scaleLinear().domain([t0, t1]).range([0, Math.max(1, plotW)]);
  const kw = niceScale(0, Math.max(1, ...fc.pv_kW.p90, ...fc.load_kW.p90), 3);
  const { pv, load, price: priceRow, soc } = layout.rows;
  const yPv = scaleLinear().domain(kw.domain).range([pv.height - PAD_BOTTOM, PAD_TOP]);
  const yLoad = scaleLinear().domain(kw.domain).range([load.height - PAD_BOTTOM, PAD_TOP]);

  const price = priceUnit(currency);
  const pMin = Math.min(...fc.price.p10) * price.factor;
  const pMax = Math.max(...fc.price.p90) * price.factor;
  const pr = niceScale(pMin, pMax, 3);
  const yPrice = scaleLinear().domain(pr.domain).range([priceRow.height - PAD_BOTTOM, PAD_TOP + 8]);

  const ySoc = scaleLinear().domain([0, 100]).range([soc.height - PAD_BOTTOM, PAD_TOP]);
  return { t0, t1, x, yPv, yLoad, kwTicks: kw.ticks, yPrice, priceTicks: pr.ticks, price, ySoc, socTicks: [0, 50, 100] };
}
