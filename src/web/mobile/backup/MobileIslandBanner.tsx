// Island lead banner for the phone: the desktop's `IslandBanner` puts the headline and three live facts side by
// side (`flex items-center` with a non-wrapping facts row), which squeezes the headline into a sliver on a 390 px
// screen. Same copy and data, stacked instead — never edits the shared component.
import { Zap } from 'lucide-react';
import type { SimSnapshot } from '../../../shared/contract';
import { formatDuration, formatKw, formatPercent, localClock } from '../../../shared/format';
import { CAUSE_ICON } from '../../desktop/backup/causeIcons';
import { causeLabel } from '../../desktop/backup/history';

const HOUR = 3_600_000;

export function MobileIslandBanner({ snap }: { snap: SimSnapshot }) {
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
      className="lumen-card px-4 pt-3.5 pb-4"
      style={{ boxShadow: 'inset 4px 0 0 var(--color-crit), var(--shadow-card)' }}
    >
      <div className="flex items-center gap-2 text-small font-medium">
        <Zap size={16} strokeWidth={1.75} className="shrink-0 text-crit" aria-hidden />
        <span>Island mode · grid is down</span>
      </div>
      <div className="mt-1 flex items-center gap-1.5 text-caption text-ink-2">
        <CauseIcon size={14} strokeWidth={1.75} className="shrink-0" aria-hidden />
        {causeLabel(o.cause)}
      </div>
      <h2 className="mt-2 text-h2 leading-tight font-semibold tracking-[-0.01em]">
        Running on backup since <span className="num font-mono font-medium">{localClock(o.start_ms, off)}</span>
      </h2>
      <p className="mt-1.5 text-small text-ink-2">
        {o.restoreEta_ms !== null
          ? `The grid is expected back at ${localClock(o.restoreEta_ms, off)}, in ${formatDuration(Math.max(0, (o.restoreEta_ms - snap.ts_ms) / HOUR))}.`
          : 'The grid operator has not announced a restore time yet.'}{' '}
        {snap.home.unserved_kW < 0.05 ? 'Everything important is on.' : `${formatKw(snap.home.unserved_kW)} of demand is going short.`}
      </p>
      <div className="mt-3 grid grid-cols-3 gap-3 border-t border-line pt-3 text-right">
        <div>
          <div className="text-caption text-ink-2">Battery</div>
          <div className="num font-mono text-h3 font-medium">{formatPercent(snap.battery.soc_pct)}</div>
        </div>
        <div>
          <div className="text-caption text-ink-2">Home using</div>
          <div className="num font-mono text-h3 font-medium">{formatKw(snap.home.served_kW)}</div>
        </div>
        <div>
          <div className="text-caption text-ink-2">Switched off</div>
          <div className="num font-mono text-h3 font-medium">{offCount}</div>
        </div>
      </div>
    </section>
  );
}
