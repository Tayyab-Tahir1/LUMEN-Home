// Last 12 monthly bills against what the same home would have paid without Lumen.
import { memo, useMemo, useState, type KeyboardEvent, type PointerEvent } from 'react';
import type { Currency, MonthRecord } from '../../../shared/contract';
import { formatKwh, formatMoney } from '../../../shared/format';
import { ChartEmpty, TooltipCard } from '../../components/charts/chartKit';
import { CHART } from '../../components/charts/chartTheme';
import { Card } from '../../components/ui/Card';
import { Legend } from '../../components/ui/legend';
import type { LegendItem } from '../../components/ui/legendData';
import { Num } from '../../components/ui/Num';
import { tooltipLeft } from '../energy/chartGeometry';
import { monthTitle } from '../energy/energyData';
import { ACTIVE_WASH } from '../energy/energyStyle';
import { useElementWidth } from '../energy/useElementWidth';
import { historyTotals } from './billMath';
import { HISTORY_DIMS, historyLayout, type HistoryLayout } from './historyLayout';

const BAR = 'var(--color-primary-ink, var(--color-primary))';
const SAVED_WASH = 'color-mix(in srgb, var(--color-copper) 24%, transparent)';
const TIP_W = 212;
const EMPTY_H = HISTORY_DIMS.top + HISTORY_DIMS.plot + HISTORY_DIMS.axis;

const LEGEND: readonly LegendItem[] = [
  { key: 'bill', label: 'Your bill', color: BAR },
  { key: 'base', label: 'Without Lumen', color: 'var(--color-ink-2)', shape: 'dash' },
  { key: 'saved', label: 'Saved', color: SAVED_WASH },
];

function MonthTip({ m, currency }: { m: MonthRecord; currency: Currency }) {
  const money = (v: number): string => formatMoney(v, currency);
  return (
    <TooltipCard
      title={monthTitle(m.month)}
      rows={[
        { key: 'bill', label: 'Bill', value: money(m.bill), color: BAR },
        { key: 'base', label: 'Without Lumen', value: money(m.baselineBill), color: 'var(--color-ink-2)', shape: 'dash' },
        { key: 'saved', label: 'Saved', value: money(m.savings), color: SAVED_WASH },
        { key: 'imp', label: 'Imported', value: formatKwh(m.import_kWh) },
        { key: 'exp', label: 'Exported', value: formatKwh(m.export_kWh) },
      ]}
    />
  );
}

function Plot({ g, active, currency }: { g: HistoryLayout; active: number | null; currency: Currency }) {
  const a = active === null ? null : g.columns[active];
  return (
    <>
      {a && (
        <rect x={a.cx - g.band / 2} y={HISTORY_DIMS.top - 6} width={g.band} height={HISTORY_DIMS.plot + 12} rx={4} style={{ fill: ACTIVE_WASH }} />
      )}
      <g aria-hidden>
        {g.yTicks.map((t) => (
          <g key={t.value}>
            {t.value !== 0 && <line x1={g.plotLeft} x2={g.plotRight} y1={t.y} y2={t.y} style={{ stroke: CHART.grid }} />}
            <text x={g.plotLeft - 8} y={t.y} dy="0.32em" textAnchor="end" className="num" style={CHART.tick}>
              {formatMoney(t.value, currency, { decimals: 0 })}
            </text>
          </g>
        ))}
      </g>
      {g.columns.map((c) => (
        <g key={c.key}>
          {c.wash && <rect x={c.barX} y={c.wash.y} width={c.barW} height={c.wash.h} style={{ fill: SAVED_WASH }} />}
          <path d={c.bar} style={{ fill: BAR }} />
          <line
            x1={c.barX - HISTORY_DIMS.tickOver}
            x2={c.barX + c.barW + HISTORY_DIMS.tickOver}
            y1={c.baseY}
            y2={c.baseY}
            style={{ stroke: CHART.ink2, strokeWidth: 2, strokeDasharray: '4 3' }}
          />
          <text x={c.cx} y={g.axisY} textAnchor="middle" className="num" style={CHART.tick}>
            {c.label}
          </text>
          {c.sub && (
            <text x={c.cx} y={g.axisY + 14} textAnchor="middle" className="num" style={{ ...CHART.tick, fontSize: 10 }}>
              {c.sub}
            </text>
          )}
        </g>
      ))}
      <line x1={g.plotLeft} x2={g.plotRight} y1={g.zeroY} y2={g.zeroY} style={{ stroke: CHART.ink2, strokeOpacity: 0.55 }} />
    </>
  );
}

