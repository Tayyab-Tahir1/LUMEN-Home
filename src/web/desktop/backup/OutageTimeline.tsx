// 24-month outage strip: month ticks, one mark per event at its start (height = duration), live event emphasised.
import { memo } from 'react';
import type { OutageEvent } from '../../../shared/contract';
import { formatDuration } from '../../../shared/format';
import { TooltipCard } from '../../components/charts/chartKit';
import { causeLabel, eventDate, eventSpan, markHeight, monthTicks, withoutLumenCell } from './history';
import { useElementWidth } from './useElementWidth';

export interface OutageTimelineProps {
  events: readonly OutageEvent[];
  from_ms: number;
  to_ms: number;
  now_ms: number;
  utcOffset_min: number;
  tz: string;
  hoveredId: string | null;
  selectedId: string | null;
  onHover: (id: string | null) => void;
  onSelect: (id: string) => void;
}

const H = 118;
const AXIS_Y = 78;
const MARK_W = 6;
const MIN_MARK = 7;
const MAX_MARK = 56;
const PAD_X = 8;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;
const TIP_W = 250;

function markFill(e: OutageEvent, hovered: boolean, selected: boolean): string {
  if (e.live) return 'var(--color-crit)';
  if (selected) return 'var(--color-primary-ink)';
  if (hovered) return 'var(--color-ink)';
  return 'color-mix(in srgb, var(--color-ink-2) 70%, transparent)';
}

function OutageTimelineImpl(p: OutageTimelineProps) {
  const [ref, width] = useElementWidth<HTMLDivElement>();
  const span = Math.max(1, p.to_ms - p.from_ms);
  const inner = Math.max(0, width - 2 * PAD_X);
  const x = (t: number): number => PAD_X + ((t - p.from_ms) / span) * inner;
  const visible = p.events.filter((e) => e.start_ms >= p.from_ms && e.start_ms <= p.to_ms);
  const longest = visible.reduce((m, e) => Math.max(m, e.duration_h), 0);
  const ticks = monthTicks(p.from_ms, p.to_ms, p.utcOffset_min);
  const hovered = p.hoveredId ? visible.find((e) => e.id === p.hoveredId) ?? null : null;
  // draw the highlighted marks last so they sit on top of neighbours
  const order = [...visible].sort((a, b) => Number(a.id === p.hoveredId || a.id === p.selectedId || a.live) - Number(b.id === p.hoveredId || b.id === p.selectedId || b.live));

  return (
    <div ref={ref} className="relative" data-testid="outage-timeline">
      {width > 0 && (
        <svg width={width} height={H} role="img" aria-label={`${visible.length} outages over the last 24 months`} className="block overflow-visible">
          <line x1={PAD_X} x2={width - PAD_X} y1={AXIS_Y} y2={AXIS_Y} stroke="var(--color-line)" strokeWidth={1} />
          {ticks.map((t) => {
            const tx = x(t.t_ms);
            const quarter = t.month % 3 === 1;
            return (
              <g key={t.t_ms} aria-hidden>
                {t.month === 1 && <line x1={tx} x2={tx} y1={10} y2={AXIS_Y} stroke="var(--color-grid-line)" strokeWidth={1} />}
                <line x1={tx} x2={tx} y1={AXIS_Y} y2={AXIS_Y + (quarter ? 6 : 3)} stroke="var(--color-line)" strokeWidth={1} />
                {quarter && (
                  <text x={tx} y={AXIS_Y + 19} textAnchor="middle" fontSize={11} fontFamily="var(--font-mono)" fill="var(--color-ink-2)">
                    {MONTHS[t.month - 1]}
                  </text>
                )}
                {t.month === 1 && (
                  <text x={tx} y={AXIS_Y + 34} textAnchor="middle" fontSize={11} fontWeight={500} fontFamily="var(--font-mono)" fill="var(--color-ink)">
                    {t.year}
                  </text>
                )}
              </g>
            );
          })}
          <g aria-hidden>
            <line x1={x(p.now_ms)} x2={x(p.now_ms)} y1={10} y2={AXIS_Y} stroke="var(--color-ink-2)" strokeWidth={1} strokeDasharray="2 3" />
            <text x={x(p.now_ms)} y={6} textAnchor="end" fontSize={11} fontFamily="var(--font-sans)" fill="var(--color-ink-2)">
              Today
            </text>
          </g>
          {order.map((e) => {
            const h = markHeight(e.duration_h, longest, MIN_MARK, MAX_MARK);
            const cx = x(e.start_ms);
            const isHover = e.id === p.hoveredId;
            const isSel = e.id === p.selectedId;
            return (
              <g
                key={e.id}
                data-testid="outage-mark"
                data-event={e.id}
                className="cursor-pointer"
                onMouseEnter={() => p.onHover(e.id)}
                onMouseLeave={() => p.onHover(null)}
                onClick={() => p.onSelect(e.id)}
              >
                <rect x={cx - 8} y={AXIS_Y - MAX_MARK - 6} width={16} height={MAX_MARK + 6} fill="transparent" />
                {(isSel || isHover) && (
                  <rect x={cx - MARK_W / 2 - 3} y={AXIS_Y - h - 3} width={MARK_W + 6} height={h + 3} rx={4} fill="none" stroke={markFill(e, isHover, isSel)} strokeWidth={1.25} opacity={0.6} />
                )}
                <rect x={cx - MARK_W / 2} y={AXIS_Y - h} width={MARK_W} height={h} rx={2} fill={markFill(e, isHover, isSel)} />
                {e.live && (
                  <>
                    <circle cx={cx} cy={AXIS_Y - h - 9} r={4} fill="var(--color-crit)" className="lumen-breathe" />
                    <text x={cx - 8} y={AXIS_Y - h - 5} textAnchor="end" fontSize={11} fontWeight={600} fontFamily="var(--font-sans)" fill="var(--color-ink)">
                      Now
                    </text>
                  </>
                )}
              </g>
            );
          })}
        </svg>
      )}
      {hovered && width > 0 && (
        <div
          className="pointer-events-none absolute z-20"
          style={{ left: Math.min(Math.max(0, x(hovered.start_ms) - TIP_W / 2), width - TIP_W), bottom: H - AXIS_Y + MAX_MARK + 14, width: TIP_W }}
          role="presentation"
        >
          <TooltipCard
            title={`${eventDate(hovered.start_ms, p.tz)} · ${eventSpan(hovered, p.tz)}`}
            rows={[
              { key: 'what', label: causeLabel(hovered.cause), value: formatDuration(hovered.duration_h) },
              { key: 'without', label: 'Without Lumen', value: withoutLumenCell(hovered) },
            ]}
            footer={hovered.label}
          />
        </div>
      )}
    </div>
  );
}

export const OutageTimeline = memo(OutageTimelineImpl);
