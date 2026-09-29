// Outage & fault history as a tappable list: the same totals and the same detail card as the desktop (already
// single-column below its `lg:` breakpoint), laid out for one thumb instead of a wide table and timeline.
import { useMemo, useState } from 'react';
import type { OutageEvent } from '../../../shared/contract';
import { formatDuration, formatKwh } from '../../../shared/format';
import { Num } from '../../components/ui/Num';
import { CAUSE_ICON } from '../../desktop/backup/causeIcons';
import { defaultEventId, eventClock, eventDate, historySummary, timelineWindow, withoutLumenCell } from '../../desktop/backup/history';
import { OutageDetail } from '../../desktop/backup/OutageDetail';

export interface MobileOutageHistoryProps {
  events: readonly OutageEvent[];
  names: ReadonlyMap<string, string>;
  tz: string;
  utcOffset_min: number;
  /** Household-local calendar day ("2026-09-23"); keeps the window stable between 4 Hz snapshots. */
  today: string;
}

const MAX_ROWS = 12;

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="min-w-0">
      <div className="text-caption text-ink-2">{label}</div>
      <Num value={value} className="text-[20px] font-medium" />
      {note && <div className="text-caption text-ink-2">{note}</div>}
    </div>
  );
}

function Row({ e, tz, selected, onSelect }: { e: OutageEvent; tz: string; selected: boolean; onSelect: () => void }) {
  const Icon = CAUSE_ICON[e.cause];
  return (
    <li>
      <button
        type="button"
        onClick={onSelect}
        aria-expanded={selected}
        data-testid="mobile-outage-row"
        data-event={e.id}
        className="flex w-full items-start gap-3 py-2.5 text-left"
      >
        <Icon size={17} strokeWidth={1.75} aria-hidden className="mt-0.5 shrink-0 text-ink-2" />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <span className="truncate text-small font-medium">{e.label}</span>
            {e.live && <span className="lumen-breathe h-2 w-2 shrink-0 rounded-full bg-crit" aria-hidden />}
          </span>
          <span className="block text-caption text-ink-2">
            {eventDate(e.start_ms, tz)} <span className="num font-mono">{eventClock(e.start_ms, tz)}</span> · {formatDuration(e.duration_h)}
          </span>
        </span>
        <span className="shrink-0 text-right text-caption text-ink-2">{withoutLumenCell(e)}</span>
      </button>
    </li>
  );
}

export function MobileOutageHistory({ events, names, tz, utcOffset_min, today }: MobileOutageHistoryProps) {
  const [picked, setPicked] = useState<string | null>(null);
  const noon_ms = useMemo(() => {
    const [y, m, d] = today.split('-').map(Number);
    return Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1, 12) - utcOffset_min * 60_000;
  }, [today, utcOffset_min]);
  const win = useMemo(() => timelineWindow(noon_ms, utcOffset_min), [noon_ms, utcOffset_min]);
  const inWindow = useMemo(() => events.filter((e) => e.start_ms >= win.from_ms), [events, win.from_ms]);
  const sum = useMemo(() => historySummary(inWindow), [inWindow]);
  const selectedId = picked !== null && inWindow.some((e) => e.id === picked) ? picked : defaultEventId(inWindow);
  const selected = inWindow.find((e) => e.id === selectedId) ?? null;
  const saved = Math.max(0, sum.baselineUnserved_kWh - sum.unserved_kWh);

  return (
    <section className="lumen-card px-4 pt-3.5 pb-4" data-testid="mobile-outage-history">
      <div className="lumen-eyebrow">Last 24 months</div>
      <h2 className="mt-0.5 text-h3 font-semibold">Outages and faults</h2>
      {inWindow.length === 0 ? (
        <p className="mt-3 rounded-xl border border-dashed border-line px-4 py-6 text-center text-small text-ink-2">
          No outages or faults in the last 24 months. When the grid next goes down, Lumen records what it did here.
        </p>
      ) : (
        <>
          <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3">
            <Stat label="Outages and faults" value={String(sum.count)} />
            <Stat label="Time without the grid" value={formatDuration(sum.hours)} />
            <Stat label="Unserved with Lumen" value={formatKwh(sum.unserved_kWh)} />
            <Stat
              label="Kept on by Lumen"
              value={formatKwh(saved)}
              note={saved >= 0.05 ? 'would have gone unserved' : 'battery alone was enough'}
            />
          </div>
          <ul className="mt-2 divide-y divide-line" data-testid="mobile-outage-list">
            {inWindow.slice(0, MAX_ROWS).map((e) => (
              <Row key={e.id} e={e} tz={tz} selected={e.id === selectedId} onSelect={() => setPicked(e.id)} />
            ))}
          </ul>
          {selected && (
            <div className="mt-3">
              <OutageDetail event={selected} names={names} tz={tz} />
            </div>
          )}
        </>
      )}
    </section>
  );
}
