// Bullet chart on one money axis: month to date (solid ink), the projected rest of the month (lighter),
// the likely range as a band, the "without Lumen" projection as a dashed marker and the saving as a copper span.
import { scaleLinear } from 'd3-scale';
import { useMemo } from 'react';
import type { Bill, Currency } from '../../../shared/contract';
import { formatMoney } from '../../../shared/format';
import { CHART } from '../../components/charts/chartTheme';
import { barPath } from '../energy/chartGeometry';
import { useElementWidth } from '../energy/useElementWidth';
import { bulletDomain } from './billMath';
import { BULLET_FILL } from './billStyle';

const H = 92;
const TRACK = { y: 31, h: 14 };
const BAND = { y: 24, h: 28 };
const MARK = { y0: 20, y1: 56 };
const SAVE_Y = 64;
const AXIS_Y = 86;
const GAP = 2;
const CHAR_W = 6.7;

interface Label {
  text: string;
  x: number;
  anchor: 'start' | 'end';
}

function placeLabels(soFar: string, base: string, xMtd: number, xBase: number, width: number): [Label | null, Label] {
  const wSoFar = soFar.length * CHAR_W;
  const wBase = base.length * CHAR_W;
  const baseLabel: Label = xBase - wBase >= 0 ? { text: base, x: xBase, anchor: 'end' } : { text: base, x: xBase + 6, anchor: 'start' };
  const soFarLabel: Label = xMtd - wSoFar >= 0 ? { text: soFar, x: xMtd, anchor: 'end' } : { text: soFar, x: 0, anchor: 'start' };
  const soFarRight = soFarLabel.anchor === 'end' ? soFarLabel.x : soFarLabel.x + wSoFar;
  const baseLeft = baseLabel.anchor === 'end' ? baseLabel.x - wBase : baseLabel.x;
  const baseRight = baseLabel.anchor === 'end' ? baseLabel.x : baseLabel.x + wBase;
  const clash = soFarRight + 12 > baseLeft && soFarLabel.x < baseRight;
  return [clash || soFarRight > width ? null : soFarLabel, baseLabel];
}

export function BillBullet({ bill, currency }: { bill: Bill; currency: Currency }) {
  const [ref, width] = useElementWidth<HTMLDivElement>();
  const g = useMemo(() => {
    if (width <= 0) return null;
    const x = scaleLinear().domain(bulletDomain(bill)).range([0, width]);
    const x0 = x(0);
    const xMtd = x(bill.mtd);
    const xProj = x(bill.projected);
    const xBase = x(bill.baselineProjected);
    const forward = xProj >= xMtd;
    const labels = placeLabels(
      `So far ${formatMoney(bill.mtd, currency)}`,
      `Without Lumen ${formatMoney(bill.baselineProjected, currency)}`,
      xMtd,
      xBase,
      width,
    );
    return {
      ticks: x.ticks(width < 420 ? 4 : 6).map((v) => ({ v, x: x(v) })),
      mtd: barPath(Math.min(x0, xMtd), TRACK.y, Math.abs(xMtd - x0), TRACK.h, 0, 'none'),
      rest: forward
        ? barPath(xMtd + GAP, TRACK.y, xProj - xMtd - GAP, TRACK.h, 4, 'right')
        : barPath(xProj, TRACK.y, xMtd - xProj - GAP, TRACK.h, 0, 'none'),
      band: { x: x(bill.projectedLow), w: Math.max(1, x(bill.projectedHigh) - x(bill.projectedLow)) },
      xProj,
      xBase,
      labels,
    };
  }, [bill, currency, width]);

  return (
    <div ref={ref} className="w-full" style={{ height: H }}>
      {g && (
        <svg width={width} height={H} className="block overflow-visible" aria-hidden>
          {g.ticks.map((t) => (
            <line key={t.v} x1={t.x} x2={t.x} y1={MARK.y0} y2={MARK.y1} style={{ stroke: CHART.grid }} />
          ))}
          <rect x={0} y={TRACK.y} width={width} height={TRACK.h} rx={3} style={{ fill: 'var(--color-surface-sunk)' }} />
          <rect x={g.band.x} y={BAND.y} width={g.band.w} height={BAND.h} rx={3} style={{ fill: BULLET_FILL.band }} />
          <g style={{ stroke: CHART.ink2, strokeWidth: 1.5, strokeOpacity: 0.7 }}>
            <line x1={g.band.x} x2={g.band.x} y1={BAND.y} y2={BAND.y + BAND.h} />
            <line x1={g.band.x + g.band.w} x2={g.band.x + g.band.w} y1={BAND.y} y2={BAND.y + BAND.h} />
          </g>
          <path d={g.rest} style={{ fill: BULLET_FILL.rest }} />
          <path d={g.mtd} style={{ fill: BULLET_FILL.mtd }} />
          <line
            x1={g.xBase}
            x2={g.xBase}
            y1={MARK.y0}
            y2={MARK.y1}
            style={{ stroke: CHART.ink2, strokeWidth: 2, strokeDasharray: '4 3' }}
          />
          {g.xBase > g.xProj + 6 && (
            <g style={{ stroke: 'var(--color-copper)', strokeWidth: 1.5 }}>
              <line x1={g.xProj} x2={g.xBase} y1={SAVE_Y} y2={SAVE_Y} />
              <line x1={g.xProj} x2={g.xProj} y1={SAVE_Y - 4} y2={SAVE_Y + 4} />
              <line x1={g.xBase} x2={g.xBase} y1={SAVE_Y - 4} y2={SAVE_Y + 4} />
            </g>
          )}
          {g.labels.map((l) =>
            l ? (
              <text key={l.text} x={l.x} y={13} textAnchor={l.anchor} style={{ fontSize: 12, fill: CHART.ink2 }}>
                {l.text}
              </text>
            ) : null,
          )}
          {g.ticks.map((t, i) => (
            <text
              key={`l${t.v}`}
              x={t.x}
              y={AXIS_Y}
              textAnchor={i === 0 && t.x < 12 ? 'start' : t.x > width - 16 ? 'end' : 'middle'}
              className="num"
              style={CHART.tick}
            >
              {formatMoney(t.v, currency, { decimals: 0 })}
            </text>
          ))}
        </svg>
      )}
    </div>
  );
}
