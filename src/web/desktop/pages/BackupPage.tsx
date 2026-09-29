// Backup: how long the home keeps running without the grid, what Lumen switches off to get there, the car and
// Storm Guard as extra reserves, and every past outage with what would have happened without Lumen.
import { useMemo } from 'react';
import { localParts } from '../../../shared/format';
import { useHomeState } from '../../app/useHomeState';
import { AutonomyHero } from '../backup/AutonomyHero';
import { CarBackupCard } from '../backup/CarBackupCard';
import { IslandBanner, RestoredNote } from '../backup/IslandBanner';
import type { ApplianceBrief } from '../backup/levels';
import { LoadTiers } from '../backup/LoadTiers';
import { OutageHistory } from '../backup/OutageHistory';
import { StormGuardCard } from '../backup/StormGuardCard';
import { PageHeader } from './PageHeader';
import type { PageProps } from './types';

const pad2 = (n: number): string => String(n).padStart(2, '0');

export function BackupPage({ snap, slow }: PageProps) {
  const state = useHomeState();
  const island = !snap.grid.up;
  const p = localParts(snap.ts_ms, snap.utcOffset_min);
  const today = `${p.year}-${pad2(p.month)}-${pad2(p.day)}`;

  // Snapshots arrive 4×/s with fresh arrays; key the appliance catalogue on its content so memoised cards stay put.
  const catalogueKey = JSON.stringify(snap.appliances.map((a) => [a.id, a.name, a.tier, a.deferrable]));
  const catalogue = useMemo(() => {
    const rows = JSON.parse(catalogueKey) as Array<[string, string, ApplianceBrief['tier'], boolean]>;
    const briefs: ApplianceBrief[] = rows.map(([id, name, tier, deferrable]) => ({ id, name, tier, deferrable }));
    return { briefs, names: new Map(briefs.map((b) => [b.id, b.name])) };
  }, [catalogueKey]);
  const lastStorm = useMemo(() => slow.events.find((e) => e.cause === 'storm' && !e.live) ?? null, [slow.events]);

  return (
    <div className="flex flex-col gap-5 pb-6" data-testid="page-backup" data-island={island || undefined}>
      <PageHeader
        title="Backup"
        lede="How long your home keeps running if the grid goes down, and what Lumen switches off to get there."
      />
      {island && <IslandBanner snap={snap} />}
      {state === 'restored' && <RestoredNote event={slow.events[0] ?? null} utcOffset_min={snap.utcOffset_min} />}
      <AutonomyHero snap={snap} settings={slow.settings} appliances={catalogue.briefs} island={island} />
      <LoadTiers appliances={snap.appliances} shedIds={snap.autonomy.shedIds} overrides={slow.settings.overrides} island={island} />
      <div className="grid grid-cols-2 gap-5">
        <CarBackupCard snap={snap} settings={slow.settings} household={slow.household} />
        <StormGuardCard snap={snap} settings={slow.settings} lastStorm={lastStorm} tz={slow.household.tz} />
      </div>
      <OutageHistory
        events={slow.events}
        names={catalogue.names}
        tz={slow.household.tz}
        utcOffset_min={snap.utcOffset_min}
        today={today}
      />
    </div>
  );
}
