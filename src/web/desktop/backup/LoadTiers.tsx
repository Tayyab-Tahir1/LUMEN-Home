// Load tiers: Critical / Essential / Comfort columns with live draw, status, outage marker and per-appliance override.
import clsx from 'clsx';
import { PowerOff, ShieldCheck } from 'lucide-react';
import type { ApplianceState, Settings, Tier } from '../../../shared/contract';
import { formatKw } from '../../../shared/format';
import { Card } from '../../components/ui/Card';
import { Segmented } from '../../components/ui/controls';
import { ApplianceIcon } from '../../components/ui/icons';
import { StatusChip, TierChip } from '../../components/ui/legend';
import { Num } from '../../components/ui/Num';
import { useCommand } from '../../components/ui/useCommand';
import { StatusLine } from './bits';
import { OVERRIDE_OPTIONS, overrideOf, overrideToast, shedMarker, TIER_NOTE, TIER_ORDER, type Override } from './overrides';
import { useHeldValue } from './useHeldValue';

export interface LoadTiersProps {
  appliances: readonly ApplianceState[];
  shedIds: readonly string[];
  overrides: Settings['overrides'];
  island: boolean;
}

interface RowProps {
  a: ApplianceState;
  override: Override;
  willShed: boolean;
  island: boolean;
}

function ApplianceRow({ a, override, willShed, island }: RowProps) {
  const { run, pending } = useCommand();
  const held = useHeldValue<Override>(override);
  const choose = (o: Override): void => {
    if (o === held.shown) return;
    const token = held.hold(o);
    void run({ type: 'setAppliance', id: a.id, override: o }, overrideToast(a.name, o)).then((ok) => held.release(token, ok));
  };
  const drawing = a.kW >= 0.05;
  return (
    <li className="grid grid-cols-[22px_minmax(0,1fr)_auto] items-center gap-x-2.5 gap-y-1.5 py-2.5" data-testid={`tier-row-${a.id}`}>
      <span className={clsx('grid place-items-center', drawing ? 'text-ink' : 'text-ink-2')}>
        <ApplianceIcon name={a.icon} size={18} />
      </span>
      <span className="truncate text-small font-medium" title={a.name}>
        {a.name}
      </span>
      <Num value={formatKw(a.kW)} className={clsx('text-small', !drawing && 'text-ink-2')} />
      {(willShed || override === 'protect') && (
        <span className="col-start-2 col-end-4 -mt-1 text-caption text-ink-2">
          {willShed ? (
            <StatusLine icon={PowerOff} tone="neutral">
              {shedMarker(island)}
            </StatusLine>
          ) : (
            <StatusLine icon={ShieldCheck} tone="good">
              Protected through outages
            </StatusLine>
          )}
        </span>
      )}
      <div className="col-start-2 col-end-4 flex flex-wrap items-center gap-x-2 gap-y-1.5">
        <StatusChip status={a.status} />
        <Segmented
          label={`${a.name}: outage setting`}
          size="sm"
          value={held.shown}
          options={OVERRIDE_OPTIONS}
          onChange={choose}
          pending={pending}
          className="ml-auto"
        />
      </div>
    </li>
  );
}

function TierColumn({ tier, rows, shed, overrides, island }: { tier: Tier; rows: readonly ApplianceState[]; shed: ReadonlySet<string>; overrides: Settings['overrides']; island: boolean }) {
  const kW = rows.reduce((s, a) => s + a.kW, 0);
  const off = rows.filter((a) => shed.has(a.id)).length;
  return (
    <section aria-labelledby={`tier-${tier}`} className="flex min-w-0 flex-col" data-testid={`tier-${tier}`}>
      <header className="flex items-center gap-2 border-b border-line pb-2.5">
        <h3 id={`tier-${tier}`}>
          <TierChip tier={tier} />
        </h3>
        <span className="text-caption text-ink-2">
          {rows.length} {rows.length === 1 ? 'load' : 'loads'}
          {off > 0 && ` · ${off} off in an outage`}
        </span>
        <Num value={formatKw(kW)} className="ml-auto text-small" />
      </header>
      <p className="pt-2 text-caption text-ink-2">{TIER_NOTE[tier]}</p>
      {rows.length === 0 ? (
        <p className="py-4 text-small text-ink-2">Nothing in this tier in your home.</p>
      ) : (
        <ul className="divide-y divide-line">
          {rows.map((a) => (
            <ApplianceRow key={a.id} a={a} override={overrideOf(overrides, a.id)} willShed={shed.has(a.id)} island={island} />
          ))}
        </ul>
      )}
    </section>
  );
}

export function LoadTiers({ appliances, shedIds, overrides, island }: LoadTiersProps) {
  const shed = new Set(shedIds);
  return (
    <Card
      eyebrow="Load tiers"
      title="What stays on in an outage"
      data-testid="load-tiers"
      action={
        <p className="max-w-[460px] text-right text-caption text-ink-2">
          Auto lets Lumen decide. <span className="font-medium text-ink">Protect keeps it on through an outage.</span> On and Off hold it
          there until you choose Auto again.
        </p>
      }
    >
      <div className="grid grid-cols-3 gap-6">
        {TIER_ORDER.map((tier) => (
          <TierColumn key={tier} tier={tier} rows={appliances.filter((a) => a.tier === tier)} shed={shed} overrides={overrides} island={island} />
        ))}
      </div>
    </Card>
  );
}
