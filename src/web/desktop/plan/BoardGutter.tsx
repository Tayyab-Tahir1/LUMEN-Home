// Left gutter of the Plan board: row names, units and y-axis ticks, aligned to the SVG rows.
import { memo, type ReactNode } from 'react';
import { formatNumber } from '../../../shared/format';
import type { BoardLayout, BoardScales, Linear, Row } from './planLayout';
import { tickDecimals } from './planModel';

function RowLabel({ row, title, unit, center }: { row: Row; title: ReactNode; unit?: string; center?: boolean }) {
  return (
    <div
      className="absolute left-0 pr-12"
      style={center ? { top: row.top, height: row.height, display: 'flex', alignItems: 'center' } : { top: row.top - 2 }}
    >
      <div>
        <div className="text-small leading-tight font-semibold text-ink">{title}</div>
        {unit && <div className="mt-0.5 text-caption leading-tight text-ink-2">{unit}</div>}
      </div>
    </div>
  );
}

function Ticks({ row, ticks, y, decimals, suffix = '' }: { row: Row; ticks: readonly number[]; y: Linear; decimals: number; suffix?: string }) {
  return (
    <>
      {ticks.map((v) => (
        <span key={v} className="plan-gutter-tick" style={{ top: row.top + y(v) - 7 }} aria-hidden>
          {formatNumber(v, decimals)}
          {suffix}
        </span>
      ))}
    </>
  );
}

function Eyebrow({ top, children }: { top: number; children: ReactNode }) {
  return (
    <div className="lumen-eyebrow absolute left-0" style={{ top }}>
      {children}
    </div>
  );
}

export interface BoardGutterProps {
  layout: BoardLayout;
  scales: BoardScales;
  width: number;
}

export const BoardGutter = memo(function BoardGutter({ layout, scales, width }: BoardGutterProps) {
  const { rows } = layout;
  const kwDecimals = tickDecimals(scales.kwTicks);
  return (
    <div className="absolute top-0 left-0" style={{ width, height: layout.height }}>
      <Eyebrow top={rows.top.top + 1}>Forecast</Eyebrow>
      <RowLabel row={rows.pv} title="Solar" unit="kW" />
      <Ticks row={rows.pv} ticks={scales.kwTicks} y={scales.yPv} decimals={kwDecimals} />
      <RowLabel row={rows.load} title="Home use" unit="kW" />
      <Ticks row={rows.load} ticks={scales.kwTicks} y={scales.yLoad} decimals={kwDecimals} />
      <RowLabel row={rows.price} title="Price" unit={scales.price.unit} />
      <Ticks row={rows.price} ticks={scales.priceTicks} y={scales.yPrice} decimals={tickDecimals(scales.priceTicks)} />
      <Eyebrow top={rows.split.top + rows.split.height / 2 - 7}>Lumen&rsquo;s plan</Eyebrow>
      <RowLabel row={rows.batt} title="Battery" center />
      <RowLabel row={rows.ev} title="Car" center />
      <RowLabel row={rows.soc} title="Charge level" unit="%" />
      <Ticks row={rows.soc} ticks={scales.socTicks} y={scales.ySoc} decimals={0} />
    </div>
  );
});
