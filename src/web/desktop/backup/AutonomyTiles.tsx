// The three hero autonomy tiles: as it is → with smart shedding → with the car. Lumen's pick is emphasised.
import clsx from 'clsx';
import { Sparkles } from 'lucide-react';
import type { ShedGoal } from '../../../shared/contract';
import { formatDuration, formatPercent } from '../../../shared/format';
import { Num } from '../../components/ui/Num';
import { SUN_NOTE, autonomyText } from '../lib/autonomyScale';
import { GoalStatus, LevelChip, SmallNum } from './bits';
import { goalLine } from './goals';
import type { Scenario, ScenarioKey } from './scenarios';

export interface AutonomyTilesProps {
  scenarios: readonly Scenario[];
  picked: ScenarioKey;
  island: boolean;
  goal: ShedGoal;
  goal_ms: number | null;
  computed_ms: number;
  utcOffset_min: number;
  battery_pct: number;
}

function GainLine({ s, shedLevel, battery_pct }: { s: Scenario; shedLevel: number; battery_pct: number }) {
  if (s.gain_h === null) {
    return (
      <>
        From the battery at <SmallNum value={formatPercent(battery_pct)} className="text-ink" />
      </>
    );
  }
  if (s.gain_h >= 1 / 60) {
    return (
      <>
        <SmallNum value={`+${formatDuration(s.gain_h)}`} className="text-ink" />
        {s.capped ? ' or more' : ''}
        {s.key === 'car' ? ' from the car' : ' from switching off'}
      </>
    );
  }
  if (s.key === 'car' && s.level < shedLevel) return <>{s.level === 0 ? 'Same time, with nothing switched off' : 'Same time, with less switched off'}</>;
  if (s.key === 'shed' && s.level === 0) return <>Nothing needs switching off</>;
  return null;
}

export function AutonomyTiles({ scenarios, picked, island, goal, goal_ms, computed_ms, utcOffset_min, battery_pct }: AutonomyTilesProps) {
  return (
    <ol className="grid grid-cols-3 gap-3" aria-label="How long your home keeps running">
      {scenarios.map((s) => {
        const isPick = s.key === picked;
        const line = goalLine(goal, goal_ms, s.reached, s.hours, computed_ms, utcOffset_min);
        return (
          <li
            key={s.key}
            data-testid={`autonomy-${s.key}`}
            data-picked={isPick || undefined}
            className={clsx(
              'relative flex min-w-0 flex-col rounded-[14px] border px-4 pt-3.5 pb-4 transition-colors',
              isPick ? 'border-transparent bg-surface' : 'border-line bg-surface-sunk/60',
            )}
            style={isPick ? { boxShadow: '0 0 0 2px var(--color-primary-ink), 0 12px 28px -18px rgb(0 0 0 / 0.45)' } : undefined}
          >
            <div className="flex items-center gap-2">
              <h3 className="text-small font-medium text-ink-2">{s.label}</h3>
              {isPick && (
                <span className="ml-auto inline-flex items-center gap-1 rounded-full border border-line bg-surface px-2 py-px text-caption font-medium">
                  <Sparkles size={13} strokeWidth={1.75} aria-hidden style={{ color: 'var(--color-copper)' }} />
                  {island ? 'Running now' : "Lumen's pick"}
                </span>
              )}
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <Num value={autonomyText(s.hours, s.reached)} className="text-[44px] leading-none font-medium tracking-[-0.02em] xl:text-hero" />
              {s.capped && <span className="text-caption text-ink-2">{SUN_NOTE}</span>}
            </div>
            <div className="mt-1.5 h-[18px] text-caption text-ink-2">
              <GainLine s={s} shedLevel={scenarios[1]?.level ?? 0} battery_pct={battery_pct} />
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-small">
              <LevelChip level={s.level} />
              {line && <GoalStatus reached={line.reached} text={line.text} />}
            </div>
            <p className="mt-2.5 text-caption text-ink-2">{s.blurb}</p>
          </li>
        );
      })}
    </ol>
  );
}
