// Autonomy hero: goal selector, the three scenario tiles, the shared-scale bars and the shedding ladder.
import type { Settings, ShedGoal, SimSnapshot } from '../../../shared/contract';
import { localClock } from '../../../shared/format';
import { Card } from '../../components/ui/Card';
import { Segmented } from '../../components/ui/controls';
import { useCommand } from '../../components/ui/useCommand';
import { hoursUntil } from '../lib/autonomyScale';
import { relativeTime } from '../lib/relativeTime';
import { AutonomyBars } from './AutonomyBars';
import { AutonomyTiles } from './AutonomyTiles';
import { carBackupState } from './car';
import { GOAL_OPTIONS, GOAL_TOAST, goalDescription, goalMarker } from './goals';
import { LevelLadder } from './LevelLadder';
import type { ApplianceBrief } from './levels';
import { buildScenarios, pickedScenario } from './scenarios';
import { ShedPreview } from './ShedPreview';
import { useHeldValue } from './useHeldValue';

export interface AutonomyHeroProps {
  snap: SimSnapshot;
  settings: Settings;
  appliances: readonly ApplianceBrief[];
  island: boolean;
}

function GoalSelector({ settings, snap }: { settings: Settings; snap: SimSnapshot }) {
  const { run, pending } = useCommand();
  const goal = useHeldValue<ShedGoal>(settings.shedGoal);
  const a = snap.autonomy;
  const choose = (g: ShedGoal): void => {
    if (g === goal.shown) return;
    const token = goal.hold(g);
    void run({ type: 'setShedGoal', goal: g }, GOAL_TOAST[g]).then((ok) => goal.release(token, ok));
  };
  return (
    <div className="flex max-w-[440px] flex-col items-end gap-1.5 text-right">
      <div className="flex items-center gap-2.5">
        <span className="text-caption font-medium text-ink-2">Aim for</span>
        <Segmented label="Backup goal" value={goal.shown} options={GOAL_OPTIONS} onChange={choose} pending={pending} />
      </div>
      <p className="text-caption text-ink-2" data-testid="goal-description">
        {goalDescription(goal.shown, a.goal, a.goal_ms, a.computed_ms, snap.utcOffset_min)}
      </p>
    </div>
  );
}

export function AutonomyHero({ snap, settings, appliances, island }: AutonomyHeroProps) {
  const a = snap.autonomy;
  const car = carBackupState(snap.ev);
  const scenarios = buildScenarios(a, car, snap.ev.v2hFloor_pct);
  const picked = pickedScenario(car);
  const goal_h = a.goal === 'max' ? null : hoursUntil(a.goal_ms, a.computed_ms);
  const marker = goalMarker(a.goal, a.goal_ms, a.computed_ms, snap.utcOffset_min);
  const eyebrow = island ? 'On backup now' : `If the grid went down at ${localClock(snap.ts_ms, snap.utcOffset_min)}`;
  return (
    <Card aria-label="Backup autonomy" data-testid="autonomy-hero" bodyClassName="flex flex-col gap-5 p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="lumen-eyebrow">{eyebrow}</div>
          <h2 className="mt-1 text-h2 font-semibold tracking-[-0.01em]">
            {island ? 'How much longer your home keeps running' : 'How long your home keeps running'}
          </h2>
          <p className="mt-1 text-caption text-ink-2">
            Updated {relativeTime(a.computed_ms, snap.ts_ms, snap.utcOffset_min)} from the battery, the car and the solar forecast.
          </p>
        </div>
        <GoalSelector settings={settings} snap={snap} />
      </div>
      <AutonomyTiles
        scenarios={scenarios}
        picked={picked}
        island={island}
        goal={a.goal}
        goal_ms={a.goal_ms}
        computed_ms={a.computed_ms}
        utcOffset_min={snap.utcOffset_min}
        battery_pct={snap.battery.soc_pct}
      />
      <div className="grid grid-cols-1 gap-6 border-t border-line pt-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] xl:gap-8">
        <div className="flex min-w-0 flex-col gap-5">
          <AutonomyBars scenarios={scenarios} picked={picked} goal_h={goal_h} goalLabel={marker} />
          <ShedPreview appliances={snap.appliances} shedIds={a.shedIds} island={island} />
        </div>
        <LevelLadder scenarios={scenarios} picked={picked} appliances={appliances} island={island} />
      </div>
    </Card>
  );
}
