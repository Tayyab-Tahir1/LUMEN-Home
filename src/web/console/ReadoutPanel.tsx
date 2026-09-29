// Live readout: the numbers an operator watches while driving a scenario.
import { formatDuration, formatKw, formatMoney, formatPercent, formatPrice, localClock } from '../../shared/format';
import { useLive } from '../app/store';
import { Panel } from './consoleUi';

function Stat({ label, value, testId }: { label: string; value: string; testId?: string }) {
  return (
    <div className="rounded border border-console-line bg-console-panel-2 px-2 py-1.5" data-testid={testId}>
      <div className="text-[10px] uppercase tracking-wide text-console-ink-3">{label}</div>
      <div className="font-mono text-console-ink">{value}</div>
    </div>
  );
}

export function ReadoutPanel() {
  const snap = useLive((s) => s.snap);
  if (!snap) {
    return (
      <Panel title="Live readout">
        <span className="text-console-ink-3">Connecting…</span>
      </Panel>
    );
  }
  const { today, todayBaseline, autonomy, currency } = snap;
  return (
    <Panel title="Live readout">
      <div className="grid w-full grid-cols-2 gap-2 sm:grid-cols-4" data-testid="console-readout">
        <Stat label="Time" value={localClock(snap.ts_ms, snap.utcOffset_min, { seconds: true })} />
        <Stat label="Grid" value={snap.grid.up ? 'Up' : 'DOWN'} />
        <Stat label="PV" value={formatKw(snap.pv.kW)} />
        <Stat label="Battery" value={`${formatPercent(snap.battery.soc_pct)} · ${formatKw(snap.battery.kW, { signed: true })}`} />
        <Stat label="EV" value={`${formatPercent(snap.ev.soc_pct)} · ${formatKw(snap.ev.kW, { signed: true })}`} />
        <Stat label="Home" value={formatKw(snap.home.served_kW)} />
        <Stat label="Price" value={formatPrice(snap.price.import_perKWh, currency)} />
        <Stat label="Autonomy as-is" value={formatDuration(autonomy.asIs_h)} />
        <Stat label="Autonomy smart" value={formatDuration(autonomy.shed_h)} />
        <Stat label="Autonomy +EV" value={formatDuration(autonomy.shedEv_h)} />
        <Stat label="Today cost" value={formatMoney(today.cost, currency)} />
        <Stat label="vs. no Lumen" value={formatMoney(todayBaseline.cost, currency)} />
      </div>
    </Panel>
  );
}
