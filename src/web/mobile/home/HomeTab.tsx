// Home tab: the live headline, the illustrated house (tap a chip to open its bottom sheet), autonomy, today's
// KPIs and Lumen's three latest decisions — all phone-native cards.
import type { SimSlowState, SimSnapshot } from '../../../shared/contract';
import { useHomeState } from '../../app/useHomeState';
import { openDrawer } from '../../components/drawers/drawerStore';
import { nowLine } from '../../desktop/home/nowLine';
import { IconSparkle } from '../icons';
import { AutonomyCard } from './AutonomyCard';
import { FlowLegend } from './FlowLegend';
import { HouseFigure } from './HouseFigure';
import { MobileDecisions } from './MobileDecisions';
import { MobileTodayCard } from './MobileTodayCard';

const LATEST_DECISIONS = 3;

export function HomeTab({ snap, slow }: { snap: SimSnapshot; slow: SimSlowState }) {
  const line = nowLine(snap, slow.decisions);
  const liveState = useHomeState();
  const homeState = snap.grid.up ? liveState : 'island';
  return (
    <div data-testid="tab-home-content" className="flex flex-col gap-4">
      <section aria-label="Right now" data-testid="home-headline" className="px-1">
        <div className="m-eyebrow flex items-center gap-1.5">
          {line.fromDecision && <IconSparkle size={15} color="var(--color-copper)" />}
          Right now
        </div>
        <p className="mt-1 text-[17px] leading-snug font-semibold">{line.text}</p>
      </section>
      <section aria-label="Your home" data-testid="home-house" className={homeState === 'island' ? 'house-card is-backup' : 'house-card'}>
        <HouseFigure snap={snap} homeState={homeState} onSelect={openDrawer} />
        <FlowLegend />
      </section>
      <AutonomyCard snap={snap} />
      <MobileTodayCard snap={snap} />
      <MobileDecisions
        decisions={slow.decisions.slice(0, LATEST_DECISIONS)}
        now={snap.ts_ms}
        offset={snap.utcOffset_min}
        currency={snap.currency}
      />
    </div>
  );
}
