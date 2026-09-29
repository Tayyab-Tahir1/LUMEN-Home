// Battery and car drawers: live state, owner controls (reserve, charge target, departure, V2H) and the plan.
import { BatteryCharging, Car, Zap } from 'lucide-react';
import type { SimSlowState, SimSnapshot } from '../../../shared/contract';
import { formatKw, formatKwh, formatPercent, localClock } from '../../../shared/format';
import { Slider, Toggle } from '../ui/controls';
import { useCommand } from '../ui/useCommand';
import { useLocalValue } from '../ui/useLocalValue';
import { CommuteLine } from '../../desktop/backup/bits';
import { Drawer } from './Drawer';
import { Hero, MiniSeries, Section, SocRing, StatGrid } from './parts';
import { batteryModeText, EV_MODE, chargeWindows, departureOptions, dayTag, powerVerb } from './words';

interface Props {
  snap: SimSnapshot;
  slow: SimSlowState;
  onClose: () => void;
}

export function BatteryDrawer({ snap, slow, onClose }: Props) {
  const b = snap.battery;
  const cmd = useCommand();
  const reserve = useLocalValue(slow.settings.reserve_pct);
  const plan = slow.plan;
  const reserveKWh = (reserve.value / 100) * b.cap_kWh;
  const commit = async (pct: number): Promise<void> => {
    reserve.set(pct);
    const ok = await cmd.run({ type: 'setReserve', pct }, `Backup reserve set to ${pct} %`);
    if (!ok) reserve.clear();
  };
  return (
    <Drawer title="Battery" eyebrow="Home battery" accent="var(--color-battery)" icon={<BatteryCharging size={22} strokeWidth={1.75} />} onClose={onClose} testId="drawer-battery">
      <div className="mb-5 flex items-center gap-5">
        <SocRing pct={b.soc_pct} color="var(--color-battery)" label={`Battery at ${formatPercent(b.soc_pct)}`} />
        <div className="min-w-0">
          <Hero value={formatKw(b.kW, { signed: true })} caption={powerVerb(b.kW, 'charging', 'discharging')} testId="battery-kw" />
          <p className="-mt-3 text-small">{batteryModeText(b.mode, b.kW, b.soc_pct, snap.grid.up)}</p>
        </div>
      </div>
      <div className="space-y-5">
        <Section title="Backup reserve" aside={`${formatKwh(reserveKWh)} kept for outages`}>
          <Slider
            label="Never discharge below"
            value={reserve.value}
            min={0}
            max={90}
            step={5}
            onChange={reserve.set}
            onCommit={(v) => void commit(v)}
            format={(v) => formatPercent(v)}
            pending={cmd.pending}
            accent="var(--color-battery)"
            data-testid="reserve-slider"
          />
          <p className="mt-2 text-caption text-ink-2">
            In normal days Lumen keeps this much for a blackout. During an outage the battery can go down to 5 %.
          </p>
        </Section>
        <Section title="Planned charge, next 36 hours">
          <MiniSeries
            t0_ms={plan.t0_ms}
            step_min={plan.step_min}
            mid={plan.soc_pct}
            color="var(--color-battery)"
            offset={snap.utcOffset_min}
            hours={36}
            yMax={100}
            refLine={{ value: reserve.value, label: `reserve ${reserve.value} %` }}
            unit="%"
            ariaLabel="Planned battery charge for the next 36 hours"
          />
        </Section>
        <Section title="System">
          <StatGrid
            stats={[
              { label: 'Stored now', value: formatKwh(b.kWh), note: `of ${formatKwh(b.cap_kWh)}` },
              { label: 'Max power', value: formatKw(b.max_kW) },
              { label: 'Chemistry', value: slow.household.battery.chem, plain: true },
              { label: 'Round trip', value: formatPercent(slow.household.battery.rte_pct), note: 'energy you get back' },
            ]}
          />
        </Section>
      </div>
    </Drawer>
  );
}


