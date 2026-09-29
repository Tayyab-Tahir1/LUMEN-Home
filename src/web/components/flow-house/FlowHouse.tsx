// The hero: an isometric illustration of the home in which every source→sink flow animates as particles in the
// SOURCE colour along real cables through the Lumen hub. Every object is a button that opens its detail drawer.
import clsx from 'clsx';
import { useId, useMemo, useRef, type KeyboardEvent, type ReactNode } from 'react';
import type { SimSnapshot } from '../../../shared/contract';
import { formatKw, formatPercent } from '../../../shared/format';
import { BatteryArt, HeatPumpArt, HubArt, MeterArt, WallboxArt } from './art/Equipment';
import { DoorCanopy, Roof, Walls } from './art/Building';
import { CarArt, CarAwayArt } from './art/Car';
import { GridPoleArt } from './art/GridPole';
import { GroundBack, GroundFront } from './art/Ground';
import { SnowCaps } from './art/SnowCaps';
import { RoofDrifts, SnowWallDrifts } from './art/SnowGround';
import { PvArt } from './art/Pv';
import { RoomWindows } from './art/Windows';
import { Badges } from './Badges';
import { cableLoads } from './cableLoads';
import { Cables } from './Cables';
import './flow-house.css';
import { useContainBox, useReducedMotion } from './hooks';
import { box, poly } from './iso';
import { PALETTES, sceneMode, withSnow, withWeather } from './palette';
import { PARTICLE_CAP } from './particles';
import { ParticleLayer } from './ParticleLayer';
import { outdoorUnit } from './rooms';
import { BATTERY, CAR, DOOR_CANOPY, GARAGE, HEAT_PUMP, HOUSE, METER, POLE, PV, pvColumns, roofPt, ROOF, VIEWBOX, WALL, WALLBOX } from './scene';
import { StaticFlows } from './StaticFlows';
import { useHouseHover, type HoverBind } from './useHouseHover';

export interface FlowHouseProps {
  snap: SimSnapshot;
  /** Called with the clicked object: 'pv' | 'battery' | 'ev' | 'grid' | 'home' or an appliance id. */
  onSelect: (objectId: string) => void;
  variant: 'full' | 'compact';
  className?: string;
}

interface ObjProps {
  id: string;
  label: string;
  onSelect: (id: string) => void;
  /** Hit area and focus ring outline(s), in viewBox units. */
  focus: string | readonly string[];
  children: ReactNode;
  focusable?: boolean;
  hover: HoverBind;
}

/** An illustrated object that behaves as a button (click, Enter, Space) with a visible focus ring. */
function Obj({ id, label, onSelect, focus, children, focusable = true, hover }: ObjProps) {
  const onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onSelect(id);
    }
  };
  return (
    <g
      role={focusable ? 'button' : undefined}
      tabIndex={focusable ? 0 : undefined}
      aria-label={focusable ? label : undefined}
      className="fh-obj"
      data-testid={focusable ? `house-${id}` : undefined}
      data-obj={id}
      onClick={() => onSelect(id)}
      onKeyDown={focusable ? onKey : undefined}
      {...hover(id)}
    >
      {children}
      {(typeof focus === 'string' ? [focus] : focus).map((d) => (
        <g key={d}>
          <path d={d} className="fh-hit" />
          <path d={d} className="fh-focus" />
        </g>
      ))}
    </g>
  );
}

