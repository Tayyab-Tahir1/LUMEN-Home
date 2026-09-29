// Outage & fault history: cause names, counterfactual copy, table cell text, summary and timeline geometry.
import type { OutageCause, OutageEvent } from '../../../shared/contract';
import { formatKwh } from '../../../shared/format';

const MIN = 60_000;
/** Below this the "without Lumen" shortfall rounds to nothing and reads as the same outcome. */
const UNSERVED_EPS_KWH = 0.05;

export const CAUSE_LABEL: Record<OutageCause, string> = {
  storm: 'Storm',
  scheduled: 'Scheduled outage',
  emergency: 'Emergency cut',
  fault: 'Line fault',
  maintenance: 'Planned works',
  system: 'Grid event',
  manual: 'Unplanned',
};

export function causeLabel(cause: OutageCause): string {
  return CAUSE_LABEL[cause];
}

/**
 * Row/detail title. A console-started ("manual") outage always reads "Grid outage · Unplanned" (M5) — the engine
 * may still send a stale or scripted `label` (e.g. "Storm outage") for these, so the client owns this one title
 * rather than trusting it verbatim. Every other cause keeps the engine's own label.
 */
export function outageTitle(e: Pick<OutageEvent, 'cause' | 'label'>): string {
  return e.cause === 'manual' ? 'Grid outage' : e.label;
}

/** True when Lumen made a measurable difference to what the house could run. */
export function lumenMadeDifference(e: Pick<OutageEvent, 'baselineUnserved_kWh' | 'unserved_kWh'>): boolean {
  return e.baselineUnserved_kWh - e.unserved_kWh >= UNSERVED_EPS_KWH;
}

/** The detail panel headline comparing the outage with what would have happened without Lumen. */
export function counterfactualText(e: Pick<OutageEvent, 'baselineUnserved_kWh' | 'live'>): string {
  if (e.baselineUnserved_kWh >= UNSERVED_EPS_KWH) {
    const value = formatKwh(e.baselineUnserved_kWh);
    return e.live
      ? `So far, without Lumen, ${value} of your home's needs would have gone unserved`
      : `Without Lumen, ${value} of your home's needs would have gone unserved`;
  }
  return e.live
    ? 'So far without Lumen: the same outcome — the battery alone is covering it.'
    : 'Without Lumen: the same outcome — the battery alone covered it.';
}

/** "Without Lumen" table cell. */
export function withoutLumenCell(e: Pick<OutageEvent, 'baselineUnserved_kWh'>): string {
  return e.baselineUnserved_kWh >= UNSERVED_EPS_KWH ? `${formatKwh(e.baselineUnserved_kWh)} unserved` : 'Same outcome';
}

/** Readable name for an appliance id that is no longer in the live list ("washer_dryer" → "Washer dryer"). */
export function prettifyId(id: string): string {
  const words = id.replace(/[_-]+/g, ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function applianceNames(ids: readonly string[], names: ReadonlyMap<string, string>): string[] {
  return ids.map((id) => names.get(id) ?? prettifyId(id));
}

/** "Nothing", "Sauna", "Sauna, TV & media", "Sauna, TV & media +3". */
export function shedSummary(ids: readonly string[], names: ReadonlyMap<string, string>, show = 2): string {
  if (ids.length === 0) return 'Nothing';
  const list = applianceNames(ids, names);
  const head = list.slice(0, show).join(', ');
  return list.length > show ? `${head} +${list.length - show}` : head;
}

/** Initial selection: the live outage, else the one where Lumen mattered most, else the newest. */
export function defaultEventId(events: readonly OutageEvent[]): string | null {
  const live = events.find((e) => e.live);
  if (live) return live.id;
  let best: OutageEvent | null = null;
  for (const e of events) {
    if (lumenMadeDifference(e) && (!best || e.baselineUnserved_kWh > best.baselineUnserved_kWh)) best = e;
  }
  return best?.id ?? events[0]?.id ?? null;
}

export interface HistorySummary {
  count: number;
  hours: number;
  unserved_kWh: number;
  baselineUnserved_kWh: number;
  fromCar_kWh: number;
}

export function historySummary(events: readonly OutageEvent[]): HistorySummary {
  return events.reduce<HistorySummary>(
    (s, e) => ({
      count: s.count + 1,
      hours: s.hours + e.duration_h,
      unserved_kWh: s.unserved_kWh + e.unserved_kWh,
      baselineUnserved_kWh: s.baselineUnserved_kWh + e.baselineUnserved_kWh,
      fromCar_kWh: s.fromCar_kWh + e.fromEv_kWh,
    }),
    { count: 0, hours: 0, unserved_kWh: 0, baselineUnserved_kWh: 0, fromCar_kWh: 0 },
  );
}

// ---- dates in the household's own time zone (events span DST changes, so a fixed offset would drift) ----

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;
const formatters = new Map<string, Intl.DateTimeFormat>();

interface ZonedParts {
  year: string;
  month: number;
  day: string;
  hour: string;
  minute: string;
  weekday: string;
}

/** Calendar parts in `tz`; month names come from our own table so every engine prints "Sep", never "Sept". */
function zoned(ts_ms: number, tz: string): ZonedParts {
  let f = formatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-GB', {
      timeZone: tz, year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', weekday: 'short',
    });
    formatters.set(tz, f);
  }
  const p: Record<string, string> = {};
  for (const part of f.formatToParts(ts_ms)) p[part.type] = part.value;
  return {
    year: p.year ?? '', month: Number(p.month ?? 1), day: String(Number(p.day ?? 1)),
    hour: (p.hour ?? '00').padStart(2, '0'), minute: (p.minute ?? '00').padStart(2, '0'), weekday: (p.weekday ?? '').slice(0, 3),
  };
}

