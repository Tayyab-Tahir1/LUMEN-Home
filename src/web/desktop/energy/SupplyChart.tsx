// Supply by source per day or month (stacked columns, export below zero) with the self-sufficiency line as a
// separate small multiple on the same x axis. Plain SVG on d3 scales; memoised on the slow history.
import { memo, useId, useMemo, useState, type KeyboardEvent, type PointerEvent } from 'react';
import type { Currency } from '../../../shared/contract';
import { formatNumber } from '../../../shared/format';
import { ChartEmpty } from '../../components/charts/chartKit';
import { CHART } from '../../components/charts/chartTheme';
import { NODE_COLOR } from '../../app/flowLabels';
import { tooltipLeft } from './chartGeometry';
import type { SupplyRow } from './energyData';
import { ACTIVE_WASH, EXPORT_FILL, svgId } from './energyStyle';
import { SupplyTable, SupplyTooltip } from './SupplyParts';
import { SUPPLY_DIMS, supplyLayout, type BarShape, type SupplyLayout } from './supplyLayout';
import { useElementWidth } from './useElementWidth';

const TIP_W = 216;
const EMPTY_H = SUPPLY_DIMS.top + SUPPLY_DIMS.panel + SUPPLY_DIMS.gap + SUPPLY_DIMS.ss + SUPPLY_DIMS.axis;

export interface SupplyChartProps {
  rows: readonly SupplyRow[];
  currency: Currency;
  /** "day" or "month": used in the keyboard hint. */
  unit: string;
  caption: string;
}

function fillOf(b: BarShape, hatch: string): string {
  if (b.source === 'export') return EXPORT_FILL;
  if (b.source === 'grid') return `url(#${hatch})`;
  return NODE_COLOR[b.source];
}

function GridHatch({ id }: { id: string }) {
  return (
    <pattern id={id} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <rect width="5" height="5" style={{ fill: 'var(--color-grid)' }} />
      <line x1="0" y1="0" x2="0" y2="5" style={{ stroke: 'var(--color-surface)', strokeOpacity: 0.5, strokeWidth: 1.6 }} />
    </pattern>
  );
}

function Axes({ g }: { g: SupplyLayout }) {
  const tick = { ...CHART.tick };
  return (
    <g aria-hidden>
      <text x={g.plotLeft - 8} y={SUPPLY_DIMS.top - 10} textAnchor="end" className="num" style={tick}>
        kWh
      </text>
      {g.yTicks.map((t) => (
        <g key={`y${t.value}`}>
          {t.value !== 0 && (
            <line x1={g.plotLeft} x2={g.plotRight} y1={t.y} y2={t.y} style={{ stroke: CHART.grid, strokeWidth: 1 }} />
          )}
          <text x={g.plotLeft - 8} y={t.y} dy="0.32em" textAnchor="end" className="num" style={tick}>
            {formatNumber(Math.abs(t.value), g.tickDecimals)}
          </text>
        </g>
      ))}
      <text x={g.plotLeft} y={g.ssTop - 14} style={{ fontSize: 12, fontWeight: 500, fill: CHART.ink2 }}>
        Self-sufficiency
        <tspan style={{ fontWeight: 400 }}> · share of use covered at home</tspan>
      </text>
      {g.ssTicks.map((t) => (
        <g key={`s${t.value}`}>
          <line
            x1={g.plotLeft}
            x2={g.plotRight}
            y1={t.y}
            y2={t.y}
            style={{ stroke: t.value === 0 ? CHART.axis : CHART.grid, strokeWidth: 1 }}
          />
          <text x={g.plotLeft - 8} y={t.y} dy="0.32em" textAnchor="end" className="num" style={tick}>
            {t.value === 100 ? '100 %' : t.value}
          </text>
        </g>
      ))}
    </g>
  );
}

function XLabels({ g, rows }: { g: SupplyLayout; rows: readonly SupplyRow[] }) {
  return (
    <g aria-hidden>
      {rows.map((r, i) =>
        r.tick ? (
          <g key={r.key}>
            <line x1={g.cx[i]} x2={g.cx[i]} y1={g.ssBottom} y2={g.ssBottom + 4} style={{ stroke: CHART.axis }} />
            <text x={g.cx[i]} y={g.axisY} textAnchor="middle" className="num" style={CHART.tick}>
              {r.label}
            </text>
            {r.sub && (
              <text x={g.cx[i]} y={g.axisY + 14} textAnchor="middle" className="num" style={{ ...CHART.tick, fontSize: 10 }}>
                {r.sub}
              </text>
            )}
          </g>
        ) : null,
      )}
    </g>
  );
}