const RATIO = VIEWBOX.w / VIEWBOX.h;
/** Below this frame height (e.g. 1280×720) badges drop their secondary line so they never crowd each other. */
const SHORT_FRAME_PX = 380;
const HOUSE_FOCUS = poly([
  [GARAGE.x0, GARAGE.y1, 0], [GARAGE.x0, GARAGE.y1, GARAGE.h], [GARAGE.x0, GARAGE.y0, GARAGE.h], [HOUSE.x0, GARAGE.y0, GARAGE.h],
  [HOUSE.x0, HOUSE.y1, HOUSE.h], [HOUSE.x1, HOUSE.y1, HOUSE.h], [HOUSE.x1, HOUSE.y0, HOUSE.h], [HOUSE.x1, HOUSE.y0, 0], [HOUSE.x1, HOUSE.y1, 0],
]);
const ROOF_FOCUS = poly([[ROOF.x0, ROOF.ridgeY, ROOF.ridgeZ], [ROOF.x1, ROOF.ridgeY, ROOF.ridgeZ], [ROOF.x1, ROOF.backEaveY, ROOF.eaveZ], [ROOF.x1, ROOF.eaveY, ROOF.eaveZ], [ROOF.x0, ROOF.eaveY, ROOF.eaveZ]]);
const PV_FOCUS = poly([roofPt(PV.x0 - 0.15, PV.v1 + 0.04, 0.12), roofPt(PV.x1 + 0.15, PV.v1 + 0.04, 0.12), roofPt(PV.x1 + 0.15, PV.v0 - 0.05, 0.12), roofPt(PV.x0 - 0.15, PV.v0 - 0.05, 0.12)]);
const BATTERY_FOCUS = box(BATTERY.x0 - 0.1, BATTERY.x1 + 0.1, WALL, WALL + BATTERY.d + 0.1, 0, BATTERY.z1 + 0.1).outline;
const EV_FOCUS = [
  box(CAR.x0 - 0.1, CAR.x1 + 0.1, CAR.y0 - 0.1, CAR.y1 + 0.1, 0, 1.8).outline,
  box(WALLBOX.x0 - 0.12, WALLBOX.x1 + 0.12, WALL, WALL + WALLBOX.d + 0.1, WALLBOX.z0 - 0.12, WALLBOX.z1 + 0.12).outline,
];
const GRID_FOCUS = [
  box(POLE.x - POLE.arm - 0.15, POLE.x + POLE.arm + 0.15, POLE.y - 0.3, POLE.y + 0.3, 0, POLE.h + 0.2).outline,
  box(METER.x0 - 0.12, METER.x1 + 0.12, METER.y0 - 0.12, METER.y1 + 0.12, 0, METER.z1 + 0.12).outline,
];
const UNIT_FOCUS = box(HEAT_PUMP.x0 - 0.1, HEAT_PUMP.x1 + 0.1, HEAT_PUMP.y0 - 0.1, HEAT_PUMP.y1 + 0.1, 0, HEAT_PUMP.z1 + 0.1).outline;

