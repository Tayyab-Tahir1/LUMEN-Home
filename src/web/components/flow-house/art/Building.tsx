// Garage and two-storey house shell (walls, plinth, floor band, doors) and the pitched roof, as separate layers so
// windows sit between walls and roof and the PV array sits on the roof.
import { memo } from 'react';
import { box, onFront, onSide, poly } from '../iso';
import type { ScenePalette } from '../palette';
import { DOOR_CANOPY as CANOPY, FRONT_DOOR, GARAGE, GARAGE_DOOR, HOUSE, ROOF, WALL } from '../scene';
import { CapArt } from './SnowCaps';
import { RoofBlanket } from './SnowGround';
import { CAPS } from './snowLayout';

const F = WALL + 0.01;
const SX = HOUSE.x1 + 0.01;

export const Walls = memo(function Walls({ P, snow = false }: { P: ScenePalette; snow?: boolean }) {
  const g = box(GARAGE.x0, GARAGE.x1, GARAGE.y0, GARAGE.y1, 0, GARAGE.h);
  const inset = 0.28;
  const garageRoofInner = poly([
    [GARAGE.x0 + inset, GARAGE.y0 + inset, GARAGE.h], [GARAGE.x1, GARAGE.y0 + inset, GARAGE.h],
    [GARAGE.x1, GARAGE.y1 - inset, GARAGE.h], [GARAGE.x0 + inset, GARAGE.y1 - inset, GARAGE.h],
  ]);
  const doorLines: string[] = [];
  for (let z = 0.46; z < GARAGE_DOOR.z1; z += 0.46) doorLines.push(onFront(F + 0.005, GARAGE_DOOR.x0 + 0.08, GARAGE_DOOR.x1 - 0.08, z - 0.02, z));
  const gable = poly([
    [HOUSE.x1, HOUSE.y1, 0], [HOUSE.x1, HOUSE.y1, HOUSE.h], [HOUSE.x1, HOUSE.ridgeY, HOUSE.h + HOUSE.ridgeH],
    [HOUSE.x1, HOUSE.y0, HOUSE.h], [HOUSE.x1, HOUSE.y0, 0],
  ]);
  const step = box(FRONT_DOOR.x0 - 0.2, FRONT_DOOR.x1 + 0.2, WALL, WALL + 0.55, 0, 0.14);
  return (
    <g className="fh-edge">
      <path d={g.left} fill={P.garageFront} stroke={P.garageEdge} className="fh-t" />
      <path d={g.top} fill={snow ? P.snowShade : P.band} stroke={P.garageEdge} className="fh-t" />
      <path d={garageRoofInner} fill={snow ? P.snow : P.garageTop} stroke={snow ? P.snowEdge : P.garageEdge} className="fh-t" />
      {snow && <CapArt c={CAPS.garage} P={P} />}
      <path d={onFront(F, GARAGE_DOOR.x0, GARAGE_DOOR.x1, 0, GARAGE_DOOR.z1)} fill={P.garageDoor} stroke={P.garageEdge} className="fh-t" />
      {doorLines.map((d, i) => (
        <path key={i} d={d} fill={P.garageDoorLine} stroke="none" className="fh-t" />
      ))}
      <path d={onFront(F, GARAGE.x0, GARAGE.x1, 0, 0.3)} fill={P.plinth} stroke={P.garageEdge} className="fh-t" />

      <path d={onFront(WALL, HOUSE.x0, HOUSE.x1, 0, HOUSE.h)} fill={P.wallFront} stroke={P.wallEdge} className="fh-t" />
      <path d={gable} fill={P.wallSide} stroke={P.wallEdge} className="fh-t" />
      <path d={onFront(F, HOUSE.x0, HOUSE.x1, 0, 0.35)} fill={P.plinth} stroke={P.wallEdge} className="fh-t" />
      <path d={onSide(SX, HOUSE.y0, HOUSE.y1, 0, 0.35)} fill={P.plinth} stroke={P.wallEdge} className="fh-t" />
      <path d={onFront(F, HOUSE.x0, HOUSE.x1, HOUSE.storey - 0.08, HOUSE.storey + 0.08)} fill={P.band} stroke={P.wallEdge} className="fh-t" />
      <path d={onSide(SX, HOUSE.y0, HOUSE.y1, HOUSE.storey - 0.08, HOUSE.storey + 0.08)} fill={P.band} stroke={P.wallEdge} className="fh-t" />

      <path d={onFront(F, FRONT_DOOR.x0 - 0.08, FRONT_DOOR.x1 + 0.08, 0, FRONT_DOOR.z1 + 0.08)} fill={P.trim} stroke={P.wallEdge} className="fh-t" />
      <path d={onFront(F + 0.005, FRONT_DOOR.x0, FRONT_DOOR.x1, 0.14, FRONT_DOOR.z1)} fill={P.door} stroke={P.doorEdge} className="fh-t" />
      <path d={onFront(F + 0.01, FRONT_DOOR.x0 + 0.62, FRONT_DOOR.x0 + 0.72, 0.95, 1.2)} fill={P.trim} stroke="none" className="fh-t" />
      <path d={step.left} fill={P.plinth} stroke={P.wallEdge} className="fh-t" />
      <path d={step.top} fill={P.paving} stroke={P.wallEdge} className="fh-t" />
    </g>
  );
});

