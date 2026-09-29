// Decision-feed timestamps relative to the household's clock (simulation time, not wall time).
import { localClock, localParts } from '../../../shared/format';

const MIN = 60_000;
const HOUR = 60 * MIN;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

/** "just now", "12 min ago", "3 h ago", "Yesterday 21:05", "11 Sep 14:02"; future times read "in 25 min". */
export function relativeTime(ts_ms: number, now_ms: number, utcOffset_min: number): string {
  const diff = now_ms - ts_ms;
  if (diff < 0) {
    const ahead = -diff;
    if (ahead < MIN) return 'just now';
    if (ahead < HOUR) return `in ${Math.round(ahead / MIN)} min`;
    return `at ${localClock(ts_ms, utcOffset_min)}`;
  }
  if (diff < MIN) return 'just now';
  const then = localParts(ts_ms, utcOffset_min);
  const now = localParts(now_ms, utcOffset_min);
  const dayNumber = (p: { year: number; month: number; day: number }): number => Date.UTC(p.year, p.month - 1, p.day) / (24 * HOUR);
  const daysBack = dayNumber(now) - dayNumber(then);
  // A card can be under an hour old and still fall before local midnight (e.g. 23:35 read at 00:20) — the date
  // prefix depends on the calendar day it happened on, not on how long ago that was.
  if (daysBack === 0) {
    if (diff < HOUR) return `${Math.floor(diff / MIN)} min ago`;
    return `${Math.floor(diff / HOUR)} h ago`;
  }
  if (daysBack === 1) return `Yesterday ${localClock(ts_ms, utcOffset_min)}`;
  return `${then.day} ${MONTHS[then.month - 1] ?? ''} ${localClock(ts_ms, utcOffset_min)}`;
}
