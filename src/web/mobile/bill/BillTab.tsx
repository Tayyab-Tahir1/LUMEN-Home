// Bill tab (its large title and month line come from the shell): this month's projection, savings vs without Lumen, and 12 months of history — direct reuse of S3's
// bill cards, which are already single-column and width-measured.
import type { SimSlowState, SimSnapshot } from '../../../shared/contract';
import { BillBreakdown } from '../../desktop/bill/BillBreakdown';
import { BillHero } from '../../desktop/bill/BillHero';
import { BillHistory } from '../../desktop/bill/BillHistory';

export function BillTab({ snap, slow }: { snap: SimSnapshot; slow: SimSlowState }) {
  const { bill, months } = slow;
  return (
    <div data-testid="tab-bill-content" className="flex flex-col gap-4">
      <BillHero bill={bill} currency={snap.currency} />
      <BillBreakdown bill={bill} currency={snap.currency} />
      <BillHistory months={months} currency={snap.currency} />
    </div>
  );
}
