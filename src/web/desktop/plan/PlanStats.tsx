// Stat row: what the next 36 h cost with the plan, without Lumen, and the difference.
import clsx from 'clsx';
import { memo, type ReactNode } from 'react';
import type { Currency, Plan, Strategy } from '../../../shared/contract';
import { formatMoney, formatPercent, localClock } from '../../../shared/format';
import { Num } from '../../components/ui/Num';
import { savings } from './planModel';

function Stat({ label, children, sub, className }: { label: ReactNode; children: ReactNode; sub?: ReactNode; className?: string }) {
  return (
    <div className={clsx('flex min-w-0 flex-col gap-1.5 px-6 first:pl-0', className)}>
      <div className="lumen-eyebrow">{label}</div>
      {children}
      <div className="min-h-[18px] text-caption text-ink-2">{sub}</div>
    </div>
  );
}

function Bar({ label, from, to, baseline }: { label: string; from: number; to: number; baseline?: boolean }) {
  return (
    <div className="grid grid-cols-[92px_minmax(0,1fr)] items-center gap-2">
      <span className={clsx('text-caption', baseline ? 'text-ink-2' : 'font-medium text-ink')}>{label}</span>
      <div className="relative h-2.5">
        <div
          className={clsx('absolute inset-y-0 rounded-full', baseline ? 'border-[1.5px] border-dashed border-ink-2' : 'bg-ink')}
          style={{ left: `${Math.min(from, to)}%`, width: `${Math.max(2, Math.abs(to - from))}%` }}
        />
      </div>
    </div>
  );
}

/**
 * Plan against the baseline on one scale: solid ink = plan, dashed Text Secondary = without Lumen (brand §7).
 * Bars grow from zero, so a plan that earns money extends to the left of the zero line — which needs its own
 * "€0" label there (M3), not just an unlabelled tick, or a reader can mistake the zero line for one of the bars.
 */
function CostBars({ cost, baseline, currency }: { cost: number; baseline: number; currency: Currency }) {
  const lo = Math.min(0, cost, baseline);
  const hi = Math.max(0, cost, baseline);
  if (!(hi - lo > 0)) return null;
  const at = (v: number): number => ((v - lo) / (hi - lo)) * 100;
  const zero = at(0);
  const zeroLeft = `calc(100px + (100% - 100px) * ${zero / 100})`;
  return (
    <div className="relative mt-2 flex flex-col gap-1.5" data-testid="plan-cost-bars" aria-hidden>
      <Bar label="Plan" from={zero} to={at(cost)} />
      <Bar label="Without Lumen" from={zero} to={at(baseline)} baseline />
      {lo < 0 && (
        <>
          <span className="pointer-events-none absolute inset-y-[-3px] w-px bg-ink-2" style={{ left: zeroLeft }} />
          <span
            className="pointer-events-none absolute -top-[15px] -translate-x-1/2 text-[10px] leading-none font-medium text-ink-2"
            data-testid="plan-cost-bars-zero"
            style={{ left: zeroLeft }}
          >
            {formatMoney(0, currency)}
          </span>
        </>
      )}
    </div>
  );
}

function savingNote(cost: number, share: number | null): string | undefined {
  if (cost < 0) return 'The plan earns more from selling than it spends';
  if (share === null || share > 1) return undefined;
  return `${formatPercent(share * 100)} less than without Lumen`;
}

export interface PlanStatsProps {
  plan: Plan;
  strategy: Strategy;
  currency: Currency;
  utcOffset: number;
}

function solveText(ms: number): string {
  return ms < 1 ? 'under 1 ms' : `${Math.round(ms)} ms`;
}

export const PlanStats = memo(function PlanStats({ plan, strategy, currency, utcOffset }: PlanStatsProps) {
  const { amount, share } = savings(plan.cost, plan.baselineCost);
  const saves = amount >= 0.005;
  const extraText = strategy === 'backup' ? 'The price of a full battery, ready for an outage.' : 'More than without Lumen.';
  return (
    <section className="lumen-card px-6 pt-5 pb-4" aria-label="Plan cost" data-testid="plan-stats">
      <div className="grid grid-cols-[repeat(3,minmax(0,1fr))_minmax(0,1.1fr)] items-start divide-x divide-line">
        <Stat label="Plan cost, next 36 h" sub="Import minus export, at forecast prices">
          <Num value={formatMoney(plan.cost, currency)} className="text-[40px] leading-none font-medium" />
        </Stat>
        <Stat label="Without Lumen" sub="Same home, same weather, no plan">
          <Num value={formatMoney(plan.baselineCost, currency)} className="text-[40px] leading-none font-normal text-ink-2" />
        </Stat>
        {saves ? (
          <Stat
            label="You save"
            sub={savingNote(plan.cost, share)}
          >
            <Num value={formatMoney(amount, currency)} className="text-[40px] leading-none font-medium text-copper" />
          </Stat>
        ) : (
          <Stat label="Costs extra" sub={extraText}>
            <Num value={formatMoney(-amount, currency)} className="text-[40px] leading-none font-medium" />
          </Stat>
        )}
        <div className="flex h-full flex-col gap-1.5 pl-6">
          <div className="lumen-eyebrow">Cost compared</div>
          <CostBars cost={plan.cost} baseline={plan.baselineCost} currency={currency} />
          <p className="mt-auto text-caption text-ink-2" data-testid="plan-solve">
            Plan recalculated at <span className="num font-mono text-ink">{localClock(plan.computed_ms, utcOffset)}</span> in{' '}
            <span className="num font-mono text-ink">{solveText(plan.solve_ms)}</span>
          </p>
        </div>
      </div>
    </section>
  );
});
