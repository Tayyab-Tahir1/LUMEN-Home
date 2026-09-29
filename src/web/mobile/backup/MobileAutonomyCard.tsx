// Autonomy + backup goal for the Backup tab: the same three levels as the Home tab's card, plus the goal picker
// that controls what "reaches the goal" means for each of them.
import type { Settings, ShedGoal, SimSnapshot } from '../../../shared/contract';
import { Segmented } from '../../components/ui/controls';
import { useCommand } from '../../components/ui/useCommand';
import { carBackupState } from '../../desktop/backup/car';
import { GOAL_OPTIONS, GOAL_TOAST, goalDescription } from '../../desktop/backup/goals';
import { buildScenarios, pickedScenario } from '../../desktop/backup/scenarios';
import { useHeldValue } from '../../desktop/backup/useHeldValue';
import { AutonomyLevels } from '../shared/AutonomyLevels';

export interface MobileAutonomyCardProps {
  snap: SimSnapshot;
  settings: Settings;
  island: boolean;
}

export function MobileAutonomyCard({ snap, settings, island }: MobileAutonomyCardProps) {
  const a = snap.autonomy;
  const car = carBackupState(snap.ev);
  const scenarios = buildScenarios(a, car, snap.ev.v2hFloor_pct);
  const picked = pickedScenario(car);
  const goal = useHeldValue<ShedGoal>(settings.shedGoal);
  const { run, pending } = useCommand();
  const choose = (g: ShedGoal): void => {
    if (g === goal.shown) return;
    const token = goal.hold(g);
    void run({ type: 'setShedGoal', goal: g }, GOAL_TOAST[g]).then((ok) => goal.release(token, ok));
  };
  return (
    <section className="lumen-card px-4 pt-3.5 pb-4" data-testid="mobile-autonomy-hero">
      <div className="lumen-eyebrow">{island ? 'On backup now' : 'If the grid fails now'}</div>
      <h2 className="mt-0.5 text-h3 font-semibold">
        {island ? 'How much longer your home keeps running' : 'How long your home keeps running'}
      </h2>
      <div className="mt-3 flex flex-col gap-1.5">
        <span className="text-caption font-medium text-ink-2">Aim for</span>
        <Segmented label="Backup goal" value={goal.shown} options={GOAL_OPTIONS} onChange={choose} pending={pending} size="sm" />
        <p className="text-caption text-ink-2" data-testid="mobile-goal-description">
          {goalDescription(goal.shown, a.goal, a.goal_ms, a.computed_ms, snap.utcOffset_min)}
        </p>
      </div>
      <div className="mt-3 border-t border-line pt-1">
        <AutonomyLevels
          scenarios={scenarios}
          picked={picked}
          goal={{ goal: a.goal, goal_ms: a.goal_ms, computed_ms: a.computed_ms, utcOffset_min: snap.utcOffset_min }}
        />
      </div>
    </section>
  );
}
