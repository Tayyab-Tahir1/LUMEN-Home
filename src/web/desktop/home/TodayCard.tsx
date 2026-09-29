// Today so far: four KPIs and where the home's power came from (source contribution bar).
import { Info } from 'lucide-react';
import type { Currency, SimSnapshot, Source } from '../../../shared/contract';
import { formatKwh, formatMoney, formatPercent } from '../../../shared/format';
import { NODE_COLOR } from '../../app/flowLabels';
import { Card } from '../../components/ui/Card';
import { Num } from '../../components/ui/Num';
import { contribution, roundedPercents } from '../lib/contribution';
import { last24Compare } from './moneyCompare';

const ORDER: readonly Source[] = ['pv', 'battery', 'ev', 'grid'];
const LABEL: Record<Source, string> = { pv: 'Solar', battery: 'Battery', ev: 'Car', grid: 'Grid' };

/** The saving figure nets in whatever the battery and car hold at the end of the window, not just cash paid. */
const LAST_24H_HINT = 'Includes energy left in the battery and car.';

/** A negative cost means the house earned money reselling power — show a plain positive figure, never the warning colour. */
function costCell(cost: number, currency: Currency): { value: string; earned: boolean } {
  return cost < 0
    ? { value: `earned ${formatMoney(Math.abs(cost), currency)}`, earned: true }
    : { value: formatMoney(cost, currency), earned: false };
}

const TONE_CLASS: Record<'copper' | 'good', string> = {
  copper: 'text-[24px] font-medium text-[var(--color-copper)]',
  good: 'text-[24px] font-medium text-good',
};

function Kpi({ label, value, note, tone, hint }: { label: string; value: string; note?: string; tone?: 'copper' | 'good'; hint?: string }) {
  return (
    <div className="min-w-0">
      <div className="flex items-center gap-1 text-caption text-ink-2">
        {label}
        {hint && (
          <span title={hint} aria-label={hint} data-testid="last24-hint" className="inline-flex cursor-help text-ink-2/70">
            <Info size={12} strokeWidth={2} aria-hidden />
          </span>
        )}
      </div>
      <Num value={value} className={tone ? TONE_CLASS[tone] : 'text-[24px] font-medium'} />
      {note && <div className="truncate text-[11.5px] text-ink-2">{note}</div>}
    </div>
  );
}

export function TodayCard({ snap }: { snap: SimSnapshot }) {
  const t = snap.today;
  const compare = last24Compare(snap);
  const mix = contribution(t);
  const pct = roundedPercents(mix.share, ORDER);
  const shown = ORDER.filter((s) => mix.share[s] > 0.004);
  const cost = costCell(t.cost, snap.currency);
  return (
    <Card eyebrow="Today so far" data-testid="today-card">
      <div className="grid grid-cols-2 gap-x-4 gap-y-3">
        <Kpi label="Solar made" value={formatKwh(t.pv_kWh)} note={t.curtailed_kWh > 0.05 ? `${formatKwh(t.curtailed_kWh)} held back` : undefined} />
        <Kpi label="Self-sufficiency" value={formatPercent(t.selfSufficiency_pct)} note="of use from your own power" />
        <Kpi
          label="Cost"
          value={cost.value}
          note={`Bought ${formatKwh(t.import_kWh, { unit: false })} · sold ${formatKwh(t.export_kWh)}`}
          tone={cost.earned ? 'good' : undefined}
        />
        {compare && (
          <Kpi
            label={compare.label}
            value={compare.value}
            note={compare.note}
            tone={compare.earned ? 'good' : compare.saved ? 'copper' : undefined}
            hint={LAST_24H_HINT}
          />
        )}
      </div>
      <div className="mt-4 border-t border-line pt-3">
        <div className="mb-2 flex items-baseline justify-between text-caption text-ink-2">
          <span>Where your power came from</span>
          <span className="num font-mono">{formatKwh(mix.total_kWh)}</span>
        </div>
        <div className="flex h-3 gap-[2px] overflow-hidden rounded-full" role="img" aria-label={shown.map((s) => `${LABEL[s]} ${pct[s]} %`).join(', ')} data-testid="contribution-bar">
          {shown.map((s) => (
            <div key={s} style={{ flexGrow: mix.share[s], background: NODE_COLOR[s], transition: 'flex-grow 600ms var(--ease-out-expo)' }} title={`${LABEL[s]} ${formatKwh(mix.kWh[s])}`} />
          ))}
          {shown.length === 0 && <div className="flex-1 bg-surface-sunk" />}
        </div>
        <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-caption">
          {ORDER.map((s) => (
            <li key={s} className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-[2px]" style={{ background: NODE_COLOR[s] }} aria-hidden />
              <span className="text-ink-2">{LABEL[s]}</span>
              <span className="num font-mono">{pct[s]}%</span>
            </li>
          ))}
        </ul>
      </div>
    </Card>
  );
}
