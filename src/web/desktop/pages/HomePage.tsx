// Home: the flow house hero with the 24 h strip underneath; autonomy, today and Lumen's decisions on the right.
import { AutonomyCard } from '../home/AutonomyCard';
import { DayStrip } from '../home/DayStrip';
import { DecisionFeed } from '../home/DecisionFeed';
import { HeroPanel } from '../home/HeroPanel';
import { useActuals } from '../home/recorder';
import { TodayCard } from '../home/TodayCard';
import type { PageProps } from './types';

export function HomePage({ snap, slow }: PageProps) {
  const actual = useActuals((s) => s.samples);
  const names = new Map(snap.appliances.map((a) => [a.id, a.name]));
  const applianceName = (id: string): string => names.get(id) ?? id;
  return (
    <div
      data-testid="page-home"
      className="grid gap-5 xl:h-[calc(100dvh-104px)] xl:min-h-[700px] xl:grid-cols-[minmax(0,1fr)_392px]"
    >
      <div className="flex min-h-0 flex-col gap-5">
        <HeroPanel snap={snap} decisions={slow.decisions} className="h-[520px] shrink-0 xl:h-auto xl:min-h-[420px] xl:flex-1" />
        <DayStrip now={snap.ts_ms} offset={snap.utcOffset_min} currency={snap.currency} forecast={slow.forecast} plan={slow.plan} actual={actual} />
      </div>
      <div className="grid min-h-0 grid-cols-2 gap-5 xl:flex xl:flex-col">
        <AutonomyCard snap={snap} applianceName={applianceName} />
        <TodayCard snap={snap} />
        <DecisionFeed
          decisions={slow.decisions}
          now={snap.ts_ms}
          offset={snap.utcOffset_min}
          currency={snap.currency}
          className="col-span-2 max-h-[420px] xl:max-h-none xl:min-h-[160px] xl:flex-1"
        />
      </div>
    </div>
  );
}
