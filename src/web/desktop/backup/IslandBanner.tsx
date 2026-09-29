// Page lead while the grid is down ("Running on backup since 18:42") and the short "grid restored" note after.
import { ShieldCheck, Zap } from 'lucide-react';
import type { OutageEvent, SimSnapshot } from '../../../shared/contract';
import { formatDuration, formatKw, formatPercent, localClock } from '../../../shared/format';
import { Num } from '../../components/ui/Num';
import { SmallNum, StatusLine } from './bits';
import { CAUSE_ICON } from './causeIcons';
import { causeLabel } from './history';

const HOUR = 3_600_000;

function LiveFact({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col items-end">
      <span className="text-caption text-ink-2">{label}</span>
      <Num value={value} className="text-h2 font-medium" />
    </div>
  );
}

export function IslandBanner({ snap }: { snap: SimSnapshot }) {
  const o = snap.grid.outage;
  if (!o) return null;
  const off = snap.utcOffset_min;
  const CauseIcon = CAUSE_ICON[o.cause];
  const offCount = snap.autonomy.shedIds.length;
  return (
    <section
      role="status"
      aria-label="Grid outage"
      data-testid="backup-island-lead"
      className="lumen-card flex flex-wrap items-center gap-x-8 gap-y-4 px-6 py-5"
      style={{ boxShadow: 'inset 4px 0 0 var(--color-crit), var(--shadow-card)' }}
    >
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-small font-medium">
          <StatusLine icon={Zap} tone="crit">
            Island mode · grid is down
          </StatusLine>
          <span className="text-ink-2">
            <StatusLine icon={CauseIcon} tone="neutral">
              {causeLabel(o.cause)}
            </StatusLine>
          </span>
        </div>
        <h2 className="mt-1.5 text-[28px] leading-tight font-semibold tracking-[-0.015em]">
          Running on backup since <span className="num font-mono font-medium">{localClock(o.start_ms, off)}</span>
        </h2>
        <p className="mt-1 text-body text-ink-2">
          {o.restoreEta_ms !== null ? (
            <>
              The grid is expected back at <span className="num font-mono text-ink">{localClock(o.restoreEta_ms, off)}</span>, in{' '}
              <SmallNum value={formatDuration(Math.max(0, (o.restoreEta_ms - snap.ts_ms) / HOUR))} className="text-ink" />.
            </>
          ) : (
            'The grid operator has not announced a restore time yet.'
          )}{' '}
          {snap.home.unserved_kW < 0.05 ? 'Everything important is on.' : `${formatKw(snap.home.unserved_kW)} of demand is going short.`}
        </p>
      </div>
      <div className="flex items-end gap-8">
        <LiveFact label="Battery" value={formatPercent(snap.battery.soc_pct)} />
        <LiveFact label="Home using" value={formatKw(snap.home.served_kW)} />
        <LiveFact label="Switched off" value={`${offCount} ${offCount === 1 ? 'load' : 'loads'}`} />
      </div>
    </section>
  );
}

export function RestoredNote({ event, utcOffset_min }: { event: OutageEvent | null; utcOffset_min: number }) {
  if (!event || event.end_ms === null) return null;
  return (
    <div role="status" className="lumen-card flex items-center gap-3 px-5 py-3 text-small" data-testid="backup-restored">
      <StatusLine icon={ShieldCheck} tone="good">
        <span className="font-medium">Grid restored at {localClock(event.end_ms, utcOffset_min)}</span>
        <span className="text-ink-2">
          {' '}
          after {formatDuration(event.duration_h)}. Everything is back on.
        </span>
      </StatusLine>
    </div>
  );
}