/** The shade over the front door. It juts out towards the viewer, so it is drawn after the windows on the wall
 *  (the windows either side of the door would otherwise paint over its ends). */
export const DoorCanopy = memo(function DoorCanopy({ P, snow = false }: { P: ScenePalette; snow?: boolean }) {
  return (
    <g className="fh-edge" data-part="door-canopy">
      <path d={CANOPY.left} fill={P.roofFascia} stroke={P.roofEdge} className="fh-t" />
      <path d={CANOPY.right} fill={P.roofEdge} stroke={P.roofEdge} className="fh-t" />
      <path d={CANOPY.top} fill={P.roofFront} stroke={P.roofEdge} className="fh-t" />
      {snow && <CapArt c={CAPS.canopy} P={P} />}
    </g>
  );
});

export const Roof = memo(function Roof({ P, snow = false }: { P: ScenePalette; snow?: boolean }) {
  const { x0, x1, ridgeY, ridgeZ, eaveY, backEaveY, eaveZ, thick } = ROOF;
  const front = poly([[x0, ridgeY, ridgeZ], [x1, ridgeY, ridgeZ], [x1, eaveY, eaveZ], [x0, eaveY, eaveZ]]);
  const back = poly([[x0, ridgeY, ridgeZ], [x1, ridgeY, ridgeZ], [x1, backEaveY, eaveZ], [x0, backEaveY, eaveZ]]);
  const fascia = poly([[x0, eaveY, eaveZ], [x1, eaveY, eaveZ], [x1, eaveY, eaveZ - thick], [x0, eaveY, eaveZ - thick]]);
  const frontEnd = poly([[x1, ridgeY, ridgeZ], [x1, eaveY, eaveZ], [x1, eaveY, eaveZ - thick], [x1, ridgeY, ridgeZ - thick]]);
  const backEnd = poly([[x1, ridgeY, ridgeZ], [x1, backEaveY, eaveZ], [x1, backEaveY, eaveZ - thick], [x1, ridgeY, ridgeZ - thick]]);
  const ridge = box(x0, x1, ridgeY - 0.12, ridgeY + 0.12, ridgeZ - 0.02, ridgeZ + 0.1);
  return (
    <g className="fh-edge">
      <path d={back} fill={P.roofBack} stroke={P.roofEdge} className="fh-t" />
      <path d={backEnd} fill={P.roofFascia} stroke={P.roofEdge} className="fh-t" />
      <path d={front} fill={P.roofFront} stroke={P.roofEdge} className="fh-t" />
      <path d={fascia} fill={P.roofFascia} stroke={P.roofEdge} className="fh-t" />
      <path d={frontEnd} fill={P.roofFascia} stroke={P.roofEdge} className="fh-t" />
      <path d={ridge.top} fill={P.ridge} stroke={P.roofEdge} className="fh-t" />
      <path d={ridge.left} fill={P.roofFascia} stroke={P.roofEdge} className="fh-t" />
      <path d={ridge.right} fill={P.roofEdge} stroke={P.roofEdge} className="fh-t" />
      {snow && <RoofBlanket P={P} />}
    </g>
  );
});
