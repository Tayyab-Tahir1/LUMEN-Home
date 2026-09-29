// Outage table: one keyboard-focusable row per event; click / Enter selects, hover and focus highlight the mark.
import clsx from 'clsx';
import { memo, type KeyboardEvent } from 'react';
import type { OutageEvent } from '../../../shared/contract';
import { formatDuration, formatKwh, formatPercent } from '../../../shared/format';
import { SmallNum } from './bits';
import { CAUSE_ICON } from './causeIcons';
import { causeLabel, eventClock, eventDate, eventWeekday, lumenMadeDifference, outageRowId, outageTitle, shedSummary, withoutLumenCell } from './history';

export interface OutageTableProps {
  events: readonly OutageEvent[];
  names: ReadonlyMap<string, string>;
  tz: string;
  hoveredId: string | null;
  selectedId: string | null;
  onHover: (id: string | null) => void;
  onSelect: (id: string) => void;
}

const kwhOrDash = (v: number): string => (v >= 0.05 ? formatKwh(v) : '—');

const HEAD = ['Date', 'What happened', 'Duration', 'From battery', 'From car', 'From solar', 'Switched off', 'Lowest battery', 'Without Lumen'] as const;
const NUMERIC = new Set<string>(['Duration', 'From battery', 'From car', 'From solar', 'Lowest battery']);

function moveFocus(from: HTMLElement, dir: 1 | -1): void {
  const next = (dir === 1 ? from.nextElementSibling : from.previousElementSibling) as HTMLElement | null;
  next?.focus();
}

function OutageTableImpl({ events, names, tz, hoveredId, selectedId, onHover, onSelect }: OutageTableProps) {
  const onKey = (e: KeyboardEvent<HTMLTableRowElement>, id: string): void => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onSelect(id);
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      moveFocus(e.currentTarget, e.key === 'ArrowDown' ? 1 : -1);
    }
  };
  return (
    <div className="lumen-scroll max-h-[372px] overflow-auto rounded-[12px] border border-line" data-testid="outage-table">
      <table className="w-full border-separate border-spacing-0 text-small" role="grid" aria-label="Outage and fault history">
        <thead>
          <tr>
            {HEAD.map((h) => (
              <th
                key={h}
                scope="col"
                className={clsx(
                  'sticky top-0 z-10 border-b border-line bg-surface-sunk px-2.5 py-2 align-bottom text-caption leading-tight font-medium text-ink-2 xl:px-3',
                  NUMERIC.has(h) ? 'text-right' : 'text-left',
                )}
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {events.map((e) => {
            const Icon = CAUSE_ICON[e.cause];
            const sel = e.id === selectedId;
            const hov = e.id === hoveredId;
            return (
              <tr
                key={e.id}
                id={outageRowId(e.id)}
                tabIndex={0}
                aria-selected={sel}
                data-testid="outage-row"
                data-event={e.id}
                onClick={() => onSelect(e.id)}
                onKeyDown={(ev) => onKey(ev, e.id)}
                onMouseEnter={() => onHover(e.id)}
                onMouseLeave={() => onHover(null)}
                onFocus={() => onHover(e.id)}
                onBlur={() => onHover(null)}
                className={clsx(
                  'cursor-pointer align-top transition-colors outline-offset-[-2px] [&>td]:border-b [&>td]:border-line [&:last-child>td]:border-b-0',
                  sel ? 'bg-[color-mix(in_srgb,var(--color-primary-ink)_12%,transparent)]' : hov && 'bg-surface-sunk',
                )}
              >
                <td className="relative px-2.5 py-2.5 xl:px-3 whitespace-nowrap">
                  {sel && <span className="absolute inset-y-1.5 left-0 w-[3px] rounded-r bg-[var(--color-primary-ink)]" aria-hidden />}
                  <div className="num font-mono">{eventDate(e.start_ms, tz)}</div>
                  <div className="text-caption text-ink-2">
                    {eventWeekday(e.start_ms, tz)} <span className="num font-mono">{eventClock(e.start_ms, tz)}</span>
                  </div>
                </td>
                <td className="min-w-[180px] px-2.5 py-2.5 xl:px-3">
                  <div className="flex items-start gap-2">
                    <Icon size={16} strokeWidth={1.75} aria-hidden className="mt-0.5 shrink-0 text-ink-2" />
                    <div className="min-w-0">
                      <div className="line-clamp-2 font-medium" title={outageTitle(e)}>
                        {outageTitle(e)}
                      </div>
                      <div className="text-caption text-ink-2">
                        {e.live ? (
                          <span className="inline-flex items-center gap-1.5 font-medium text-ink">
                            <span className="lumen-breathe h-2 w-2 rounded-full bg-crit" aria-hidden />
                            Happening now
                          </span>
                        ) : (
                          causeLabel(e.cause)
                        )}
                      </div>
                    </div>
                  </div>
                </td>
                <td className="px-2.5 py-2.5 xl:px-3 text-right whitespace-nowrap">
                  <SmallNum value={formatDuration(e.duration_h)} />
                  {e.live && <div className="text-caption text-ink-2">so far</div>}
                </td>
                <td className="px-2.5 py-2.5 xl:px-3 text-right whitespace-nowrap">
                  <SmallNum value={kwhOrDash(e.fromBattery_kWh)} />
                </td>
                <td className="px-2.5 py-2.5 xl:px-3 text-right whitespace-nowrap">
                  <SmallNum value={kwhOrDash(e.fromEv_kWh)} />
                </td>
                <td className="px-2.5 py-2.5 xl:px-3 text-right whitespace-nowrap">
                  <SmallNum value={kwhOrDash(e.fromPv_kWh)} />
                </td>
                <td className={clsx('max-w-[170px] truncate px-2.5 py-2.5 xl:px-3', e.shed.length === 0 && 'text-ink-2')} title={e.shed.length > 0 ? shedSummary(e.shed, names, 99) : undefined}>{shedSummary(e.shed, names)}</td>
                <td className="px-2.5 py-2.5 xl:px-3 text-right whitespace-nowrap">
                  <SmallNum value={formatPercent(e.minSoc_pct)} />
                </td>
                <td className={clsx('px-2.5 py-2.5 xl:px-3 whitespace-nowrap', lumenMadeDifference(e) ? 'font-medium' : 'text-ink-2')}>
                  {withoutLumenCell(e)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export const OutageTable = memo(OutageTableImpl);
