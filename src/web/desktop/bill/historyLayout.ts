// Geometry for the 12-month bill chart: one column per month (bill), a dashed "without Lumen" tick per month
// and a copper wash for the gap between the two (what Lumen saved).
import { scaleBand, scaleLinear } from 'd3-scale';
import type { MonthRecord } from '../../../shared/contract';
import { barPath } from '../energy/chartGeometry';
import { monthLabel } from '../lib/time';

export const HISTORY_DIMS = { left: 52, right: 8, top: 14, plot: 212, axis: 38, barMax: 24, tickOver: 7, radius: 4 } as const;

export interface HistoryColumn {
  key: string;
  label: string;
  sub: string;
  cx: number;
  bar: string;
  /** Saving wash between the bill and the baseline (empty when Lumen made no difference). */
  wash: { y: number; h: number } | null;
  baseY: number;
  barX: number;
  barW: number;
}

export interface HistoryLayout {
  width: number;
  height: number;
  plotLeft: number;
  plotRight: number;
  band: number;
  zeroY: number;
  yTicks: Array<{ y: number; value: number }>;
  columns: HistoryColumn[];
  axisY: number;
  indexAt: (px: number) => number | null;
}

const fin = (v: number): number => (Number.isFinite(v) ? v : 0);

export function historyLayout(months: readonly MonthRecord[], width: number): HistoryLayout {
  const D = HISTORY_DIMS;
  const plotLeft = D.left;
  const plotRight = Math.max(plotLeft + 10, width - D.right);
  const x = scaleBand<number>().domain(months.map((_, i) => i)).range([plotLeft, plotRight]);
  const band = x.bandwidth();
  const barW = Math.max(2, Math.min(D.barMax, band * 0.5));
  const values = months.flatMap((m) => [fin(m.bill), fin(m.baselineBill)]);
  const lo = Math.min(0, ...values);
  const hi = Math.max(1, ...values);
  const y = scaleLinear().domain([lo, hi]).range([D.top + D.plot, D.top]).nice(5);
  const zeroY = y(0);

  const columns = months.map((m, i): HistoryColumn => {
    const cx = (x(i) ?? plotLeft) + band / 2;
    const bx = cx - barW / 2;
    const yb = y(fin(m.bill));
    const up = yb <= zeroY;
    const top = up ? yb : zeroY + 1;
    const h = up ? zeroY - 1 - yb : yb - top;
    const baseY = y(fin(m.baselineBill));
    const washTop = Math.min(baseY, yb);
    const washH = Math.abs(baseY - yb);
    const [yy, mm] = m.month.split('-');
    return {
      key: m.month,
      label: monthLabel(m.month),
      sub: i === 0 || mm === '01' ? (yy ?? '') : '',
      cx,
      bar: barPath(bx, top, barW, h, D.radius, up ? 'top' : 'bottom'),
      wash: washH >= 1 ? { y: washTop, h: washH } : null,
      baseY,
      barX: bx,
      barW,
    };
  });

  return {
    width,
    height: D.top + D.plot + D.axis,
    plotLeft,
    plotRight,
    band,
    zeroY,
    yTicks: y.ticks(5).map((value) => ({ y: y(value), value })),
    columns,
    axisY: D.top + D.plot + 18,
    indexAt: (px: number) => {
      if (months.length === 0 || band <= 0 || px < plotLeft || px > plotRight) return null;
      return Math.min(months.length - 1, Math.max(0, Math.floor((px - plotLeft) / band)));
    },
  };
}
