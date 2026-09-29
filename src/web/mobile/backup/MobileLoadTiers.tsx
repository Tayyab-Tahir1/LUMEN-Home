// Load tiers for the phone: Critical → Essential → Comfort, each appliance with its live draw and outage
// override, stacked as one column instead of the desktop's three side-by-side columns.
import type { ApplianceState, Settings, Tier } from '../../../shared/contract';
import { formatKw } from '../../../shared/format';
import { Segmented } from '../../components/ui/controls';
import { ApplianceIcon } from '../../components/ui/icons';
import { StatusChip, TierChip } from '../../components/ui/legend';
import { Num } from '../../components/ui/Num';
import { useCommand } from '../../components/ui/useCommand';
import { OVERRIDE_OPTIONS, overrideOf, overrideToast, shedMarker, TIER_NOTE, TIER_ORDER, type Override } from '../../desktop/backup/overrides';
import { useHeldValue } from '../../desktop/backup/useHeldValue';

interface RowProps {
  a: ApplianceState;
  override: Override;
  willShed: boolean;
  island: boolean;
}

function Row({ a, override, willShed, island }: RowProps) {
  const { run, pending } = useCommand();
  const held = useHeldValue<Override>(override);
  const choose = (o: Override): void => {
    if (o === held.shown) return;
    const token = held.hold(o);
    void run({ type: 'setAppliance', id: a.id, override: o }, overrideToast(a.name, o)).then((ok) => held.release(token, ok));
  };
  const drawing = a.kW >= 0.05;
  return (
    <li className="py-2.5" data-testid={`mobile-tier-row-${a.id}`}>
      <div className="flex items-center gap-2.5">
        <span className={drawing ? 'text-ink' : 'text-ink-2'}>
          <ApplianceIcon name={a.icon} size={17} />
        </span>
        <span className="min-w-0 flex-1 truncate text-small font-medium" title={a.name}>
          {a.name}
        </span>
        <Num value={formatKw(a.kW)} className={drawing ? 'text-small' : 'text-small text-ink-2'} />
      </div>
      <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 pl-[26px]">
        <StatusChip status={a.status} />
        {willShed && <span className="text-caption text-ink-2">{shedMarker(island)}</span>}
        {!willShed && override === 'protect' && <span className="text-caption text-ink-2">Protected through outages</span>}
      </div>
      <div className="mt-1.5 pl-[26px]">
        <Segmented
          label={`${a.name}: outage setting`}
          size="sm"
          value={held.shown}
          options={OVERRIDE_OPTIONS}
          onChange={choose}
          pending={pending}
        />
      </div>
    </li>
  );
}

export interface MobileLoadTiersProps {
  appliances: readonly ApplianceState[];
  shedIds: readonly string[];
  overrides: Settings['overrides'];
  island: boolean;
}

export function MobileLoadTiers({ appliances, shedIds, overrides, island }: MobileLoadTiersProps) {
  const shed = new Set(shedIds);
  return (
    <section className="lumen-card px-4 pt-3.5 pb-4" data-testid="mobile-load-tiers">
      <div className="lumen-eyebrow">Load tiers</div>
      <h2 className="mt-0.5 text-h3 font-semibold">What stays on in an outage</h2>
      {TIER_ORDER.map((tier: Tier) => {
        const rows = appliances.filter((a) => a.tier === tier);
        const kW = rows.reduce((s, a) => s + a.kW, 0);
        return (
          <div key={tier} className="mt-3 border-t border-line pt-3 first:mt-2 first:border-t-0 first:pt-0" data-testid={`mobile-tier-${tier}`}>
            <div className="flex items-center gap-2">
              <TierChip tier={tier} />
              <span className="text-caption text-ink-2">
                {rows.length} {rows.length === 1 ? 'load' : 'loads'}
              </span>
              <Num value={formatKw(kW)} className="ml-auto text-small" />
            </div>
            <p className="mt-1 text-caption text-ink-2">{TIER_NOTE[tier]}</p>
            {rows.length === 0 ? (
              <p className="py-2 text-small text-ink-2">Nothing in this tier in your home.</p>
            ) : (
              <ul className="divide-y divide-line">
                {rows.map((a) => (
                  <Row key={a.id} a={a} override={overrideOf(overrides, a.id)} willShed={shed.has(a.id)} island={island} />
                ))}
              </ul>
            )}
          </div>
        );
      })}
    </section>
  );
}
