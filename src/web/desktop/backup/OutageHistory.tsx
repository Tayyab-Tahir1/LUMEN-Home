// Outage & fault history card: headline totals, 24-month timeline, table and the selected event's detail.
import { memo, useCallback, useMemo, useState } from 'react';
import type { OutageEvent } from '../../../shared/contract';
import { formatDuration, formatKwh } from '../../../shared/format';
import { Card } from '../../components/ui/Card';
import { Num } from '../../components/ui/Num';
import { defaultEventId, historySummary, outageRowId, timelineWindow } from './history';
import { OutageDetail } from './OutageDetail';
import { OutageTable } from './OutageTable';
import { OutageTimeline } from './OutageTimeline';

export interface OutageHistoryProps {
  events: readonly OutageEvent[];
  names: ReadonlyMap<string, string>;
  tz: string;
  utcOffset_min: number;
  /** Household-local calendar day ("2026-09-23"); keeps the card stable between 4 Hz snapshots. */
  today: string;
}

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="flex min-w-0 flex-col">
      <dt className="text-caption text-ink-2">{label}</dt>
      <dd className="mt-0.5">
        <Num value={value} className="text-h2 font-medium" />
        {note && <span className="ml-1.5 text-caption text-ink-2">{note}</span>}
      </dd>
    </div>
  );
}

function OutageHistoryImpl({ events, names, tz, utcOffset_min, today }: OutageHistoryProps) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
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

  const select = useCallback((id: string) => setPicked(id), []);
  const selectFromTimeline = useCallback((id: string) => {
    setPicked(id);
    document.getElementById(outageRowId(id))?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, []);
  const saved = Math.max(0, sum.baselineUnserved_kWh - sum.unserved_kWh);

  return (
    <Card eyebrow="Last 24 months" title="Outages and faults" data-testid="outage-history" bodyClassName="flex flex-col gap-5 px-5 pt-3 pb-5">
      {inWindow.length === 0 ? (
        <p className="rounded-[12px] border border-dashed border-line px-4 py-8 text-center text-small text-ink-2">
          No outages or faults in the last 24 months. When the grid next goes down, Lumen records what it did here.
        </p>
      ) : (
        <>
          <dl className="grid grid-cols-4 gap-6">
            <Stat label="Outages and faults" value={String(sum.count)} />
            <Stat label="Time without the grid" value={formatDuration(sum.hours)} />
            <Stat label="Unserved with Lumen" value={formatKwh(sum.unserved_kWh)} />
            <Stat
              label="Kept on by Lumen"
              value={formatKwh(saved)}
              note={saved >= 0.05 ? 'would have gone unserved without it' : 'the battery alone was enough'}
            />
          </dl>
          <OutageTimeline
            events={inWindow}
            from_ms={win.from_ms}
            to_ms={win.to_ms}
            now_ms={noon_ms}
            utcOffset_min={utcOffset_min}
            tz={tz}
            hoveredId={hoveredId}
            selectedId={selectedId}
            onHover={setHoveredId}
            onSelect={selectFromTimeline}
          />
          <OutageTable
            events={inWindow}
            names={names}
            tz={tz}
            hoveredId={hoveredId}
            selectedId={selectedId}
            onHover={setHoveredId}
            onSelect={select}
          />
          {selected && <OutageDetail event={selected} names={names} tz={tz} />}
        </>
      )}
    </Card>
  );
}

export const OutageHistory = memo(OutageHistoryImpl);
