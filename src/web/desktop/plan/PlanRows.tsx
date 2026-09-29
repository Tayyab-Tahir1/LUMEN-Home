// Plan rows of the board: battery / car mode lanes (30-min blocks merged into segments) and the charge-level chart.
import { memo } from 'react';
import { formatPercent } from '../../../shared/format';
import { CHART } from '../../components/charts/chartTheme';
import { hourLabel } from '../lib/time';
import { HGrid } from './ForecastRows';
import type { Linear, Row } from './planLayout';
import type { Segment } from './planModel';
import type { ModeStyle } from './planModes';
import { socArea, socLine, type SocPt } from './planPaths';

const GAP = 2;
const RADIUS = 5;
const CHAR_W = 5.7;
const LABEL_PAD = 6;

/** Pattern fills for the lanes; ids are `${prefix}-${pattern}`. */
export function LanePatterns({ prefix }: { prefix: string }) {
  return (
    <defs>
      <pattern id={`${prefix}-hatch`} width={6} height={6} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <rect width={6} height={6} style={{ fill: 'var(--color-surface-sunk)' }} />
        <line x1={0} x2={0} y1={0} y2={6} style={{ stroke: 'var(--color-ink-2)', strokeOpacity: 0.28, strokeWidth: 1.2 }} />
      </pattern>
      <pattern id={`${prefix}-solarStripe`} width={8} height={8} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <rect width={8} height={8} style={{ fill: 'color-mix(in srgb, var(--color-ev) 45%, var(--color-surface))' }} />
        <rect width={2.5} height={8} style={{ fill: 'var(--color-pv)' }} />
      </pattern>
      <pattern id={`${prefix}-exportStripe`} width={7} height={7} patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
        <rect width={7} height={7} style={{ fill: 'color-mix(in srgb, var(--color-battery) 35%, var(--color-surface))' }} />
        <rect width={2.5} height={7} style={{ fill: 'var(--color-battery)' }} />
      </pattern>
    </defs>
  );
}

function fillOf(style: ModeStyle, prefix: string): string {
  if (style.outline) return 'none';
  return style.pattern ? `url(#${prefix}-${style.pattern})` : style.fill;
}

export interface LaneRowProps<M extends string> {
  row: Row;
  segments: readonly Segment<M>[];
  styles: Record<M, ModeStyle>;
  x: Linear;
  patternPrefix: string;
}

function LaneRowImpl<M extends string>({ row, segments, styles, x, patternPrefix }: LaneRowProps<M>) {
  const h = row.height;
  return (
    <g transform={`translate(0 ${row.top})`}>
      {segments.map((s) => {
        const st = styles[s.mode];
        const x0 = x(s.start_ms) + GAP / 2;
        const w = Math.max(1, x(s.end_ms) - x(s.start_ms) - GAP);
        const fits = w >= st.label.length * CHAR_W + LABEL_PAD * 2 + (st.chip ? 6 : 0);
        const ink = st.solid ? 'var(--plan-on-solid)' : st.outline || s.mode === 'off' ? CHART.ink2 : CHART.ink;
        const stroked = st.outline || st.edge;
        const inset = stroked ? 0.5 : 0;
        return (
          <g key={s.i0}>
            <rect
              x={x0 + inset}
              y={inset}
              width={Math.max(0.5, w - inset * 2)}
              height={h - inset * 2}
              rx={RADIUS}
              style={{
                fill: fillOf(st, patternPrefix),
                stroke: st.outline ? CHART.ink2 : st.edge ? CHART.axis : 'none',
                strokeDasharray: st.outline ? '3 3' : undefined,
                strokeWidth: st.outline ? 1.25 : 1,
              }}
            />
            {fits && st.chip && (
              <rect
                x={x0 + LABEL_PAD - 4}
                y={h / 2 - 8}
                width={st.label.length * CHAR_W + 6}
                height={16}
                rx={4}
                style={{ fill: 'var(--color-surface)', fillOpacity: 0.9 }}
              />
            )}
            {fits && (
              <text className="plan-lane-label" x={x0 + LABEL_PAD} y={h / 2 + 4} style={{ fill: ink }}>
                {st.label}
              </text>
            )}
          </g>
        );
      })}
    </g>
  );
}

