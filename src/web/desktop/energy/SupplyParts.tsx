// Tooltip body and screen-reader table for the supply chart.
import type { Currency } from '../../../shared/contract';
import { formatDuration, formatKwh, formatMoney, formatPercent } from '../../../shared/format';
import { TooltipCard, type TooltipRow } from '../../components/charts/chartKit';
import { STACK_ORDER, type SupplyRow } from './energyData';
import { EXPORT_FILL, SUPPLY_LABEL, sourceSwatch } from './energyStyle';

export function SupplyTooltip({ row, currency }: { row: SupplyRow; currency: Currency }) {
  const rows: TooltipRow[] = [
    ...STACK_ORDER.map((s) => ({ key: s, label: SUPPLY_LABEL[s], value: formatKwh(row.supply[s]), color: sourceSwatch(s) })),
    { key: 'use', label: <span className="font-medium">Total use</span>, value: formatKwh(row.use_kWh) },
    { key: 'export', label: 'Sold to grid', value: formatKwh(row.export_kWh), color: EXPORT_FILL },
    { key: 'ss', label: 'Self-sufficiency', value: formatPercent(row.ss_pct) },
    ...(row.outage_h > 0 ? [{ key: 'outage', label: 'Grid outage', value: formatDuration(row.outage_h) }] : []),
  ];
  const footer =
    row.savings > 0 ? (
      <span>
        Lumen saved <span className="num font-mono text-ink">{formatMoney(row.savings, currency)}</span>
      </span>
    ) : undefined;
  return <TooltipCard title={row.title} rows={rows} footer={footer} />;
}

export function SupplyTable({ rows, caption }: { rows: readonly SupplyRow[]; caption: string }) {
  return (
    <table className="sr-only">
      <caption>{caption}</caption>
      <thead>
        <tr>
          <th scope="col">Period</th>
          {STACK_ORDER.map((s) => (
            <th key={s} scope="col">
              {SUPPLY_LABEL[s]}
            </th>
          ))}
          <th scope="col">Sold to grid</th>
          <th scope="col">Self-sufficiency</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.key}>
            <th scope="row">{r.title}</th>
            {STACK_ORDER.map((s) => (
              <td key={s}>{formatKwh(r.supply[s])}</td>
            ))}
            <td>{formatKwh(r.export_kWh)}</td>
            <td>{formatPercent(r.ss_pct)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
