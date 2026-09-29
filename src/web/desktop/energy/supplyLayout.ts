// Geometry for the supply chart: stacked columns (supply above zero, export below) and the self-sufficiency
// small multiple underneath, both on one shared band scale so the columns and the line points line up exactly.
import { scaleBand, scaleLinear } from 'd3-scale';
import { line } from 'd3-shape';
import { barPath, type RoundEnd } from './chartGeometry';
import { stackSegments, supplyExtent, type SupplyRow } from './energyData';
import type { Source } from '../../../shared/contract';

export const SUPPLY_DIMS = {
  left: 46,
  right: 8,
  top: 22,
  panel: 236,
  gap: 44,
  ss: 72,
  axis: 36,
  barMax: 24,
  radius: 4,
} as const;

export interface BarShape {
  key: string;
  d: string;
  source: Source | 'export';
}

export interface SupplyLayout {
  width: number;
  height: number;
  plotLeft: number;
  plotRight: number;
  band: number;
  /** Centre x of each column. */
  cx: number[];
  zeroY: number;
  yTicks: Array<{ y: number; value: number }>;
  tickDecimals: number;
  bars: BarShape[];
  ssTop: number;
  ssBottom: number;
  ssTicks: Array<{ y: number; value: number }>;
  ssPath: string;
  ssPoints: Array<{ x: number; y: number }>;
  axisY: number;
  /** Column index under a pointer x, or null outside the plot. */
  indexAt: (px: number) => number | null;
}

function columnBars(row: SupplyRow, i: number, bx: number, w: number, y: (v: number) => number): BarShape[] {
  const out: BarShape[] = [];
  const segs = stackSegments(row);
  segs.forEach((s, j) => {
    const last = j === segs.length - 1;
    const top = y(s.to) + (last ? 0 : 1);
    const bottom = y(s.from) - 1;
    const end: RoundEnd = last ? 'top' : 'none';
    const d = barPath(bx, top, w, bottom - top, SUPPLY_DIMS.radius, end);
    if (d && bottom - top >= 0.75) out.push({ key: `${i}-${s.source}`, d, source: s.source });
  });
  if (row.export_kWh > 0) {
    const top = y(0) + 1;
    const h = y(-row.export_kWh) - top;
    const d = barPath(bx, top, w, h, SUPPLY_DIMS.radius, 'bottom');
    if (d && h >= 0.75) out.push({ key: `${i}-export`, d, source: 'export' });
  }
  return out;
}

export function supplyLayout(rows: readonly SupplyRow[], width: number): SupplyLayout {
  const D = SUPPLY_DIMS;
  const plotLeft = D.left;
  const plotRight = Math.max(plotLeft + 10, width - D.right);
  const x = scaleBand<number>()
    .domain(rows.map((_, i) => i))
    .range([plotLeft, plotRight]);
  const band = x.bandwidth();
  const barW = Math.max(2, Math.min(D.barMax, band * 0.64));
  const cx = rows.map((_, i) => (x(i) ?? plotLeft) + band / 2);

  const y = scaleLinear().domain(supplyExtent(rows)).range([D.top + D.panel, D.top]).nice(5);
  const ticks = y.ticks(5);
  const step = ticks.length > 1 ? Math.abs(ticks[1]! - ticks[0]!) : 1;
  const bars = rows.flatMap((r, i) => columnBars(r, i, cx[i]! - barW / 2, barW, y));

  const ssTop = D.top + D.panel + D.gap;
  const ssBottom = ssTop + D.ss;
  const ssY = scaleLinear().domain([0, 100]).range([ssBottom, ssTop]);
  const ssPoints = rows.map((r, i) => ({ x: cx[i]!, y: ssY(r.ss_pct) }));
  const ssPath = line<{ x: number; y: number }>().x((p) => p.x).y((p) => p.y)(ssPoints) ?? '';

  return {
    width,
    height: ssBottom + D.axis,
    plotLeft,
    plotRight,
    band,
    cx,
    zeroY: y(0),
    yTicks: ticks.map((value) => ({ y: y(value), value })),
    tickDecimals: step < 1 ? 1 : 0,
    bars,
    ssTop,
    ssBottom,
    ssTicks: [0, 50, 100].map((value) => ({ y: ssY(value), value })),
    ssPath,
    ssPoints,
    axisY: ssBottom + 16,
    indexAt: (px: number) => {
      if (rows.length === 0 || band <= 0 || px < plotLeft || px > plotRight) return null;
      return Math.min(rows.length - 1, Math.max(0, Math.floor((px - plotLeft) / band)));
    },
  };
}
