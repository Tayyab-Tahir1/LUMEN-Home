// The month's projected bill: hero number, likely range, month to date, day progress, the saving, and the bullet.
import clsx from 'clsx';
import { memo } from 'react';
import type { Bill, Currency } from '../../../shared/contract';
import { formatMoney } from '../../../shared/format';
import { Card } from '../../components/ui/Card';
import { Legend } from '../../components/ui/legend';
import type { LegendItem } from '../../components/ui/legendData';
import { Num } from '../../components/ui/Num';
import { BillBullet } from './BillBullet';
import { dayStrip, monthName } from './billMath';
import { BULLET_FILL } from './billStyle';

const LEGEND: readonly LegendItem[] = [
  { key: 'mtd', label: 'So far', color: BULLET_FILL.mtd },
  { key: 'rest', label: 'Rest of the month', color: BULLET_FILL.rest },
  { key: 'range', label: 'Likely range', color: BULLET_FILL.bandSwatch },
  { key: 'base', label: 'Without Lumen', color: 'var(--color-ink-2)', shape: 'dash' },
  { key: 'saved', label: 'Saved with Lumen', color: 'var(--color-copper)', shape: 'line' },
];

function DayStrip({ day, days }: { day: number; days: number }) {
  return (
    <div className="flex gap-[2px]" aria-hidden>
      {dayStrip(day, days).map((s, i) => (
        <span
          key={i}
          className={clsx(
            'h-2 flex-1 rounded-[2px]',
            s === 'done' && 'bg-ink',
            s === 'today' && 'bg-[color-mix(in_srgb,var(--color-ink)_40%,transparent)]',
            s === 'ahead' && 'bg-surface-sunk',
          )}
        />
      ))}
    </div>
  );
}

export interface BillHeroProps {
  bill: Bill;
  currency: Currency;
}

export const BillHero = memo(function BillHero({ bill, currency }: BillHeroProps) {
  const month = monthName(bill.month);
  const money = (v: number): string => formatMoney(v, currency);
  const left = Math.max(0, bill.days - bill.dayOfMonth);
  return (
    <Card eyebrow={`${month} bill`} className="flex h-full flex-col" bodyClassName="flex flex-1 flex-col" data-testid="bill-hero">
      <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-5">
        <div className="min-w-0">
          <div className="text-small text-ink-2">Projected for the whole month</div>
          <Num value={money(bill.projected)} className="mt-2 block text-hero font-medium tracking-[-0.03em]" data-testid="bill-projected" />
          <div className="mt-3 text-small text-ink-2">
            Likely between <Num value={money(bill.projectedLow)} className="text-ink" /> and{' '}
            <Num value={money(bill.projectedHigh)} className="text-ink" />
          </div>
          <p className="mt-4 flex flex-wrap items-baseline gap-x-2 text-body" data-testid="bill-saving">
            <Num value={money(bill.savingsProjected)} className="text-h2 font-medium text-copper" />
            <span>less than without Lumen this month.</span>
          </p>
        </div>
        <dl className="grid w-[248px] shrink-0 gap-4">
          <div>
            <dt className="text-small text-ink-2">Month to date</dt>
            <dd className="mt-1 text-h2">
              <Num value={money(bill.mtd)} className="font-medium" />
            </dd>
          </div>
          <div>
            <dt className="flex items-baseline justify-between text-small text-ink-2">
              <span>
                Day <span className="num font-mono text-ink">{bill.dayOfMonth}</span> of{' '}
                <span className="num font-mono">{bill.days}</span>
              </span>
              <span>{left === 1 ? '1 day to go' : `${left} days to go`}</span>
            </dt>
            <dd className="mt-2">
              <DayStrip day={bill.dayOfMonth} days={bill.days} />
            </dd>
          </div>
        </dl>
      </div>
      <div className="mt-auto pt-5">
        <BillBullet bill={bill} currency={currency} />
        <Legend items={LEGEND} className="mt-2" />
      </div>
    </Card>
  );
});