export interface BillHistoryProps {
  months: readonly MonthRecord[];
  currency: Currency;
}

export const BillHistory = memo(function BillHistory({ months, currency }: BillHistoryProps) {
  const [ref, width] = useElementWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);
  const g = useMemo(() => (width > 0 ? historyLayout(months, width) : null), [months, width]);
  const totals = useMemo(() => historyTotals(months), [months]);
  const current = active !== null && active < months.length ? active : null;
  const m = current !== null ? months[current] : undefined;
  const money = (v: number): string => formatMoney(v, currency);

  const onMove = (e: PointerEvent<SVGSVGElement>): void => {
    if (!g) return;
    setActive(g.indexAt(e.clientX - e.currentTarget.getBoundingClientRect().left));
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>): void => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const step = e.key === 'ArrowRight' ? 1 : -1;
    setActive((i) => Math.min(months.length - 1, Math.max(0, (i ?? months.length) + step)));
  };

  return (
    <Card eyebrow="Last 12 months" title="Monthly bills" data-testid="bill-history">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
        <Legend items={LEGEND} />
        <div className="flex items-baseline gap-5 text-small text-ink-2">
          <span>
            Paid <Num value={money(totals.billed)} className="text-ink" /> · without Lumen{' '}
            <Num value={money(totals.baseline)} className="text-ink" />
          </span>
          <span className="flex items-baseline gap-2">
            Saved
            <Num value={money(totals.saved)} className="text-h2 font-medium text-copper" data-testid="bill-saved-12m" />
          </span>
        </div>
      </div>
      <div
        ref={ref}
        className="relative rounded-lg outline-offset-4"
        tabIndex={months.length > 0 ? 0 : -1}
        role="group"
        aria-label="Monthly bills for the last 12 months. Use the arrow keys to read each month."
        onKeyDown={onKey}
        onFocus={() => setActive((i) => i ?? months.length - 1)}
        onBlur={() => setActive(null)}
        style={{ minHeight: EMPTY_H }}
      >
        {months.length === 0 && <ChartEmpty height={EMPTY_H}>Monthly bills appear after the first month.</ChartEmpty>}
        {g && months.length > 0 && (
          <svg width={g.width} height={g.height} className="block select-none" aria-hidden onPointerMove={onMove} onPointerLeave={() => setActive(null)}>
            <Plot g={g} active={current} currency={currency} />
          </svg>
        )}
        {g && m && current !== null && (
          <div
            className="pointer-events-none absolute z-10"
            style={{ left: tooltipLeft(g.columns[current]!.cx, TIP_W, g.width, g.band / 2 + 4), top: 0, width: TIP_W }}
            role="status"
          >
            <MonthTip m={m} currency={currency} />
          </div>
        )}
        <table className="sr-only">
          <caption>Monthly bills, last 12 months</caption>
          <thead>
            <tr>
              <th scope="col">Month</th>
              <th scope="col">Bill</th>
              <th scope="col">Without Lumen</th>
              <th scope="col">Saved</th>
            </tr>
          </thead>
          <tbody>
            {months.map((r) => (
              <tr key={r.month}>
                <th scope="row">{monthTitle(r.month)}</th>
                <td>{money(r.bill)}</td>
                <td>{money(r.baselineBill)}</td>
                <td>{money(r.savings)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
});
