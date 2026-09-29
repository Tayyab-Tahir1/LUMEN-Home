// Forecast rows of the Plan board: solar and home use (P10–P90 band + median) and the stepped import price.
import { memo } from 'react';
import type { Series } from '../../../shared/contract';
import { formatKw } from '../../../shared/format';
import { CHART } from '../../components/charts/chartTheme';
import { hourLabel } from '../lib/time';
import type { Linear, Row } from './planLayout';
import { bandPaths, pricePaths } from './planPaths';
import { argMax, dayTimeLabel, weekdayLabel, type PriceBand, type Segment } from './planModel';

const LINE_JOIN = { strokeLinejoin: 'round', strokeLinecap: 'round' } as const;
const EDGE = 64;

/** Hairline horizontal gridlines at the row's ticks; the zero line sits on the axis colour. */
export function HGrid({ ticks, y, width }: { ticks: readonly number[]; y: Linear; width: number }) {
  return (
    <g aria-hidden>
      {ticks.map((v) => (
        <line key={v} x1={0} x2={width} y1={Math.round(y(v)) + 0.5} y2={Math.round(y(v)) + 0.5} style={{ stroke: v === 0 ? CHART.axis : CHART.grid }} />
      ))}
    </g>
  );
}

function clampX(x: number, width: number): { x: number; anchor: 'start' | 'middle' | 'end' } {
  if (x < EDGE) return { x: Math.max(2, x - 6), anchor: 'start' };
  if (x > width - EDGE) return { x: Math.min(width - 2, x + 6), anchor: 'end' };
  return { x, anchor: 'middle' };
}

export interface BandRowProps {
  row: Row;
  series: Series;
  color: string;
  x: Linear;
  y: Linear;
  ticks: readonly number[];
  width: number;
  utcOffset: number;
  /** Word before the peak value: "Peak" or "Highest". */
  peakWord: string;
}

/** Forecast band (source colour at 18 %) with a 1.5 px median and a direct label on the highest median point. */
export const BandRow = memo(function BandRow({ row, series, color, x, y, ticks, width, utcOffset, peakWord }: BandRowProps) {
  const { band, median } = bandPaths(series, x, y);
  const peakI = argMax(series.p50, 0.05);
  const peakT = series.t0_ms + peakI * series.step_min * 60_000;
  const peakV = series.p50[peakI] ?? 0;
  const px = x(peakT + (series.step_min * 60_000) / 2);
  const label = clampX(px, width);
  const labelY = Math.max(11, y(series.p90[peakI] ?? peakV) - 6);
  return (
    <g transform={`translate(0 ${row.top})`}>
      <HGrid ticks={ticks} y={y} width={width} />
      <path d={band} style={{ fill: color, fillOpacity: CHART.bandOpacity }} />
      <path d={median} style={{ fill: 'none', stroke: color, strokeWidth: 1.5, ...LINE_JOIN }} />
      {peakI >= 0 && (
        <text className="plan-note" x={label.x} y={labelY} textAnchor={label.anchor}>
          {peakWord} <tspan className="plan-note-num plan-note-ink">{formatKw(peakV)}</tspan> at{' '}
          <tspan className="plan-note-num">{dayTimeLabel(peakT, utcOffset)}</tspan>
        </text>
      )}
    </g>
  );
});

export interface PriceRowProps {
  row: Row;
  series: Series;
  knownUntil_ms: number;
  factor: number;
  windows: readonly Segment<PriceBand>[];
  x: Linear;
  y: Linear;
  ticks: readonly number[];
  width: number;
  utcOffset: number;
}

/** Stepped price in ink, cheap / dear windows tinted, and the uncertainty band once prices are not yet published. */
export const PriceRow = memo(function PriceRow({ row, series, knownUntil_ms, factor, windows, x, y, ticks, width, utcOffset }: PriceRowProps) {
  const { line, estimate } = pricePaths(series, knownUntil_ms, factor, x, y);
  const [d0, d1] = x.domain() as [number, number];
  const showKnown = knownUntil_ms > d0 && knownUntil_ms < d1;
  const kx = Math.round(x(knownUntil_ms)) + 0.5;
  const nearRight = kx > width - 200;
  return (
    <g transform={`translate(0 ${row.top})`}>
      {windows.map((w) => (
        <rect
          key={`${w.mode}-${w.i0}`}
          x={x(w.start_ms)}
          y={0}
          width={Math.max(0, x(w.end_ms) - x(w.start_ms))}
          height={row.height}
          style={{ fill: w.mode === 'cheap' ? CHART.cheapTint : CHART.peakTint }}
        />
      ))}
      <HGrid ticks={ticks} y={y} width={width} />
      {estimate && <path d={estimate} style={{ fill: 'var(--color-ink)', fillOpacity: 0.1 }} />}
      <path d={line} style={{ fill: 'none', stroke: CHART.ink, strokeWidth: 2, ...LINE_JOIN }} />
      {showKnown && (
        <g aria-hidden>
          <line x1={kx} x2={kx} y1={0} y2={row.height} style={{ stroke: CHART.ink2, strokeDasharray: '2 3', strokeOpacity: 0.7 }} />
          <text className="plan-note" x={nearRight ? kx - 6 : kx + 6} y={11} textAnchor={nearRight ? 'end' : 'start'}>
            Estimated after <tspan className="plan-note-num">{hourLabel(knownUntil_ms, utcOffset)}</tspan>{' '}
            {weekdayLabel(knownUntil_ms, utcOffset)}
          </text>
        </g>
      )}
    </g>
  );
});
