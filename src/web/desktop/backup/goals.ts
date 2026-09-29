// Backup goal copy: selector options, the per-tile "reaches the goal" line and the selected goal's explanation.
import type { ShedGoal } from '../../../shared/contract';
import { formatDuration, localClock, localDate } from '../../../shared/format';

const HOUR = 3_600_000;

export const GOAL_OPTIONS: ReadonlyArray<{ value: ShedGoal; label: string; hint: string }> = [
  { value: 'sunrise', label: 'Sunrise', hint: 'Last until solar can carry the house again' },
  { value: 'restore', label: 'Grid restore', hint: "Last until the grid's announced restore time" },
  { value: 'max', label: 'As long as possible', hint: 'Keep critical loads running as long as possible' },
];

export const GOAL_TOAST: Record<ShedGoal, string> = {
  sunrise: 'Backup goal: reach sunrise',
  restore: "Backup goal: reach the grid's restore time",
  max: 'Backup goal: as long as possible',
};

/** "08:06" when the goal is within a day of `from_ms`, else "Fri 08:06". */
export function goalClock(goal_ms: number, from_ms: number, utcOffset_min: number): string {
  const clock = localClock(goal_ms, utcOffset_min);
  if (goal_ms - from_ms < 24 * HOUR) return clock;
  return `${localDate(goal_ms, utcOffset_min).split(' ')[0] ?? ''} ${clock}`;
}

export interface GoalMarker {
  name: string;
  at: string;
}

/**
 * Name and time of the goal instant for the bar chart marker ("Solar takes over" · "08:06"). The engine's sunrise goal
 * is the first time solar carries the essentials again, which a cloud gap can move to the afternoon, so it is named for
 * what it means rather than for the sun.
 */
export function goalMarker(goal: ShedGoal, goal_ms: number | null, from_ms: number, utcOffset_min: number): GoalMarker | null {
  if (goal === 'max' || goal_ms === null) return null;
  return { name: goal === 'sunrise' ? 'Solar takes over' : 'Grid back', at: goalClock(goal_ms, from_ms, utcOffset_min) };
}

export interface GoalLine {
  reached: boolean;
  text: string;
}

/**
 * The line under each autonomy tile: "Lasts until solar takes over, 08:06" / "Runs out 3 h 10 min before solar
 * takes over"; restore goal: "Lasts until the grid is back, 22:40". Goal "max" has no line.
 */
export function goalLine(
  goal: ShedGoal,
  goal_ms: number | null,
  reached: boolean,
  hours: number,
  from_ms: number,
  utcOffset_min: number,
): GoalLine | null {
  if (goal === 'max' || goal_ms === null) return null;
  const at = goalClock(goal_ms, from_ms, utcOffset_min);
  const until = goal === 'sunrise' ? 'solar takes over' : 'the grid is back';
  if (reached) return { reached, text: `Lasts until ${until}, ${at}` };
  const gap_h = (goal_ms - from_ms) / HOUR - hours;
  return { reached, text: gap_h >= 1 / 60 ? `Runs out ${formatDuration(gap_h)} before ${until}` : `Runs out just before ${until}` };
}

/** One sentence explaining the selected goal, including the fallback when no restore time is known. */
export function goalDescription(
  selected: ShedGoal,
  effective: ShedGoal,
  goal_ms: number | null,
  from_ms: number,
  utcOffset_min: number,
): string {
  const at = goal_ms !== null ? goalClock(goal_ms, from_ms, utcOffset_min) : null;
  if (selected === 'max') {
    return 'Lumen switches off whatever it takes to keep the critical loads running as long as possible, up to 3 days.';
  }
  if (selected === 'restore' && effective !== 'restore') {
    return 'No restore time is announced yet, so Lumen aims for sunrise until the grid operator gives one.';
  }
  if (selected === 'restore') {
    return `Lumen stretches the battery to the grid's announced restore time${at ? `, ${at}` : ''}, and switches off no more than that needs.`;
  }
  return `Lumen keeps the house going until solar can carry it again${at ? `, around ${at}` : ''}, and switches off no more than that needs.`;
}
