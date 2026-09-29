// Range totals as one ledger strip: solar, self-sufficiency, bought, sold, and what Lumen saved.
import clsx from 'clsx';
import { memo } from 'react';
import type { Currency } from '../../../shared/contract';
import { formatKwh, formatMoney, formatPercent } from '../../../shared/format';
import { Num } from '../../components/ui/Num';
import { Swatch } from '../../components/ui/legend';
import type { EnergyRange, RangeSummary } from './energyData';
import { EXPORT_FILL, GRID_HATCH_CSS } from './energyStyle';

interface Stat {
  key: string;
  label: string;
  value: string;
  note: string;
  swatch?: string;
  copper?: boolean;
}

function stats(s: RangeSummary, range: EnergyRange, currency: Currency): Stat[] {
  const per = range === '30d' ? 'a day' : 'a month';
  const n = Math.max(1, s.count);
  return [
    { key: 'pv', label: 'Solar produced', value: formatKwh(s.pv_kWh), note: `${formatKwh(s.pv_kWh / n)} ${per}`, swatch: 'var(--color-pv)' },
    { key: 'ss', label: 'Self-sufficiency', value: formatPercent(s.selfSufficiency_pct), note: 'of your use came from home' },
    { key: 'import', label: 'From the grid', value: formatKwh(s.import_kWh), note: `${formatKwh(s.import_kWh / n)} ${per}`, swatch: GRID_HATCH_CSS },
    { key: 'export', label: 'Sold to the grid', value: formatKwh(s.export_kWh), note: `${formatKwh(s.export_kWh / n)} ${per}`, swatch: EXPORT_FILL },
    { key: 'saved', label: 'Saved with Lumen', value: formatMoney(s.savings, currency), note: 'compared with the same home without Lumen', copper: true },
  ];
}

export interface EnergySummaryProps {
  summary: RangeSummary;
  range: EnergyRange;
  currency: Currency;
}

export const EnergySummary = memo(function EnergySummary({ summary, range, currency }: EnergySummaryProps) {
  return (
    <section className="lumen-card overflow-hidden" aria-label="Totals for the selected range" data-testid="energy-summary">
      <dl className="grid grid-cols-2 md:grid-cols-5">
        {stats(summary, range, currency).map((st, i) => (
          <div
            key={st.key}
            className={clsx(
              'relative min-w-0 px-5 py-4',
              i > 0 && 'md:border-l md:border-line',
              st.copper && 'bg-[color-mix(in_srgb,var(--color-copper)_6%,transparent)]',
            )}
            data-testid={`energy-stat-${st.key}`}
          >
            <dt className="flex items-center gap-1.5 text-small text-ink-2">
              {st.swatch && <Swatch color={st.swatch} />}
              {st.copper && <Swatch color="var(--color-copper)" shape="dot" />}
              {st.label}
            </dt>
            <dd className="mt-1.5">
              <Num
                value={st.value}
                className={clsx('text-[24px] leading-none font-medium tracking-[-0.01em] xl:text-[30px]', st.copper && 'text-copper')}
              />
              <div className="mt-2 text-caption text-ink-2">{st.note}</div>
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
});
