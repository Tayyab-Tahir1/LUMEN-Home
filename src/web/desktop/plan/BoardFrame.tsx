// Shared frame of the Plan board: time axis, day boundaries, the plan divider and the live "now" / hover marks.
import { memo } from 'react';
import { localDate } from '../../../shared/format';
import { CHART } from '../../components/charts/chartTheme';
import { hourLabel } from '../lib/time';
import type { HoverDot } from './boardModel';
import type { BoardLayout, Linear } from './planLayout';
import type { AxisTick } from './planModel';

const EDGE = 18;
/** The "Now" label owns the start of the top strip (now is always within the first 15 min of the horizon). */
const NOW_LABEL_W = 124;

export interface FrameProps {
  layout: BoardLayout;
  x: Linear;
  width: number;
  ticks: readonly AxisTick[];
  days: readonly number[];
  utcOffset: number;
}

/** Tick labels every 3 h (midnight shows the weekday), day hairlines through every row, the plan divider. */
export const BoardFrame = memo(function BoardFrame({ layout, x, width, ticks, days, utcOffset }: FrameProps) {
  const { rows, plotBottom } = layout;
  const axisY = rows.axis.top;
  const splitY = Math.round(rows.split.top + rows.split.height / 2) + 0.5;
  return (
    <g aria-hidden>
      <line x1={0} x2={width} y1={splitY} y2={splitY} style={{ stroke: CHART.axis }} />
      {days.map((t) => {
        const dx = Math.round(x(t)) + 0.5;
        return (
          <g key={t}>
            <line x1={dx} x2={dx} y1={rows.pv.top} y2={plotBottom} style={{ stroke: CHART.ink2, strokeOpacity: 0.35, strokeDasharray: '2 3' }} />
            {dx > NOW_LABEL_W && (
              <text className="plan-note plan-note-ink" x={dx + 6} y={rows.top.top + 12}>
                {localDate(t, utcOffset)}
              </text>
            )}
          </g>
        );
      })}
      {ticks.map((tk) => {
        const tx = x(tk.t);
        const anchor = tx < EDGE ? 'start' : tx > width - EDGE ? 'end' : 'middle';
        return (
          <g key={tk.t}>
            <line x1={tx} x2={tx} y1={axisY} y2={axisY + 4} style={{ stroke: CHART.axis }} />
            <text className={tk.day ? 'plan-tick plan-tick-day' : 'plan-tick'} x={tx} y={axisY + 16} textAnchor={anchor}>
              {tk.label}
            </text>
          </g>
        );
      })}
      <line x1={0} x2={width} y1={axisY + 0.5} y2={axisY + 0.5} style={{ stroke: CHART.axis }} />
      <text className="plan-tick" x={0} y={axisY + 16} textAnchor="start" style={{ opacity: ticks[0] && x(ticks[0].t) < 64 ? 0 : 1 }}>
        {hourLabel(x.domain()[0] ?? 0, utcOffset)}
      </text>
    </g>
  );
});

export interface LiveMarksProps {
  layout: BoardLayout;
  width: number;
  nowX: number | null;
  nowLabel: string;
  hoverX: number | null;
  dots: readonly HoverDot[];
}

/** The "now" hairline with its label and, while hovering, one crosshair with a dot on every series. */
export function LiveMarks({ layout, width, nowX, nowLabel, hoverX, dots }: LiveMarksProps) {
  const { rows, plotBottom } = layout;
  const top = rows.pv.top;
  const nx = nowX === null ? null : Math.round(nowX) + 0.5;
  return (
    <g aria-hidden style={{ pointerEvents: 'none' }}>
      {nx !== null && nx >= 0 && nx <= width && (
        <g>
          <line x1={nx} x2={nx} y1={top - 4} y2={plotBottom} style={{ stroke: CHART.ink, strokeWidth: 1, strokeOpacity: 0.8 }} />
          <circle cx={nx} cy={top - 4} r={3} style={{ fill: CHART.ink }} />
          <text className="plan-note plan-note-ink" x={nx + 7} y={rows.top.top + 12}>
            Now <tspan className="plan-note-num">{nowLabel}</tspan>
          </text>
        </g>
      )}
      {hoverX !== null && (
        <g>
          <line x1={hoverX} x2={hoverX} y1={top - 4} y2={plotBottom} style={{ stroke: CHART.ink2, strokeWidth: 1 }} />
          {dots.map((d) => (
            <circle key={d.key} cx={hoverX} cy={d.y} r={4} style={{ fill: d.color, stroke: CHART.surface, strokeWidth: 2 }} />
          ))}
        </g>
      )}
    </g>
  );
}
