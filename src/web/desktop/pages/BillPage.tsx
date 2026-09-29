import { BillBreakdown } from '../bill/BillBreakdown';
import { BillHero } from '../bill/BillHero';
import { BillHistory } from '../bill/BillHistory';
import { monthName } from '../bill/billMath';
import { PageHeader } from './PageHeader';
import type { PageProps } from './types';

export function BillPage({ snap, slow }: PageProps) {
  const { bill, months } = slow;
  return (
    <div className="flex flex-col gap-5" data-testid="page-bill">
      <PageHeader title="Bill" lede={`${monthName(bill.month)} so far, and where the month is heading.`} />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(320px,400px)]">
        <BillHero bill={bill} currency={snap.currency} />
        <BillBreakdown bill={bill} currency={snap.currency} />
      </div>
      <BillHistory months={months} currency={snap.currency} />
    </div>
  );
}