/** "18 Jan 2026". */
export function eventDate(ts_ms: number, tz: string): string {
  const p = zoned(ts_ms, tz);
  return `${p.day} ${MONTHS[p.month - 1] ?? ''} ${p.year}`;
}

/** "21:40". */
export function eventClock(ts_ms: number, tz: string): string {
  const p = zoned(ts_ms, tz);
  return `${p.hour}:${p.minute}`;
}

/** "Sun". */
export function eventWeekday(ts_ms: number, tz: string): string {
  return zoned(ts_ms, tz).weekday;
}

/** "21:40 – 04:46", or "21:40 – now" for a live outage. */
export function eventSpan(e: Pick<OutageEvent, 'start_ms' | 'end_ms'>, tz: string): string {
  return `${eventClock(e.start_ms, tz)} – ${e.end_ms === null ? 'now' : eventClock(e.end_ms, tz)}`;
}

// ---- timeline geometry ----

export interface MonthTick {
  t_ms: number;
  month: number; // 1–12
  year: number;
}

/** Local month starts (fixed offset is fine at month scale) from the month containing `from_ms` up to `to_ms`. */
export function monthTicks(from_ms: number, to_ms: number, utcOffset_min: number): MonthTick[] {
  const off = utcOffset_min * MIN;
  const d = new Date(from_ms + off);
  let y = d.getUTCFullYear();
  let m = d.getUTCMonth();
  const out: MonthTick[] = [];
  for (let guard = 0; guard < 400; guard++) {
    const t = Date.UTC(y, m, 1) - off;
    if (t > to_ms) break;
    if (t >= from_ms) out.push({ t_ms: t, month: m + 1, year: y });
    m += 1;
    if (m === 12) {
      m = 0;
      y += 1;
    }
  }
  return out;
}

/** Timeline window: the local month start 24 months before `now_ms` to the start of next month. */
export function timelineWindow(now_ms: number, utcOffset_min: number, months = 24): { from_ms: number; to_ms: number } {
  const off = utcOffset_min * MIN;
  const d = new Date(now_ms + off);
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth();
  return { from_ms: Date.UTC(y, m - months, 1) - off, to_ms: Date.UTC(y, m + 1, 1) - off };
}

/** Mark height for a duration: linear in hours on the longest event, with a floor so short faults stay visible. */
export function markHeight(duration_h: number, longest_h: number, minPx: number, maxPx: number): number {
  const top = Math.max(1, longest_h);
  const f = Math.min(1, Math.max(0, duration_h) / top);
  return minPx + (maxPx - minPx) * f;
}

/** DOM id of a table row, so a timeline click can scroll its row into view. */
export function outageRowId(id: string): string {
  return `outage-row-${id}`;
}