export function FlowHouse({ snap, onSelect, variant, className }: FlowHouseProps) {
  const root = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const frame = useContainBox(root, RATIO);
  const reduced = useReducedMotion();
  const uid = useId().replace(/:/g, '');
  const mode = sceneMode(snap.env.sunElev_deg);
  const snowy = snap.env.snowOnPanels;
  const P = useMemo(() => {
    const base = withWeather(PALETTES[mode], snap.weather);
    return snowy ? withSnow(base) : base;
  }, [mode, snap.weather, snowy]);
  // An outage only changes the grid parts (dead wire, grey pole cable, red hub core); the light stays the real time of day.
  const island = !snap.grid.up;
  const dark = mode === 'night' || (mode === 'dusk' && snap.env.sunElev_deg < 1);
  const compact = variant === 'compact';
  const { bind: hover, card } = useHouseHover(frameRef, snap, frame, dark);
  const loads = useMemo(() => cableLoads(snap.flows_kW), [snap.flows_kW]);
  const unit = outdoorUnit(snap.appliances);
  const evAway = snap.ev.mode === 'away';
  const evPlugged = snap.ev.plugged && !evAway;
  const glowId = `${uid}-glow`;

  const battLabel = `Battery ${formatPercent(snap.battery.soc_pct)}, ${formatKw(snap.battery.kW, { signed: true })}`;
  const evLabel = evAway ? 'Car: away' : `Car ${formatPercent(snap.ev.soc_pct)}, ${formatKw(snap.ev.kW, { signed: true })}`;
  const gridLabel = snap.grid.up ? `Grid: ${formatKw(snap.grid.net_kW, { signed: true })}` : 'Grid: down';

  return (
    <div
      ref={root}
      className={clsx('fh-root relative h-full w-full', dark && 'fh-dark', className)}
      style={frame.byWidth ? { aspectRatio: `${RATIO}` } : undefined}
      data-testid="flow-house"
      data-variant={variant}
      data-mode={mode}
      data-snow={snowy}
    >
      {frame.width > 0 && (
        <div
          ref={frameRef}
          className={clsx('absolute', frame.height < SHORT_FRAME_PX && 'fh-short')}
          style={{ left: frame.left, top: frame.top, width: frame.width, height: frame.height }}
        >
          <svg
            viewBox={`${VIEWBOX.x} ${VIEWBOX.y} ${VIEWBOX.w} ${VIEWBOX.h}`}
            className="absolute inset-0 h-full w-full"
            role="group"
            aria-label="Your home: where the power comes from and where it goes"
          >
            <defs>
              <filter id={glowId} x="-60%" y="-60%" width="220%" height="220%">
                <feGaussianBlur stdDeviation="7" />
              </filter>
            </defs>
            <GroundBack P={P} snow={snowy} />
            <Obj id="home" label={`Home: using ${formatKw(snap.home.served_kW)}`} onSelect={onSelect} hover={hover} focus={HOUSE_FOCUS}>
              <Walls P={P} snow={snowy} />
            </Obj>
            <RoomWindows appliances={snap.appliances} dark={dark} P={P} glowId={glowId} onSelect={onSelect} hover={hover} snow={snowy} />
            <Obj id="home" label="Home" onSelect={onSelect} hover={hover} focus={DOOR_CANOPY.outline} focusable={false}>
              <DoorCanopy P={P} snow={snowy} />
            </Obj>
            {snowy && <SnowWallDrifts P={P} />}
            <Obj id="home" label="Home" onSelect={onSelect} hover={hover} focus={ROOF_FOCUS} focusable={false}>
              <Roof P={P} snow={snowy} />
            </Obj>
            <Obj id="pv" label={`Solar: ${formatKw(snap.pv.kW)}`} onSelect={onSelect} hover={hover} focus={PV_FOCUS}>
              <PvArt
                cols={pvColumns(snap.pv.kWp)}
                clearness={snap.env.clearness}
                output={snap.pv.kWp > 0 ? snap.pv.kW / snap.pv.kWp : 0}
                snow={snowy}
                dark={dark}
              />
            </Obj>
            {snowy && <RoofDrifts P={P} />}
            <Cables loads={loads} island={island} layer="wall" evPlugged={evPlugged} P={P} />
            <Obj id="battery" label={battLabel} onSelect={onSelect} hover={hover} focus={BATTERY_FOCUS}>
              <BatteryArt soc_pct={snap.battery.soc_pct} active={Math.abs(snap.battery.kW) > 0.05} />
              {snowy && <SnowCaps ids={['battery']} P={P} />}
            </Obj>
            <g {...hover('hub')}>
              <HubArt island={island} />
              {snowy && <SnowCaps ids={['hub']} P={P} />}
            </g>
            {unit && (
              <Obj id={unit.id} label={`${unit.name}: ${formatKw(unit.kW)}`} onSelect={onSelect} hover={hover} focus={UNIT_FOCUS}>
                <HeatPumpArt P={P} active={unit.kW > 0.03} />
                {snowy && <SnowCaps ids={['heatPump']} P={P} />}
              </Obj>
            )}
            <Obj id="ev" label={evLabel} onSelect={onSelect} hover={hover} focus={EV_FOCUS}>
              <WallboxArt plugged={evPlugged} P={P} />
              {evAway ? <CarAwayArt /> : <CarArt P={P} plugged={snap.ev.plugged} />}
              {snowy && <SnowCaps ids={evAway ? ['wallbox'] : ['wallbox', 'carBoot', 'carHood', 'carRoof']} P={P} />}
            </Obj>
            <Cables loads={loads} island={island} layer="front" evPlugged={evPlugged} P={P} />
            <GroundFront P={P} snow={snowy} />
            <Obj id="grid" label={gridLabel} onSelect={onSelect} hover={hover} focus={GRID_FOCUS}>
              <MeterArt up={snap.grid.up} />
              {snowy && <SnowCaps ids={['meter']} P={P} />}
              <GridPoleArt P={P} up={snap.grid.up} />
              {snowy && <SnowCaps ids={['crossarm', 'poleTop']} P={P} />}
            </Obj>
            {reduced && <StaticFlows flows={snap.flows_kW} markerId={`${uid}-arrow`} />}
          </svg>
          {!reduced && (
            <ParticleLayer
              flows={snap.flows_kW}
              width={frame.width}
              height={frame.height}
              cap={compact ? PARTICLE_CAP.compact : PARTICLE_CAP.full}
              skin={dark ? 'dark' : 'day'}
            />
          )}
          <Badges snap={snap} compact={compact} onSelect={onSelect} hover={hover} />
          {card}
        </div>
      )}
    </div>
  );
}
