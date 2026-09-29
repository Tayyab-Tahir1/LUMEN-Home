// The three autonomy numbers on one honest linear scale, with the goal instant as a vertical line across all bars.
import clsx from 'clsx';
import { formatDuration } from '../../../shared/format';
import { Legend } from '../../components/ui/legend';
import type { LegendItem } from '../../components/ui/legendData';
import { autonomyScale, autonomyText } from '../lib/autonomyScale';
import { SmallNum } from './bits';
import type { GoalMarker } from './goals';
import type { Scenario, ScenarioKey } from './scenarios';

export interface AutonomyBarsProps {
  scenarios: readonly Scenario[];
  picked: ScenarioKey;
  /** Hours from the autonomy computation to the goal instant; null hides the goal line. */
  goal_h: number | null;
  goalLabel: GoalMarker | null;
}

const ROW_PX = 30;
/** Height of the tick row under the bars (mt-1.5 + h-4); the goal line stops above it. */
const TICKS_PX = 22;
const pct = (f: number): string => `${(f * 100).toFixed(3)}%`;
const grow = { transition: 'width var(--duration-normal) var(--ease-out-expo)' } as const;

function tickLabel(h: number): string {
  return h === 0 ? 'Now' : formatDuration(h);
}

export function AutonomyBars({ scenarios, picked, goal_h, goalLabel }: AutonomyBarsProps) {
  const scale = autonomyScale(scenarios.map((s) => s.hours), goal_h);
  const shed = scenarios.find((s) => s.key === 'shed');
  const goalF = goal_h !== null && goalLabel ? scale.fraction(goal_h) : null;
  const legend: LegendItem[] = [
    { key: 'battery', label: 'Battery and solar', color: 'var(--color-battery)' },
    { key: 'ev', label: 'Extra from the car', color: 'var(--color-ev)' },
  ];
  if (goalF !== null) legend.push({ key: 'goal', label: 'Goal', color: 'var(--color-ink)', shape: 'dash' });
  const rows = { gridTemplateRows: `repeat(${scenarios.length}, ${ROW_PX}px)` };

  return (
    <figure className="flex flex-col" aria-label="Autonomy compared on one scale">
      <div className="grid grid-cols-[112px_minmax(0,1fr)_92px] gap-x-3 pt-7">
        <ul className="grid text-small" style={rows}>
          {scenarios.map((s) => (
            <li key={s.key} className={clsx('self-center truncate', s.key === picked ? 'font-semibold text-ink' : 'text-ink-2')}>
              {s.short}
            </li>
          ))}
        </ul>
        <div className="relative">
          <div className="grid" style={rows} aria-hidden>
            {scenarios.map((s) => {
              const f = scale.fraction(s.hours);
              const base = s.key === 'car' && shed ? Math.min(f, scale.fraction(shed.hours)) : f;
              return (
                <div key={s.key} className="relative h-3 self-center overflow-hidden rounded-full bg-surface-sunk" style={{ boxShadow: 'inset 0 0 0 1px var(--color-line)' }}>
                  <span className="absolute inset-y-0 left-0 rounded-full" style={{ ...grow, width: pct(f), background: 'var(--color-ev)' }} />
                  <span className="absolute inset-y-0 left-0 rounded-full" style={{ ...grow, width: pct(base), background: 'var(--color-battery)' }} />
                </div>
              );
            })}
          </div>
          {goalF !== null && (
            <div
              className="pointer-events-none absolute -top-7 flex flex-col items-center"
              style={{ left: pct(goalF), bottom: TICKS_PX, transform: 'translateX(-50%)' }}
              aria-hidden
            >
              <span
                className={clsx(
                  'rounded-full border border-line bg-surface px-2 text-caption leading-[18px] font-medium whitespace-nowrap text-ink',
                  goalF > 0.8 && '-translate-x-[38%]',
                  goalF < 0.2 && 'translate-x-[38%]',
                )}
              >
                {goalLabel?.name} <span className="num font-mono font-normal">{goalLabel?.at}</span>
              </span>
              <span className="mt-0.5 w-0 flex-1 border-l-[1.5px] border-dashed" style={{ borderColor: 'var(--color-ink)' }} />
            </div>
          )}
          <div className="relative mt-1.5 h-4 text-caption text-ink-2" aria-hidden>
            {scale.ticks.map((t, i) => (
              <span
                key={t}
                className="num absolute top-0 font-mono whitespace-nowrap"
                style={{
                  left: pct(scale.fraction(t)),
                  transform: i === 0 ? 'none' : i === scale.ticks.length - 1 ? 'translateX(-100%)' : 'translateX(-50%)',
                }}
              >
                {tickLabel(t)}
              </span>
            ))}
          </div>
        </div>
        <ul className="grid text-right text-small" style={rows}>
          {scenarios.map((s) => (
            <li key={s.key} className={clsx('self-center', s.key === picked ? 'font-medium text-ink' : 'text-ink-2')}>
              <SmallNum value={autonomyText(s.hours, s.reached)} />
            </li>
          ))}
        </ul>
      </div>
      <figcaption className="mt-3">
        <Legend items={legend} />
      </figcaption>
    </figure>
  );
}
