// Solar and grid detail drawers.
import { Sun, UtilityPole, Zap } from 'lucide-react';
import type { SimSlowState, SimSnapshot } from '../../../shared/contract';
import { formatKw, formatKwh, formatMoney, formatPercent, formatPrice, localClock } from '../../../shared/format';
import { Drawer } from './Drawer';
import { Hero, MiniSeries, Section, StatGrid } from './parts';

interface Props {
  snap: SimSnapshot;
  slow: SimSlowState;
  onClose: () => void;
}

export function PvDrawer({ snap, slow, onClose }: Props) {
  const f = slow.forecast.pv_kW;
  const snow = snap.env.snowOnPanels;
  return (
    <Drawer title="Solar" eyebrow="Rooftop array" accent="var(--color-pv)" icon={<Sun size={22} strokeWidth={1.75} />} onClose={onClose} testId="drawer-pv">
      <Hero value={formatKw(snap.pv.kW)} caption={`producing now, of ${formatKw(snap.pv.kWp).replace('kW', 'kWp')} installed`} />
      <div className="space-y-5">
        {snow && <p className="rounded-xl bg-surface-sunk px-3 py-2 text-small">Snow is covering the panels. Output stays near zero until it slides off or melts.</p>}
        <Section title="Right now">
          <StatGrid
            stats={[
              { label: 'Available', value: formatKw(snap.pv.avail_kW), note: 'what the sun offers' },
              { label: 'Held back', value: formatKw(snap.pv.curtailed_kW), note: snap.pv.curtailed_kW > 0.05 ? 'export would cost money' : 'nothing wasted' },
              { label: 'Made today', value: formatKwh(snap.today.pv_kWh) },
              { label: 'Sky clearness', value: formatPercent(snap.env.clearness * 100), note: `${Math.round(snap.env.ambient_C)} °C outside` },
            ]}
          />
        </Section>
        <Section title="Forecast, next 24 hours" aside="P10–P90 range">
          <MiniSeries t0_ms={f.t0_ms} step_min={f.step_min} mid={f.p50} lo={f.p10} hi={f.p90} color="var(--color-pv)" offset={snap.utcOffset_min} unit="kW" ariaLabel="Solar forecast for the next 24 hours" />
        </Section>
        <Section title="System">
          <StatGrid
            stats={[
              { label: 'Array', value: formatKw(slow.household.pv_kWp).replace('kW', 'kWp') },
              { label: 'Inverter', value: formatKw(slow.household.inverter_kW) },
            ]}
          />
        </Section>
      </div>
    </Drawer>
  );
}

export function GridDrawer({ snap, slow, onClose }: Props) {
  const off = snap.utcOffset_min;
  const up = snap.grid.up;
  const o = snap.grid.outage;
  const net = snap.grid.net_kW;
  const p = slow.forecast.price;
  const cur = snap.currency;
  const hero = !up ? 'Grid down' : Math.abs(net) < 0.05 ? formatKw(0) : formatKw(Math.abs(net));
  const caption = !up
    ? `since ${o ? localClock(o.start_ms, off) : 'just now'}${o?.restoreEta_ms ? ` · expected back ${localClock(o.restoreEta_ms, off)}` : ' · no restore time announced yet'}`
    : Math.abs(net) < 0.05 ? 'balanced: nothing bought or sold' : net > 0 ? 'importing from the grid' : 'exporting to the grid';
  return (
    <Drawer title="Grid" eyebrow="Connection & tariff" accent="var(--color-grid)" icon={<UtilityPole size={22} strokeWidth={1.75} />} onClose={onClose} testId="drawer-grid">
      <Hero value={hero} caption={caption} />
      <div className="space-y-5">
        {!up && (
          <p className="flex items-start gap-2 rounded-xl border border-[var(--color-crit)] bg-[color-mix(in_srgb,var(--color-crit)_10%,transparent)] px-3 py-2 text-small">
            <Zap size={16} strokeWidth={2} className="mt-0.5 shrink-0 text-[var(--color-crit)]" aria-hidden />
            Island mode: the home runs on battery, solar{snap.ev.v2hEnabled ? ' and the car' : ''}. Lumen keeps critical and essential loads on.
          </p>
        )}
        {snap.grid.spike && up && (
          <p className="rounded-xl bg-[color-mix(in_srgb,var(--color-warn)_16%,transparent)] px-3 py-2 text-small">
            Price spike ×{snap.grid.spike.mult} {localClock(snap.grid.spike.start_ms, off)}–{localClock(snap.grid.spike.end_ms, off)}. Lumen is avoiding the grid in that window.
          </p>
        )}
        <Section title="Price now" aside={`next change ${localClock(snap.price.nextChange_ms, off)}`}>
          <StatGrid
            stats={[
              { label: 'Buying', value: formatPrice(snap.price.import_perKWh, cur), note: `period: ${snap.price.period}` },
              { label: 'Selling', value: formatPrice(snap.price.export_perKWh, cur) },
            ]}
          />
        </Section>
        <Section title="Price, next 24 hours" aside={`known until ${localClock(slow.forecast.priceKnownUntil_ms, off)}`}>
          <MiniSeries t0_ms={p.t0_ms} step_min={p.step_min} mid={p.p50.map((v) => (cur === 'EUR' ? v * 100 : v))} color="var(--color-ink)" offset={off} unit={cur === 'EUR' ? 'c/kWh' : '₴/kWh'} step ariaLabel="Electricity price for the next 24 hours" />
        </Section>
        <Section title="Your tariff">
          <StatGrid
            stats={[
              { label: 'Plan', value: slow.household.tariff.name, plain: true },
              { label: 'Selling surplus', value: slow.household.tariff.exportScheme, plain: true },
              { label: 'Fixed fees', value: `${formatMoney(slow.household.tariff.fixed_perMonth, cur)} / month` },
              { label: 'Connection limit', value: formatKw(snap.grid.importLimit_kW) },
            ]}
          />
        </Section>
      </div>
    </Drawer>
  );
}
