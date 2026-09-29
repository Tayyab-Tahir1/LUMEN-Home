// Pure calendar helpers: EU daylight-saving rule, local wall-clock parts and day-type anchors.
// No Intl and no Date.now(): only the UTC arithmetic of the Date object is used.
import type { CityId, DayType } from '../shared/contract';

export const MIN_MS = 60_000;
export const HOUR_MS = 3_600_000;
export const DAY_MS = 86_400_000;

/** Standard (winter) UTC offsets. Ukraine follows the EU switch dates. */
const STD_OFFSET_MIN: Record<CityId, number> = { tallinn: 120, helsinki: 120, lviv: 120, valencia: 60 };

/** Day-type anchors, all in the past: Wed 2026-09-23, Wed 2026-06-17, Mon 2025-12-15. */
export const ANCHOR: Record<DayType, string> = { average: '2026-09-23', summer: '2026-06-17', winter: '2025-12-15' };

/** 01:00 UTC on the last Sunday of the given month (EU switch instant). */
function lastSundayUtc(year: number, month0: number): number {
  const last = new Date(Date.UTC(year, month0 + 1, 0));
  return Date.UTC(year, month0, last.getUTCDate() - last.getUTCDay(), 1);
}

export function isDst(ts: number): boolean {
  const y = new Date(ts).getUTCFullYear();
  return ts >= lastSundayUtc(y, 2) && ts < lastSundayUtc(y, 9);
}

export function utcOffsetMin(city: CityId, ts: number): number {
  return STD_OFFSET_MIN[city] + (isDst(ts) ? 60 : 0);
}

export interface LocalTime {
  y: number;
  m: number; // 1..12
  d: number;
  hour: number; // fractional local hour 0..24
  dow: number; // 0 = Sunday
  doy: number; // 1..366
  date: string; // YYYY-MM-DD
  offsetMin: number;
}

const pad = (n: number): string => (n < 10 ? `0${n}` : String(n));

export function dateStr(y: number, m: number, d: number): string {
  return `${y}-${pad(m)}-${pad(d)}`;
}

export function local(ts: number, city: CityId): LocalTime {
  const offsetMin = utcOffsetMin(city, ts);
  const t = new Date(ts + offsetMin * MIN_MS);
  const y = t.getUTCFullYear();
  const m = t.getUTCMonth() + 1;
  const d = t.getUTCDate();
  const hour = t.getUTCHours() + t.getUTCMinutes() / 60 + t.getUTCSeconds() / 3600 + t.getUTCMilliseconds() / HOUR_MS;
  const doy = Math.floor((Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 1)) / DAY_MS) + 1;
  return { y, m, d, hour, dow: t.getUTCDay(), doy, date: dateStr(y, m, d), offsetMin };
}

export function parseDate(date: string): { y: number; m: number; d: number } {
  const [y = 1970, m = 1, d = 1] = date.split('-').map(Number);
  return { y, m, d };
}

/** UTC epoch of a local wall-clock time on a local date (DST-aware). */
export function localToUtc(date: string, hour: number, city: CityId): number {
  const { y, m, d } = parseDate(date);
  const wall = Date.UTC(y, m - 1, d) + hour * HOUR_MS;
  const guess = wall - utcOffsetMin(city, wall - STD_OFFSET_MIN[city] * MIN_MS) * MIN_MS;
  const off = utcOffsetMin(city, guess);
  return wall - off * MIN_MS;
}

export function addDays(date: string, n: number): string {
  const { y, m, d } = parseDate(date);
  const t = new Date(Date.UTC(y, m - 1, d) + n * DAY_MS);
  return dateStr(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

export function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function dayOfWeek(date: string): number {
  const { y, m, d } = parseDate(date);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function dayOfYear(date: string): number {
  const { y, m, d } = parseDate(date);
  return Math.floor((Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 1)) / DAY_MS) + 1;
}

/** Local midnight (start of the local day containing ts). */
export function localMidnight(ts: number, city: CityId): number {
  return localToUtc(local(ts, city).date, 0, city);
}

/** Next instant strictly after ts whose local hour equals `hour` (≤ 24 h ahead). */
export function nextLocal(ts: number, city: CityId, hour: number): number {
  const today = local(ts, city).date;
  const cand = localToUtc(today, hour, city);
  return cand > ts ? cand : localToUtc(addDays(today, 1), hour, city);
}

/** 'HH:MM' for a timestamp in the city's local time. */
export function hhmm(ts: number, city: CityId): string {
  const h = local(ts, city).hour;
  const mins = Math.round(h * 60) % 1440;
  return `${pad(Math.floor(mins / 60))}:${pad(mins % 60)}`;
}

/** 'YYYY-MM' of a local date. */
export function monthKey(date: string): string {
  return date.slice(0, 7);
}

export function isWeekend(dow: number): boolean {
  return dow === 0 || dow === 6;
}

/** Parse 'HH:MM' → fractional hour, or null when malformed. */
export function parseHhmm(s: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(s);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return h + min / 60;
}
