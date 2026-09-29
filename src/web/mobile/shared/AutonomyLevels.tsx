// The three autonomy scenarios (as it is → smart shedding → + the car) as stacked rows: the phone is too narrow
// for the desktop's side-by-side tiles, so each level gets a full-width row instead. Shared by the Home tab's
// compact card and the Backup tab's full autonomy card.
import { Sparkles } from 'lucide-react';
import type { ShedGoal } from '../../../shared/contract';
import { formatDuration } from '../../../shared/format';
import { LevelChip } from '../../desktop/backup/bits';
import { goalLine } from '../../desktop/backup/goals';
import type { Scenario, ScenarioKey } from '../../desktop/backup/scenarios';
import { autonomyText, SUN_NOTE } from '../../desktop/lib/autonomyScale';
import { Num } from '../../components/ui/Num';

export interface AutonomyLevelsGoal {
  goal: ShedGoal;
  goal_ms: number | null;
  computed_ms: number;
  utcOffset_min: number;
}

export interface AutonomyLevelsProps {
  scenarios: readonly Scenario[];
  picked: ScenarioKey;
  /** When given, each row also states whether it reaches the goal (Backup tab only). */
  goal?: AutonomyLevelsGoal;
}

function GainLine({ s }: { s: Scenario }) {
  if (s.gain_h === null || s.gain_h < 1 / 60) return null;
  const source = s.key === 'car' ? 'from the car' : 'from switching off';
  return (
    <p className="mt-0.5 text-caption text-ink-2">
      +{formatDuration(s.gain_h)}
      {s.capped ? ' or more' : ''} {source}
    </p>
  );
}

export function AutonomyLevels({ scenarios, picked, goal }: AutonomyLevelsProps) {
  return (
    <ol className="flex flex-col divide-y divide-line" aria-label="How long your home keeps running">
      {scenarios.map((s) => {
        const isPick = s.key === picked;
        const line = goal ? goalLine(goal.goal, goal.goal_ms, s.reached, s.hours, goal.computed_ms, goal.utcOffset_min) : null;
        return (
          <li
            key={s.key}
            data-testid={`mobile-autonomy-${s.key}`}
            data-picked={isPick || undefined}
            className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0"
          >
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 text-small font-medium text-ink-2">
                {s.label}
                {isPick && <Sparkles size={13} strokeWidth={1.75} className="text-copper" aria-hidden />}
              </div>
              <LevelChip level={s.level} className="mt-1.5" />
              {line && <p className="mt-1 text-caption text-ink-2">{line.text}</p>}
              <GainLine s={s} />
            </div>
            <div className="shrink-0 text-right">
              <Num value={autonomyText(s.hours, s.reached)} className="text-[26px] font-medium tracking-[-0.02em]" />
              {s.capped && <div className="text-caption text-ink-2">{SUN_NOTE}</div>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