function Plot({ g, rows, hatch, active }: { g: SupplyLayout; rows: readonly SupplyRow[]; hatch: string; active: number | null }) {
  const a = active === null ? null : { x: g.cx[active]!, p: g.ssPoints[active] };
  return (
    <>
      {a && (
        <rect
          x={a.x - g.band / 2}
          y={SUPPLY_DIMS.top - 6}
          width={g.band}
          height={g.ssBottom - SUPPLY_DIMS.top + 10}
          rx={4}
          style={{ fill: ACTIVE_WASH }}
        />
      )}
      <Axes g={g} />
      <g>
        {g.bars.map((b) => (
          <path key={b.key} d={b.d} style={{ fill: fillOf(b, hatch) }} />
        ))}
      </g>
      <line
        x1={g.plotLeft}
        x2={g.plotRight}
        y1={g.zeroY}
        y2={g.zeroY}
        style={{ stroke: CHART.ink2, strokeOpacity: 0.55, strokeWidth: 1 }}
      />
      <path
        d={g.ssPath}
        style={{ fill: 'none', stroke: CHART.ink, strokeWidth: 2, strokeLinejoin: 'round', strokeLinecap: 'round' }}
      />
      {rows.length <= 12 &&
        g.ssPoints.map((p, i) => <circle key={rows[i]!.key} cx={p.x} cy={p.y} r={2.5} style={{ fill: CHART.ink }} />)}
      {a?.p && (
        <circle cx={a.p.x} cy={a.p.y} r={4.5} style={{ fill: CHART.ink, stroke: CHART.surface, strokeWidth: 2 }} />
      )}
      <XLabels g={g} rows={rows} />
    </>
  );
}

export const SupplyChart = memo(function SupplyChart({ rows, currency, unit, caption }: SupplyChartProps) {
  const [ref, width] = useElementWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);
  const hatch = svgId(useId(), 'grid-hatch');
  const g = useMemo(() => (width > 0 ? supplyLayout(rows, width) : null), [rows, width]);
  const current = active !== null && active < rows.length ? active : null;
  const row = current !== null ? rows[current] : undefined;

  const onMove = (e: PointerEvent<SVGSVGElement>): void => {
    if (!g) return;
    const box = e.currentTarget.getBoundingClientRect();
    setActive(g.indexAt(e.clientX - box.left));
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>): void => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const step = e.key === 'ArrowRight' ? 1 : -1;
    setActive((i) => Math.min(rows.length - 1, Math.max(0, (i ?? rows.length) + step)));
  };

  if (rows.length === 0) {
    return (
      <div ref={ref}>
        <ChartEmpty height={EMPTY_H}>History appears after the first full day.</ChartEmpty>
      </div>
    );
  }
  return (
    <div
      ref={ref}
      className="relative rounded-lg outline-offset-4"
      tabIndex={0}
      role="group"
      aria-label={`${caption}. Use the arrow keys to read each ${unit}.`}
      onKeyDown={onKey}
      onFocus={() => setActive((i) => i ?? rows.length - 1)}
      onBlur={() => setActive(null)}
      style={{ minHeight: g?.height ?? EMPTY_H }}
    >
      {g && (
        <svg
          width={g.width}
          height={g.height}
          className="block select-none"
          aria-hidden
          onPointerMove={onMove}
          onPointerLeave={() => setActive(null)}
        >
          <defs>
            <GridHatch id={hatch} />
          </defs>
          <Plot g={g} rows={rows} hatch={hatch} active={current} />
        </svg>
      )}
      {g && row && current !== null && (
        <div
          className="pointer-events-none absolute z-10"
          style={{ left: tooltipLeft(g.cx[current]!, TIP_W, g.width, g.band / 2 + 8), top: SUPPLY_DIMS.top, width: TIP_W }}
          role="status"
        >
          <SupplyTooltip row={row} currency={currency} />
        </div>
      )}
      <SupplyTable rows={rows} caption={caption} />
    </div>
  );
});
