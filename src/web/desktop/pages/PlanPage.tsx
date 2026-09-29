import { IslandBanner } from '../plan/IslandBanner';
import { PlanBoard } from '../plan/PlanBoard';
import { PlanStats } from '../plan/PlanStats';
import { StrategyNote, StrategyPicker } from '../plan/StrategyPicker';
import { PageHeader } from './PageHeader';
import type { PageProps } from './types';

export function PlanPage({ snap, slow }: PageProps) {
  const { forecast, plan, settings } = slow;
  return (
    <div className="flex flex-col gap-5" data-testid="page-plan">
      <div className="flex flex-col gap-3">
        <PageHeader
          title="Plan"
          lede="What Lumen expects over the next 36 hours, and what it will do about it."
          actions={<StrategyPicker strategy={settings.strategy} />}
        />
        <StrategyNote strategy={settings.strategy} />
      </div>
      {!snap.grid.up && <IslandBanner />}
      <PlanStats plan={plan} strategy={settings.strategy} currency={snap.currency} utcOffset={snap.utcOffset_min} />
      <PlanBoard
        forecast={forecast}
        plan={plan}
        settings={settings}
        currency={snap.currency}
        utcOffset={snap.utcOffset_min}
        now={snap.ts_ms}
      />
    </div>
  );
}
