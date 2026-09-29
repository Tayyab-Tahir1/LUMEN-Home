// Small time helpers for charts: household-local labels for UTC epoch timestamps.
import { localParts } from '../../../shared/format';

const pad2 = (n: number): string => String(n).padStart(2, '0');

/** "18:00" for a timestamp in the household's local time. */
export function hourLabel(ts_ms: number, utcOffset_min: number): string {
  const p = localParts(ts_ms, utcOffset_min);
  return `${pad2(p.hour)}:${pad2(p.minute)}`;
}

/** Timestamps of each series point. */
export function seriesTimes(t0_ms: number, step_min: number, n: number): number[] {
  return Array.from({ length: n }, (_, i) => t0_ms + i * step_min * 60_000);
}

/** Epoch ms of the next whole local hour at or after `ts_ms` that is a multiple of `everyH`. */
export function nextLocalTick(ts_ms: number, utcOffset_min: number, everyH: number): number {
  const off = utcOffset_min * 60_000;
  const step = everyH * 3_600_000;
  return Math.ceil((ts_ms + off) / step) * step - off;
}

/** Local-hour ticks between two timestamps. */
export function localTicks(from_ms: number, to_ms: number, utcOffset_min: number, everyH: number): number[] {
  const out: number[] = [];
  for (let t = nextLocalTick(from_ms, utcOffset_min, everyH); t <= to_ms; t += everyH * 3_600_000) out.push(t);
  return out;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

/** "Sep" for "2026-09"; "Sep 26" when `withYear`. */
export function monthLabel(month: string, withYear = false): string {
  const [y, m] = month.split('-');
  const name = MONTHS[Number(m) - 1] ?? month;
  return withYear ? `${name} ${String(y).slice(2)}` : name;
}

/** "23 Sep" for "2026-09-23". */
export function dayLabel(date: string): string {
  const [, m, d] = date.split('-');
  return `${Number(d)} ${MONTHS[Number(m) - 1] ?? ''}`;
}
