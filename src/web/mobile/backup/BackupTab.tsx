// Backup tab: autonomy and the shed goal, load tiers with overrides, the car as backup, Storm Guard, and outage
// history — the island lead banner and "grid restored" note are the desktop's, reused as-is (already responsive).
import { useMemo } from 'react';
import type { SimSlowState, SimSnapshot } from '../../../shared/contract';
import { localParts } from '../../../shared/format';
import { useHomeState } from '../../app/useHomeState';
import { CarBackupCard } from '../../desktop/backup/CarBackupCard';
import { RestoredNote } from '../../desktop/backup/IslandBanner';
import { StormGuardCard } from '../../desktop/backup/StormGuardCard';
import { MobileAutonomyCard } from './MobileAutonomyCard';
import { MobileIslandBanner } from './MobileIslandBanner';
import { MobileLoadTiers } from './MobileLoadTiers';
import { MobileOutageHistory } from './MobileOutageHistory';

const pad2 = (n: number): string => String(n).padStart(2, '0');

export function BackupTab({ snap, slow }: { snap: SimSnapshot; slow: SimSlowState }) {
  const state = useHomeState();
  const island = !snap.grid.up;
  const p = localParts(snap.ts_ms, snap.utcOffset_min);
  const today = `${p.year}-${pad2(p.month)}-${pad2(p.day)}`;
  const names = useMemo(() => new Map(snap.appliances.map((a) => [a.id, a.name])), [snap.appliances]);
  const lastStorm = useMemo(() => slow.events.find((e) => e.cause === 'storm' && !e.live) ?? null, [slow.events]);

  return (
    <div data-testid="tab-backup-content" className="flex flex-col gap-4 pb-2">
      {island && <MobileIslandBanner snap={snap} />}
      {state === 'restored' && <RestoredNote event={slow.events[0] ?? null} utcOffset_min={snap.utcOffset_min} />}
      <MobileAutonomyCard snap={snap} settings={slow.settings} island={island} />
      <MobileLoadTiers appliances={snap.appliances} shedIds={snap.autonomy.shedIds} overrides={slow.settings.overrides} island={island} />
      <CarBackupCard snap={snap} settings={slow.settings} household={slow.household} />
      <StormGuardCard snap={snap} settings={slow.settings} lastStorm={lastStorm} tz={slow.household.tz} />
      <MobileOutageHistory events={slow.events} names={names} tz={slow.household.tz} utcOffset_min={snap.utcOffset_min} today={today} />
    </div>
  );
}
