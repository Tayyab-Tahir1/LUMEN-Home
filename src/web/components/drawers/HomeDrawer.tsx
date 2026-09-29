// Home drawer: every appliance with its live draw, tier, status, which sources feed it, and an owner override.
import clsx from 'clsx';
import { House } from 'lucide-react';
import { useEffect, useRef } from 'react';
import type { ApplianceState, SimSlowState, SimSnapshot, Source } from '../../../shared/contract';
import { formatKw, formatKwh } from '../../../shared/format';
import { NODE_COLOR } from '../../app/flowLabels';
import { Segmented } from '../ui/controls';
import { ApplianceIcon } from '../ui/icons';
import { StatusChip, TierChip } from '../ui/legend';
import { useCommand } from '../ui/useCommand';
import { useLocalValue } from '../ui/useLocalValue';
import { Drawer } from './Drawer';
import { Hero, Section, StatGrid } from './parts';

type Override = SimSlowState['settings']['overrides'][string];
const OVERRIDES = [
  { value: 'auto', label: 'Auto', hint: 'Lumen decides' },
  { value: 'on', label: 'On', hint: 'Keep it on now' },
  { value: 'off', label: 'Off', hint: 'Switch it off' },
  { value: 'protect', label: 'Protect', hint: 'Keep it on through an outage' },
] as const satisfies ReadonlyArray<{ value: Override; label: string; hint: string }>;
const SOURCES: readonly Source[] = ['pv', 'battery', 'ev', 'grid'];
const SOURCE_NAME: Record<Source, string> = { pv: 'solar', battery: 'battery', ev: 'car', grid: 'grid' };

function MixBar({ a }: { a: ApplianceState }) {
  const parts = SOURCES.filter((s) => a.src_kW[s] > 0.005);
  if (a.kW <= 0.005 || parts.length === 0) return <div className="h-1.5 rounded-full bg-surface-sunk" aria-hidden />;
  const label = parts.map((s) => `${Math.round((a.src_kW[s] / a.kW) * 100)} % ${SOURCE_NAME[s]}`).join(', ');
  return (
    <div className="flex h-1.5 gap-[2px] overflow-hidden rounded-full" role="img" aria-label={`Fed by ${label}`} title={`Fed by ${label}`}>
      {parts.map((s) => (
        <div key={s} style={{ flexGrow: a.src_kW[s], background: NODE_COLOR[s] }} />
      ))}
    </div>
  );
}

function ApplianceRow({ a, override, focused }: { a: ApplianceState; override: Override; focused: boolean }) {
  const cmd = useCommand();
  const local = useLocalValue<Override>(override);
  const ref = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (focused) ref.current?.scrollIntoView({ block: 'center' });
  }, [focused]);
  return (
    <li ref={ref} className={clsx('rounded-xl border px-3 py-2', focused ? 'border-[var(--color-primary-ink)] bg-surface-sunk' : 'border-transparent')} data-testid={`appliance-${a.id}`}>
      <div className="flex items-center gap-3">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-surface-sunk text-ink-2">
          <ApplianceIcon name={a.icon} size={17} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="truncate text-small font-medium">{a.name}</span>
            <TierChip tier={a.tier} />
          </div>
          <div className="mt-1.5">
            <MixBar a={a} />
          </div>
        </div>
        <span className="num w-[64px] text-right font-mono text-small font-medium">{formatKw(a.kW)}</span>
      </div>
      <div className="mt-2 flex items-center gap-2 pl-11">
        <StatusChip status={a.status} />
        <span className="num flex-1 truncate font-mono text-caption text-ink-2">{formatKwh(a.today_kWh)} today</span>
        <Segmented
          size="sm"
          label={`${a.name}: override`}
          value={local.value}
          options={OVERRIDES}
          pending={cmd.pending}
          onChange={(v) => {
            local.set(v);
            void cmd.run({ type: 'setAppliance', id: a.id, override: v }, `${a.name}: ${OVERRIDES.find((o) => o.value === v)?.hint ?? v}`).then((ok) => {
              if (!ok) local.clear();
            });
          }}
        />
      </div>
    </li>
  );
}

export function HomeDrawer({ snap, slow, focus, onClose }: { snap: SimSnapshot; slow: SimSlowState; focus: string | null; onClose: () => void }) {
  const h = snap.home;
  const apps = [...snap.appliances].sort((a, b) => b.kW - a.kW);
  return (
    <Drawer title="Home" eyebrow="Your home" accent="var(--color-home)" icon={<House size={22} strokeWidth={1.75} />} onClose={onClose} testId="drawer-home">
      <Hero value={formatKw(h.served_kW)} caption={`${h.shed_kW > 0.05 ? `in use now · ${formatKw(h.shed_kW)} paused by Lumen` : 'in use now'} · ${slow.household.house}`} />
      <div className="space-y-5">
        <Section title="Right now">
          <StatGrid
            stats={[
              { label: 'Wanted', value: formatKw(h.demand_kW), note: 'if nothing were paused' },
              { label: 'Used today', value: formatKwh(snap.today.home_kWh) },
              { label: 'Backup limit', value: formatKw(h.backupLimit_kW), note: 'most the home can draw off-grid' },
              { label: 'Indoors', value: `${Math.round(snap.env.indoor_C)} °C`, note: slow.household.heating },
            ]}
          />
        </Section>
        <Section title="Appliances" aside="bar = which sources feed it">
          <ul className="-mx-3 space-y-1">
            {apps.map((a) => (
              <ApplianceRow key={a.id} a={a} override={slow.settings.overrides[a.id] ?? 'auto'} focused={a.id === focus} />
            ))}
          </ul>
        </Section>
      </div>
    </Drawer>
  );
}
