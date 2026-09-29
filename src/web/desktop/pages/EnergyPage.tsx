import { useMemo, useState } from 'react';
import { Card } from '../../components/ui/Card';
import { Segmented, type SegmentOption } from '../../components/ui/controls';
import { Legend } from '../../components/ui/legend';
import { EnergySummary } from '../energy/EnergySummary';
import { dayRows, monthRows, rangeCaption, summarizeRange, type EnergyRange } from '../energy/energyData';
import { SUPPLY_LEGEND } from '../energy/energyStyle';
import { roundTodayTotals } from '../energy/sankeyLayout';
import { SupplyChart } from '../energy/SupplyChart';
import { TodayFlowsCard } from '../energy/TodayFlows';
import { PageHeader } from './PageHeader';
import type { PageProps } from './types';

const RANGES: readonly SegmentOption<EnergyRange>[] = [
  { value: '30d', label: '30 days' },
  { value: '12m', label: '12 months' },
];

export function EnergyPage({ snap, slow }: PageProps) {
  const [range, setRange] = useState<EnergyRange>('30d');
  const records = range === '30d' ? slow.days : slow.months;
  const rows = useMemo(() => (range === '30d' ? dayRows(slow.days) : monthRows(slow.months)), [range, slow.days, slow.months]);
  const summary = useMemo(() => summarizeRange(records), [records]);
  const span = rangeCaption(range, rows);
  const today = roundTodayTotals(snap.today);
  const imp = Math.round(snap.today.import_kWh * 10) / 10;
  const unit = range === '30d' ? 'day' : 'month';

  return (
    <div className="flex flex-col gap-5" data-testid="page-energy">
      <PageHeader
        title="Energy"
        lede="Where your power came from, and where it went."
        actions={<Segmented label="Range" value={range} options={RANGES} onChange={setRange} />}
      />
      <EnergySummary summary={summary} range={range} currency={snap.currency} />
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(360px,420px)]">
        <Card
          eyebrow={`${range === '30d' ? 'Last 30 days' : 'Last 12 months'} · ${span}`}
          title={`Where your energy came from, ${unit} by ${unit}`}
          data-testid="energy-supply"
        >
          <Legend items={SUPPLY_LEGEND} className="mb-3" />
          <SupplyChart
            rows={rows}
            currency={snap.currency}
            unit={unit}
            caption={`Supply by source per ${unit}, ${span}`}
          />
        </Card>
        <TodayFlowsCard {...today} imp={imp} />
      </div>
    </div>
  );
}
