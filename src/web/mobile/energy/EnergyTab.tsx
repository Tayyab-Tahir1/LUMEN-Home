// Energy tab: 30-day / 12-month supply history and today's contribution, reusing S3's charts at phone width —
// they already lay themselves out from a measured container, so only the surrounding page is phone-specific.
import { useMemo, useState } from 'react';
import type { SimSlowState, SimSnapshot } from '../../../shared/contract';
import { Segmented, type SegmentOption } from '../../components/ui/controls';
import { Legend } from '../../components/ui/legend';
import { EnergySummary } from '../../desktop/energy/EnergySummary';
import { dayRows, monthRows, rangeCaption, summarizeRange, type EnergyRange } from '../../desktop/energy/energyData';
import { SUPPLY_LEGEND } from '../../desktop/energy/energyStyle';
import { roundTodayTotals } from '../../desktop/energy/sankeyLayout';
import { SupplyChart } from '../../desktop/energy/SupplyChart';
import { TodayFlowsCard } from '../../desktop/energy/TodayFlows';

const RANGES: readonly SegmentOption<EnergyRange>[] = [
  { value: '30d', label: '30 days' },
  { value: '12m', label: '12 months' },
];

export function EnergyTab({ snap, slow }: { snap: SimSnapshot; slow: SimSlowState }) {
  const [range, setRange] = useState<EnergyRange>('30d');
  const records = range === '30d' ? slow.days : slow.months;
  const rows = useMemo(() => (range === '30d' ? dayRows(slow.days) : monthRows(slow.months)), [range, slow.days, slow.months]);
  const summary = useMemo(() => summarizeRange(records), [records]);
  const span = rangeCaption(range, rows);
  const today = roundTodayTotals(snap.today);
  const imp = Math.round(snap.today.import_kWh * 10) / 10;
  const unit = range === '30d' ? 'day' : 'month';

  return (
    <div data-testid="tab-energy-content" className="flex flex-col gap-4">
      <div className="flex justify-end">
        <Segmented label="Range" value={range} options={RANGES} onChange={setRange} />
      </div>
      <EnergySummary summary={summary} range={range} currency={snap.currency} />
      <section className="lumen-card px-4 pt-3.5 pb-4" data-testid="mobile-energy-supply">
        <div className="lumen-eyebrow">
          {range === '30d' ? 'Last 30 days' : 'Last 12 months'} · {span}
        </div>
        <h3 className="mt-0.5 mb-2 text-h3 font-semibold">
          Where your energy came from, {unit} by {unit}
        </h3>
        <Legend items={SUPPLY_LEGEND} className="mb-3" />
        <SupplyChart rows={rows} currency={snap.currency} unit={unit} caption={`Supply by source per ${unit}, ${span}`} />
      </section>
      <TodayFlowsCard {...today} imp={imp} />
    </div>
  );
}
