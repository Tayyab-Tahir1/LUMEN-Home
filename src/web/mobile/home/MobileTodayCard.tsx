// Today so far, phone-native: a 2×2 grid of KPI tiles with icons, then one "where power came from" bar.
import type { ComponentType } from 'react';
import type { Currency, SimSnapshot, Source } from '../../../shared/contract';
import { formatKwh, formatMoney, formatPercent } from '../../../shared/format';
import { NODE_COLOR } from '../../app/flowLabels';
import { last24Compare } from '../../desktop/home/moneyCompare';
import { contribution, roundedPercents } from '../../desktop/lib/contribution';
import { MCard } from '../cards/MCard';
import { IconHouse, IconReceipt, IconSparkle, IconSun } from '../icons';
import type { DuoIconProps } from '../icons';

const ORDER: readonly Source[] = ['pv', 'battery', 'ev', 'grid'];
const LABEL: Record<Source, string> = { pv: 'Solar', battery: 'Battery', ev: 'Car', grid: 'Grid' };

interface KpiProps {
  Icon: ComponentType<DuoIconProps>;
  color: string;
  label: string;
  value: string;
  note?: string;
  tone?: 'good' | 'copper';
}

function Kpi({ Icon, color, label, value, note, tone }: KpiProps) {
  const valueColor = tone === 'good' ? 'var(--color-good)' : tone === 'copper' ? 'var(--color-copper)' : undefined;
  return (
    <div className="m-kpi">
      <div className="flex items-center gap-1.5 text-[12.5px] font-medium text-ink-2">
        <Icon size={18} color={color} />
        {label}
      </div>
      <div className="num mt-1.5 truncate font-mono text-[21px] leading-none font-semibold tracking-[-0.02em]" style={{ color: valueColor }}>
        {value}
      </div>
      {note && <div className="mt-1 line-clamp-2 text-[11.5px] leading-snug text-ink-2">{note}</div>}
    </div>
  );
}

function costValue(cost: number, currency: Currency): { value: string; earned: boolean } {
  return cost < 0 ? { value: `+${formatMoney(Math.abs(cost), currency)}`, earned: true } : { value: formatMoney(cost, currency), earned: false };
}

export function MobileTodayCard({ snap }: { snap: SimSnapshot }) {
  const t = snap.today;
  const compare = last24Compare(snap);
  const mix = contribution(t);
  const pct = roundedPercents(mix.share, ORDER);
  const shown = ORDER.filter((s) => mix.share[s] > 0.004);
  const cost = costValue(t.cost, snap.currency);
  return (
    <MCard eyebrow="Today so far" icon={<IconSun size={22} color="var(--color-pv)" />} accent="var(--color-pv)" data-testid="today-card">
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Kpi Icon={IconSun} color="var(--color-pv)" label="Solar made" value={formatKwh(t.pv_kWh)} note={t.curtailed_kWh > 0.05 ? `${formatKwh(t.curtailed_kWh)} held back` : undefined} />
        <Kpi Icon={IconHouse} color="var(--color-home)" label="Own power" value={formatPercent(t.selfSufficiency_pct)} note="of what the home used" />
        <Kpi
          Icon={IconReceipt}
          color="var(--color-primary-ink)"
          label={cost.earned ? 'Earned' : 'Cost'}
          value={cost.value}
          note={`Bought ${formatKwh(t.import_kWh, { unit: false })} · sold ${formatKwh(t.export_kWh)}`}
          tone={cost.earned ? 'good' : undefined}
        />
        {compare && (
          <Kpi
            Icon={IconSparkle}
            color="var(--color-copper)"
            label={compare.label}
            value={compare.value}
            note={compare.note}
            tone={compare.earned ? 'good' : compare.saved ? 'copper' : undefined}
          />
        )}
      </div>
      <div className="mt-4">
        <div className="mb-2 flex items-baseline justify-between text-[12.5px] text-ink-2">
          <span>Where your power came from</span>
          <span className="num font-mono">{formatKwh(mix.total_kWh)}</span>
        </div>
        <div
          className="flex h-3.5 gap-[3px] overflow-hidden rounded-full"
          role="img"
          aria-label={shown.map((s) => `${LABEL[s]} ${pct[s]} %`).join(', ')}
          data-testid="contribution-bar"
        >
          {shown.map((s) => (
            <div key={s} style={{ flexGrow: mix.share[s], background: NODE_COLOR[s], transition: 'flex-grow 600ms var(--ease-out-expo)' }} />
          ))}
          {shown.length === 0 && <div className="flex-1 bg-surface-sunk" />}
        </div>
        <ul className="mt-2.5 grid grid-cols-4 gap-1 text-[12px]">
          {ORDER.map((s) => (
            <li key={s} className="flex min-w-0 flex-col">
              <span className="flex items-center gap-1 text-ink-2">
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: NODE_COLOR[s] }} aria-hidden />
                {LABEL[s]}
              </span>
              <span className="num font-mono text-[13px] font-medium">{pct[s]}%</span>
            </li>
          ))}
        </ul>
      </div>
    </MCard>
  );
}
