// Month-to-date ledger: energy bought + fixed fees − export credit = month to date, right-aligned mono figures.
import clsx from 'clsx';
import { memo, type ReactNode } from 'react';
import type { Bill, Currency } from '../../../shared/contract';
import { formatKwh, formatMoney, formatPrice } from '../../../shared/format';
import { Card } from '../../components/ui/Card';
import { Swatch } from '../../components/ui/legend';
import { Num } from '../../components/ui/Num';
import { billBreakdown, monthName } from './billMath';

function Line({ label, note, value, strong, testId }: { label: ReactNode; note?: ReactNode; value: string; strong?: boolean; testId?: string }) {
  return (
    <div className={clsx('flex items-baseline gap-4 py-2.5', strong && 'pt-3')} data-testid={testId}>
      <dt className="min-w-0 flex-1">
        <div className={clsx(strong ? 'text-body font-semibold' : 'text-body')}>{label}</div>
        {note && <div className="mt-0.5 text-caption text-ink-2">{note}</div>}
      </dt>
      <dd className={clsx('shrink-0 text-right', strong ? 'text-h2' : 'text-body')}>
        <Num value={value} className={strong ? 'font-medium' : undefined} />
      </dd>
    </div>
  );
}

export interface BillBreakdownProps {
  bill: Bill;
  currency: Currency;
}

export const BillBreakdown = memo(function BillBreakdown({ bill, currency }: BillBreakdownProps) {
  const b = billBreakdown(bill);
  const money = (v: number): string => formatMoney(v, currency);
  const priceNote =
    b.avgImportPrice !== null ? ` at ${formatPrice(b.avgImportPrice, currency)} on average` : '';
  return (
    <Card eyebrow={`${monthName(bill.month)} so far`} title="What the bill is made of" className="h-full" data-testid="bill-breakdown">
      <dl>
        <div className="divide-y divide-line">
          <Line label="Energy bought" note={`${formatKwh(bill.import_kWh)} from the grid${priceNote}`} value={money(b.energy)} testId="bill-line-energy" />
          <Line
            label="Fixed fees"
            note={`${money(bill.fixed)} a month, ${bill.dayOfMonth} of ${bill.days} days`}
            value={money(b.fixed)}
            testId="bill-line-fixed"
          />
          <Line label="Export credit" note={`${formatKwh(bill.export_kWh)} sold to the grid`} value={money(-b.exportCredit)} testId="bill-line-export" />
        </div>
        <div className="border-t-2 border-ink">
          <Line label="Month to date" value={money(b.mtd)} strong testId="bill-line-mtd" />
        </div>
      </dl>
      <div className="mt-3 space-y-2 rounded-xl bg-surface-sunk px-3.5 py-3 text-small">
        <div className="flex items-center gap-2">
          <Swatch color="var(--color-ink-2)" shape="dash" />
          <span className="flex-1 text-ink-2">Without Lumen, so far</span>
          <Num value={money(b.baselineMtd)} />
        </div>
        <div className="flex items-center gap-2">
          <Swatch color="var(--color-copper)" shape="line" />
          <span className="flex-1 text-ink-2">Saved so far</span>
          <Num value={money(b.savedSoFar)} className="font-medium" />
        </div>
      </div>
    </Card>
  );
});