export function EvDrawer({ snap, slow, onClose }: Props) {
  const ev = snap.ev;
  const s = slow.settings;
  const cmd = useCommand();
  const target = useLocalValue(s.evTarget_pct);
  const floor = useLocalValue(s.v2hFloor_pct);
  const departure = useLocalValue(s.evDeparture_hhmm);
  const v2h = useLocalValue(s.v2hEnabled);
  const stayHome = useLocalValue(s.evStayHomeInOutage);
  const away = ev.mode === 'away';
  // Mirrors the engine's own tolerance for "at the charge target" (sim/planning.ts evAtLimit): the engine now
  // rejects `boostEv` once the car has nothing left to gain, so the button should not offer it in the first place.
  const atTarget = ev.soc_pct >= ev.target_pct - 0.1;
  const windows = chargeWindows(slow.plan, snap.ts_ms);
  const off = snap.utcOffset_min;
  const km = (pct: number): number => Math.round(((pct / 100) * ev.cap_kWh) / slow.household.ev.kWhPerKm);
  const send = async (patch: Parameters<typeof cmd.run>[0], ok: string, revert: () => void): Promise<void> => {
    if (!(await cmd.run(patch, ok))) revert();
  };
  return (
    <Drawer title={ev.model} eyebrow="Car" accent="var(--color-ev)" icon={<Car size={22} strokeWidth={1.75} />} onClose={onClose} testId="drawer-ev">
      <div className="mb-5 flex items-center gap-5">
        <SocRing pct={ev.soc_pct} color="var(--color-ev)" label={`Car battery at ${formatPercent(ev.soc_pct)}`} />
        <div className="min-w-0">
          <Hero value={away ? 'Away' : formatKw(ev.kW, { signed: true })} caption={away ? 'Lumen plans around its return' : ev.plugged ? 'plugged in' : 'parked, not plugged in'} />
          <p className="-mt-3 text-small">{EV_MODE[ev.mode]}</p>
          <p className="mt-1 text-caption text-ink-2">About {km(ev.soc_pct)} km of range</p>
        </div>
      </div>
      <div className="space-y-5">
        <Section title="Ready for the road" aside={ev.departure_ms ? `next departure ${localClock(ev.departure_ms, off)}` : undefined}>
          <Slider
            label="Charge to"
            value={target.value}
            min={50}
            max={100}
            step={5}
            onChange={target.set}
            onCommit={(v) => void send({ type: 'setEv', target_pct: v }, `Car will be ready at ${v} %`, target.clear)}
            format={(v) => `${formatPercent(v)} · ${km(v)} km`}
            pending={cmd.pending}
            accent="var(--color-ev)"
          />
          <label className="mt-3 flex items-center justify-between gap-3 text-small font-medium">
            Leaves at
            <select
              value={departure.value}
              onChange={(e) => {
                const v = e.target.value;
                departure.set(v);
                void send({ type: 'setEv', departure_hhmm: v }, `Departure set to ${v}`, departure.clear);
              }}
              className="num rounded-lg border border-line bg-surface px-2 py-1 font-mono text-small"
            >
              {departureOptions(departure.value).map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="lumen-btn lumen-btn-quiet mt-3 w-full justify-center"
            disabled={away || !ev.plugged || atTarget}
            onClick={() => void cmd.run({ type: 'boostEv' }, 'Charging the car at full power now')}
          >
            <Zap size={15} strokeWidth={1.75} aria-hidden /> Charge now at full power
          </button>
          {atTarget && !away && ev.plugged && <p className="mt-1.5 text-caption text-ink-2">The car is already at its charge target.</p>}
        </Section>
        <Section title="Charging plan">
          {windows.length === 0 ? (
            <p className="text-small text-ink-2">No charging needed before the next departure.</p>
          ) : (
            <ul className="space-y-1.5">
              {windows.map((w) => (
                <li key={w.t0} className="flex items-center justify-between rounded-lg bg-surface-sunk px-3 py-2 text-small">
                  <span className="num font-mono">
                    <span className="mr-2 font-sans text-caption text-ink-2">{dayTag(w.t0, snap.ts_ms, off)}</span>
                    {localClock(w.t0, off)}–{localClock(w.t1, off)}
                  </span>
                  <span className="num font-mono text-ink-2">{formatKw(w.kW)}</span>
                </li>
              ))}
            </ul>
          )}
        </Section>
        <Section title="Car as a home battery">
          <Toggle
            label="Use the car during outages and peaks"
            description={`Up to ${formatKw(slow.household.ev.v2h_kW)} back into the house`}
            checked={v2h.value}
            onChange={(v) => {
              v2h.set(v);
              void send({ type: 'setEv', v2hEnabled: v }, v ? 'The car can now power the house' : 'The car will not power the house', v2h.clear);
            }}
            pending={cmd.pending}
          />
          <Toggle
            className="mt-4"
            label="Keep the car home during an outage"
            description="Skips the commute while the grid is down, so the house can use the car for longer."
            checked={stayHome.value}
            onChange={(v) => {
              stayHome.set(v);
              void send(
                { type: 'setEv', stayHomeInOutage: v },
                v ? 'The car stays home during outages' : 'The car keeps its normal routine during outages',
                stayHome.clear,
              );
            }}
            pending={cmd.pending}
          />
          <Slider
            className="mt-4"
            label="Never below"
            value={floor.value}
            min={10}
            max={90}
            step={5}
            onChange={floor.set}
            onCommit={(v) => void send({ type: 'setEv', v2hFloor_pct: v }, `The car keeps at least ${v} %`, floor.clear)}
            format={(v) => `${formatPercent(v)} · ${km(v)} km`}
            pending={cmd.pending}
            accent="var(--color-ev)"
          />
          <CommuteLine className="mt-1" snap={snap} cap_kWh={ev.cap_kWh} kWhPerKm={slow.household.ev.kWhPerKm} />
        </Section>
        <Section title="Car">
          <StatGrid
            stats={[
              { label: 'Battery', value: formatKwh(ev.cap_kWh) },
              { label: 'Charger', value: formatKw(slow.household.ev.charger_kW) },
            ]}
          />
        </Section>
      </div>
    </Drawer>
  );
}
