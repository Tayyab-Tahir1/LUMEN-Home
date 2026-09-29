// The Home tab's hero: a flat, front-view illustrated house with live power flows (docs/dev/briefs/S10-mobile.md).
// Layers, back to front:
//   1. SKY SLOT (`house-sky-slot`): the skyFor() gradient, with the live WeatherSky (sun, moon, stars, clouds,
//      lightning) over it.
//   2. The SVG scene: ground, pole, annex + wall battery, house, heat pump, wallbox, car, cables, dots, hub.
//   3. PRECIP SLOT (`house-precip-slot`): WeatherPrecip (rain, snow) over the art and under the chips.
//   4. The five value chips (HTML buttons that open the parts' bottom sheets), and in island mode an "On backup"
//      tag. The sky stays the real one during an outage: island mode never tints the scene.
import { useMemo, useRef } from 'react';
import type { SimSnapshot } from '../../../shared/contract';
import type { NodeId } from '../../app/flowLabels';
import type { HomeState } from '../../app/homeState';
import { IconBattery } from '../icons';
import { shellSky } from '../shell/shellSky';
import { WeatherPrecip, WeatherSky, type WeatherLayerProps } from '../../components/weather/WeatherLayer';
import { useElementWidth } from '../shared/useElementWidth';
import { useReducedMotion } from '../shared/useReducedMotion';
import { visibleFlowPaths, visibleSpokeLoads } from './flowGeometry';
import { Annex, GridPole, Ground, HomeSocket, HouseBody, HubBox } from './houseArt';
import { CableTracks, DotLayer, EnergizedCables, GlowDefs } from './HouseCables';
import { HouseChips } from './HouseChips';
import { backupTagBox, contentWidthAt, GROUND_Y, HOUSE_VIEWBOX } from './houseGeometry';
import { housePalette } from './housePalette';
import { houseState } from './houseState';
import { useFlowDots } from './useFlowDots';
import { Car, CarAway, Charger, HeatPump, HouseDefs } from './yardArt';

export interface HouseFigureProps {
  snap: SimSnapshot;
  /** Home state for the hub's Cell mark (normal / storm watch / island / restored). */
  homeState: HomeState;
  /** Called with 'pv' | 'battery' | 'ev' | 'grid' | 'home' — the ids the bottom-sheet drawers already use. */
  onSelect: (id: NodeId) => void;
}

/** Screen-width chrome around the figure (page padding + card border) — see houseGeometry.contentWidthAt. */
const CHROME = 390 - contentWidthAt(390);

export function HouseFigure({ snap, homeState, onSelect }: HouseFigureProps) {
  const ref = useRef<HTMLDivElement>(null);
  const width = useElementWidth(ref, HOUSE_VIEWBOX.w);
  const reducedMotion = useReducedMotion();
  const s = houseState(snap);
  const p = housePalette(s.tone, s.snow);
  const loads = useMemo(() => visibleSpokeLoads(snap.flows_kW, snap.grid.up), [snap.flows_kW, snap.grid.up]);
  const paths = useMemo(() => visibleFlowPaths(snap.flows_kW, snap.grid.up), [snap.flows_kW, snap.grid.up]);
  const dots = useFlowDots(paths, reducedMotion);
  const sky = shellSky(snap);
  const groundPct = (GROUND_Y / HOUSE_VIEWBOX.h) * 100;
  const wx: WeatherLayerProps = {
    weather: snap.weather,
    env: snap.env,
    localHour: snap.localHour,
    island: false,
    variant: 'phone',
    utcOffset_min: snap.utcOffset_min,
  };

  return (
    <div
      ref={ref}
      className="relative w-full"
      style={{ aspectRatio: `${HOUSE_VIEWBOX.w} / ${HOUSE_VIEWBOX.h}` }}
      data-testid="flow-diagram"
      data-tone={s.tone}
      data-island={s.island || undefined}
      data-snow={s.snow || undefined}
      data-car={s.carHome ? 'home' : 'away'}
    >
      <div
        data-testid="house-sky-slot"
        className="absolute inset-0"
        style={{ background: `linear-gradient(180deg, ${sky.top} 0%, ${sky.bottom} ${groundPct}%)` }}
        aria-hidden="true"
      >
        <WeatherSky {...wx} className="absolute inset-0 h-full w-full" />
      </div>
      <svg viewBox={`0 0 ${HOUSE_VIEWBOX.w} ${HOUSE_VIEWBOX.h}`} className="absolute inset-0 block h-full w-full" aria-hidden="true">
        <HouseDefs />
        {!reducedMotion && <GlowDefs />}
        <Ground p={p} />
        <GridPole p={p} />
        <Annex p={p} fill={s.batteryFill} />
        <HouseBody p={p} lit={s.windowsLit} snow={s.snow} />
        <HeatPump p={p} />
        <Charger p={p} active={s.carHome} />
        {s.carHome ? <Car p={p} night={s.tone === 'night'} /> : <CarAway p={p} />}
        <CableTracks color={p.track} island={s.island} />
        <EnergizedCables loads={loads} reducedMotion={reducedMotion} />
        {!reducedMotion && <DotLayer glow={dots.glow} core={dots.core} shine={dots.shine} />}
        <HubBox state={homeState} p={p} />
        <HomeSocket p={p} />
      </svg>
      <div
        data-testid="house-precip-slot"
        className="pointer-events-none absolute inset-x-0 top-0"
        style={{ height: `${groundPct}%` }}
        aria-hidden="true"
      >
        <WeatherPrecip {...wx} className="absolute inset-0 h-full w-full" />
      </div>
      {s.island && <BackupTag screenWidth={width + CHROME} socPct={snap.battery.soc_pct} />}
      <HouseChips snap={snap} screenWidth={width + CHROME} onSelect={onSelect} />
    </div>
  );
}

/** Island mode's quiet marker on the card: the red lives in the icon and the border; the words carry the meaning. */
function BackupTag({ screenWidth, socPct }: { screenWidth: number; socPct: number }) {
  const b = backupTagBox(screenWidth);
  return (
    <div
      data-testid="house-backup-tag"
      className="house-backup-tag"
      style={{ left: b.x0, top: b.y0, width: b.x1 - b.x0, height: b.y1 - b.y0 }}
    >
      <IconBattery size={15} color="var(--color-state-island)" level={socPct / 100} />
      On backup
    </div>
  );
}
