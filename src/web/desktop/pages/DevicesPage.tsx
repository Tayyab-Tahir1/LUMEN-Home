// Devices: the energy equipment and every appliance, each card opening the same drawer as the house.
import clsx from 'clsx';
import { BatteryCharging, Car, ChevronRight, Cpu, Sun, UtilityPole, type LucideIcon } from 'lucide-react';
import type { ApplianceState, SimSlowState, SimSnapshot, Source, Tier } from '../../../shared/contract';
import { formatKw, formatKwh, formatPercent, localClock } from '../../../shared/format';
import { NODE_COLOR } from '../../app/flowLabels';
import { openDrawer } from '../../components/drawers/drawerStore';
import { ApplianceIcon } from '../../components/ui/icons';
import { StatusChip } from '../../components/ui/legend';
import { Num } from '../../components/ui/Num';
import { PageHeader } from './PageHeader';
import type { PageProps } from './types';

interface DeviceCardProps {
  id: string;
  Icon: LucideIcon;
  color: string;
  name: string;
  value: string;
  lines: string[];
}

function DeviceCard({ id, Icon, color, name, value, lines }: DeviceCardProps) {
  return (
    <button
      type="button"
      onClick={() => openDrawer(id)}
      data-testid={`device-${id}`}
      className="lumen-card group flex flex-col gap-4 p-5 text-left transition-transform hover:-translate-y-0.5"
    >
      <div className="flex w-full items-center gap-3">
        <span className="grid h-10 w-10 place-items-center rounded-xl" style={{ background: `color-mix(in srgb, ${color} 15%, transparent)`, color }}>
          <Icon size={21} strokeWidth={1.75} aria-hidden />
        </span>
        <span className="flex-1 text-h3 font-semibold">{name}</span>
        <ChevronRight size={18} className="text-ink-2 transition-transform group-hover:translate-x-0.5" aria-hidden />
      </div>
      <Num value={value} className="text-[34px] leading-none font-medium tracking-[-0.02em]" />
      <ul className="space-y-0.5 text-caption text-ink-2">
        {lines.map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
    </button>
  );
}

function energyCards(snap: SimSnapshot, slow: SimSlowState): DeviceCardProps[] {
  const b = snap.battery;
  const ev = snap.ev;
  const h = slow.household;
  return [
    { id: 'pv', Icon: Sun, color: NODE_COLOR.pv, name: 'Solar', value: formatKw(snap.pv.kW), lines: [`${formatKw(h.pv_kWp).replace('kW', 'kWp')} on the roof`, `${formatKwh(snap.today.pv_kWh)} made today`] },
    { id: 'battery', Icon: BatteryCharging, color: NODE_COLOR.battery, name: 'Battery', value: formatPercent(b.soc_pct), lines: [`${formatKw(b.kW, { signed: true })} · reserve ${formatPercent(b.reserve_pct)}`, `${formatKwh(h.battery.cap_kWh)} ${h.battery.chem}`] },
    { id: 'ev', Icon: Car, color: NODE_COLOR.ev, name: ev.model, value: formatPercent(ev.soc_pct), lines: [ev.mode === 'away' ? 'On the road' : ev.plugged ? `Plugged in · ${formatKw(ev.kW, { signed: true })}` : 'Parked', `Ready at ${formatPercent(ev.target_pct)} by ${slow.settings.evDeparture_hhmm}`] },
    { id: 'grid', Icon: UtilityPole, color: NODE_COLOR.grid, name: 'Grid', value: snap.grid.up ? formatKw(snap.grid.net_kW, { signed: true }) : 'Down', lines: [snap.grid.up ? (snap.grid.net_kW >= 0 ? 'importing' : 'exporting') : 'Island mode: running on your own power', h.tariff.name] },
  ];
}

const TIERS: ReadonlyArray<[Tier, string, string]> = [
  ['critical', 'Critical', 'Always on, even in the longest outage'],
  ['essential', 'Essential', 'Kept on in outages, in eco mode when needed'],
  ['comfort', 'Comfort', 'Paused first to stretch the battery'],
];
const SOURCES: readonly Source[] = ['pv', 'battery', 'ev', 'grid'];

function ApplianceCard({ a }: { a: ApplianceState }) {
  const on = a.kW > 0.005;
  return (
    <button type="button" onClick={() => openDrawer(a.id)} data-testid={`device-${a.id}`} className="lumen-card flex items-center gap-3 !rounded-2xl px-4 py-3 text-left transition-transform hover:-translate-y-0.5">
      <span className={clsx('grid h-9 w-9 shrink-0 place-items-center rounded-lg', on ? 'bg-[color-mix(in_srgb,var(--color-home)_14%,transparent)] text-[var(--color-home)]' : 'bg-surface-sunk text-ink-2')}>
        <ApplianceIcon name={a.icon} size={18} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-small font-medium">{a.name}</span>
        <span className="mt-0.5 flex items-center gap-2">
          <StatusChip status={a.status} />
          <span className="num font-mono text-[11.5px] text-ink-2">{formatKwh(a.today_kWh)} today</span>
        </span>
      </span>
      <span className="flex w-[70px] flex-col items-end gap-1">
        <span className="num font-mono text-small font-medium">{formatKw(a.kW)}</span>
        <span className="flex h-1 w-full gap-px overflow-hidden rounded-full bg-surface-sunk" aria-hidden>
          {on && SOURCES.filter((s) => a.src_kW[s] > 0.005).map((s) => <span key={s} style={{ flexGrow: a.src_kW[s], background: NODE_COLOR[s] }} />)}
        </span>
      </span>
    </button>
  );
}

export function DevicesPage({ snap, slow }: PageProps) {
  const plan = slow.plan;
  return (
    <div className="flex flex-col gap-6" data-testid="page-devices">
      <PageHeader title="Devices" lede="Everything Lumen looks after. Open any device for its details and controls." />
      <section aria-label="Energy devices" className="grid grid-cols-2 gap-5 xl:grid-cols-5">
        {energyCards(snap, slow).map((c) => (
          <DeviceCard key={c.id} {...c} />
        ))}
        <div className="lumen-card flex flex-col gap-4 p-5" data-testid="device-hub">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-surface-sunk text-ink">
              <Cpu size={21} strokeWidth={1.75} aria-hidden />
            </span>
            <span className="flex-1 text-h3 font-semibold">Lumen hub</span>
          </div>
          <div className="text-[34px] leading-none font-medium tracking-[-0.02em]">{snap.grid.up ? 'Online' : 'Island mode'}</div>
          <ul className="space-y-0.5 text-caption text-ink-2">
            <li>Plan updated {localClock(plan.computed_ms, snap.utcOffset_min)} in {Math.round(plan.solve_ms)} ms</li>
            <li>Strategy: {slow.settings.strategy === 'smart' ? 'Smart' : slow.settings.strategy === 'self' ? 'Self-use' : 'Backup first'}</li>
          </ul>
        </div>
      </section>
      {TIERS.map(([tier, title, note]) => {
        const apps = snap.appliances.filter((a) => a.tier === tier);
        if (apps.length === 0) return null;
        return (
          <section key={tier} aria-label={`${title} appliances`}>
            <div className="mb-3 flex items-baseline gap-3">
              <h2 className="text-h3 font-semibold">{title}</h2>
              <span className="text-caption text-ink-2">{note}</span>
            </div>
            <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
              {apps.map((a) => (
                <ApplianceCard key={a.id} a={a} />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
