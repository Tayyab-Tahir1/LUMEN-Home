// Shared, honest (linear) scale for the three autonomy bars, with the goal marked on the same axis, plus the
// wording for values at the engine's 72 h look-ahead.
import type { ShedGoal } from '../../../shared/contract';
import { formatDuration } from '../../../shared/format';

/** Axis maxima the bars snap to, in hours (the engine caps autonomy at 72 h). */
export const AUTONOMY_STEPS_H = [6, 12, 18, 24, 36, 48, 72] as const;
export const AUTONOMY_CAP_H = 72;

export interface AutonomyScale {
  max_h: number;
  /** 0–1 position of a duration on the bar. */
  fraction: (h: number) => number;
  /** Tick hours for the axis under the bars. */
  ticks: number[];
}

export function autonomyScale(levels_h: readonly number[], goal_h: number | null): AutonomyScale {
  const finite = levels_h.filter((h) => Number.isFinite(h) && h > 0);
  const want = Math.max(1, ...finite, goal_h !== null && Number.isFinite(goal_h) ? goal_h : 0) * 1.06;
  const max_h = AUTONOMY_STEPS_H.find((s) => s >= Math.min(want, AUTONOMY_CAP_H)) ?? AUTONOMY_CAP_H;
  const tickStep = max_h <= 12 ? 3 : max_h <= 24 ? 6 : max_h <= 48 ? 12 : 24;
  const ticks: number[] = [];
  for (let t = 0; t <= max_h + 1e-9; t += tickStep) ticks.push(t);
  return {
    max_h,
    fraction: (h: number) => (Number.isFinite(h) ? Math.min(1, Math.max(0, h / max_h)) : 0),
    ticks,
  };
}

/** Hours from now until the goal time, or null when the goal has no time (e.g. "as long as possible"). */
export function hoursUntil(goal_ms: number | null, now_ms: number): number | null {
  if (goal_ms === null) return null;
  return Math.max(0, (goal_ms - now_ms) / 3_600_000);
}

/** Note shown beside a value that hit the look-ahead with the goal reached. */
export const SUN_NOTE = 'sun keeps it going';

/** True at the engine's 72 h look-ahead with the goal reached — used for the "3 d+" number format regardless
 *  of which goal is active. */
function hitsLookahead(hours: number, reaches: boolean): boolean {
  return reaches && hours >= AUTONOMY_CAP_H - 1e-6;
}

/** True when the engine stopped at its 72 h look-ahead with the sunrise goal reached: solar keeps the home going.
 *  Only meaningful for the 'sunrise' goal — reaching the cap while aiming for a restore time or the 72 h max is
 *  not "the sun keeps it going" (e.g. the goal fell back to the 72 h cap because of snow). */
export function sunKeepsGoing(hours: number, reaches: boolean, goal: ShedGoal): boolean {
  return goal === 'sunrise' && hitsLookahead(hours, reaches);
}

/** "3 d+" at the look-ahead with the goal reached, otherwise the plain duration ("2 d 14 h"); never "72 h 0 min". */
export function autonomyText(hours: number, reaches: boolean): string {
  return hitsLookahead(hours, reaches) ? '3 d+' : formatDuration(Math.min(hours, AUTONOMY_CAP_H));
}