export const LaneRow = memo(LaneRowImpl) as typeof LaneRowImpl;

export interface SocRowProps {
  row: Row;
  battery: readonly SocPt[];
  car: readonly SocPt[];
  reserve_pct: number;
  target_pct: number;
  departures: readonly number[];
  x: Linear;
  y: Linear;
  ticks: readonly number[];
  width: number;
  utcOffset: number;
}

/** Battery and car charge level (0–100 %), the reserve floor and the car's departure target. */
export const SocRow = memo(function SocRow({ row, battery, car, reserve_pct, target_pct, departures, x, y, ticks, width, utcOffset }: SocRowProps) {
  const ry = Math.round(y(reserve_pct)) + 0.5;
  const ty = Math.round(y(target_pct)) + 0.5;
  const labelsClash = Math.abs(ry - ty) < 14;
  return (
    <g transform={`translate(0 ${row.top})`}>
      <HGrid ticks={ticks} y={y} width={width} />
      <path d={socArea(battery, x, y)} style={{ fill: 'var(--color-battery)', fillOpacity: CHART.washOpacity }} />
      <line x1={0} x2={width} y1={ry} y2={ry} style={{ stroke: CHART.ink2, strokeWidth: 1.25, strokeDasharray: '5 4' }} />
      <line x1={0} x2={width} y1={ty} y2={ty} style={{ stroke: 'var(--color-ev)', strokeWidth: 1.25, strokeDasharray: '2 4', strokeLinecap: 'round' }} />
      <path d={socLine(battery, x, y)} style={{ fill: 'none', stroke: 'var(--color-battery)', strokeWidth: 2, strokeLinejoin: 'round', strokeLinecap: 'round' }} />
      <path d={socLine(car, x, y)} style={{ fill: 'none', stroke: 'var(--color-ev)', strokeWidth: 2, strokeLinejoin: 'round', strokeLinecap: 'round' }} />
      <text className="plan-note" x={width - 4} y={ry + (labelsClash && ry > ty ? 14 : -6)} textAnchor="end">
        Reserve <tspan className="plan-note-num plan-note-ink">{formatPercent(reserve_pct)}</tspan>
      </text>
      {departures.length === 0 && (
        <text className="plan-note" x={width - 4} y={ty + (labelsClash && ty > ry ? 14 : -6)} textAnchor="end">
          Car target <tspan className="plan-note-num plan-note-ink">{formatPercent(target_pct)}</tspan>
        </text>
      )}
      {departures.map((t, n) => {
        const dx = x(t);
        const flip = dx > width - 220;
        return (
          <g key={t} aria-hidden>
            <line x1={dx} x2={dx} y1={ty - 9} y2={ty + 9} style={{ stroke: CHART.ink2, strokeWidth: 1.25 }} />
            <circle cx={dx} cy={ty} r={4} style={{ fill: 'var(--color-surface)', stroke: 'var(--color-ev)', strokeWidth: 2 }} />
            <text className="plan-note" x={flip ? dx - 8 : dx + 8} y={ty - 8} textAnchor={flip ? 'end' : 'start'}>
              {n === 0 ? (
                <>
                  Car <tspan className="plan-note-num plan-note-ink">{formatPercent(target_pct)}</tspan> by{' '}
                  <tspan className="plan-note-num plan-note-ink">{hourLabel(t, utcOffset)}</tspan>
                </>
              ) : (
                <>
                  Leaves <tspan className="plan-note-num plan-note-ink">{hourLabel(t, utcOffset)}</tspan>
                </>
              )}
            </text>
          </g>
        );
      })}
    </g>
  );
});
