// "How Lumen stretches your battery": the six shedding levels in plain words, marking where each scenario sits.
import clsx from 'clsx';
import type { ShedLevel } from '../../../shared/contract';
import { LevelPips } from './bits';
import { levelDetail, levelLabel, SHED_LEVELS, type ApplianceBrief } from './levels';
import type { Scenario, ScenarioKey } from './scenarios';

export interface LevelLadderProps {
  scenarios: readonly Scenario[];
  picked: ScenarioKey;
  appliances: readonly ApplianceBrief[];
  island: boolean;
}

export function LevelLadder({ scenarios, picked, appliances, island }: LevelLadderProps) {
  const pickedLevel: ShedLevel | undefined = scenarios.find((s) => s.key === picked)?.level;
  return (
    <section aria-labelledby="ladder-title" className="flex flex-col">
      <h3 id="ladder-title" className="text-small font-semibold">
        How Lumen stretches your battery
      </h3>
      <p className="mt-0.5 text-caption text-ink-2">
        Each step switches off a little more. Lumen stops at the first one that reaches the goal.
      </p>
      <ol className="mt-2.5 flex flex-col">
        {SHED_LEVELS.map((level) => {
          const here = scenarios.filter((s) => s.level === level);
          const active = level === pickedLevel;
          return (
            <li
              key={level}
              data-level={level}
              aria-current={active ? 'step' : undefined}
              className={clsx('grid grid-cols-[28px_minmax(0,1fr)] items-start gap-x-2.5 rounded-[10px] px-2 py-1.5', active && 'bg-surface-sunk')}
            >
              <LevelPips level={level} className="mt-[5px]" />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className={clsx('text-small', active ? 'font-semibold' : 'font-medium')}>{levelLabel(level)}</span>
                  <span className="ml-auto flex flex-wrap justify-end gap-1">
                    {here.map((s) => (
                      <span
                        key={s.key}
                        className={clsx('lumen-chip px-1.5 py-0 leading-4', s.key === picked ? 'border-transparent bg-ink text-surface' : 'bg-surface')}
                      >
                        {s.key === picked && island ? 'Now' : s.short}
                      </span>
                    ))}
                  </span>
                </div>
                <div className="text-caption text-ink-2">{levelDetail(level, appliances)}</div>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
