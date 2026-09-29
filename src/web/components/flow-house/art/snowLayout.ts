// Where the snow settles on the illustrated home, as paths built once at module load (they never change per tick).
import { iso, poly, type P2, type V3 } from '../iso';
import { BATTERY, CAR, FRONT_DOOR, GARAGE, HEAT_PUMP, HOUSE, HUB, METER, POLE, ROOF, roofPt, STREET, WALL, WALLBOX } from '../scene';
import { cap, drift, lip, mound, onGround, smooth, wobble, type CapShapes, type Place, type Tones } from './snowShapes';

const CAR_ROOF = { x0: CAR.x0 + 0.15, x1: CAR.x1 - 0.15, y0: CAR.y0 + 1.25, y1: CAR.y1 - 1.9, z: 1.7 };
const ARM_Z = POLE.h - 0.55;
const POLE_W = 0.17;

export const CAPS = {
  garage: cap(GARAGE.x0, GARAGE.x1, GARAGE.y0, GARAGE.y1, GARAGE.h, 0.26, 0.06, 0.16, 2, false),
  canopy: cap(FRONT_DOOR.x0 - 0.25, FRONT_DOOR.x1 + 0.25, WALL, WALL + 0.75, FRONT_DOOR.z1 + 0.3, 0.18, 0.05, 0.12, 3),
  battery: cap(BATTERY.x0, BATTERY.x1, WALL, WALL + BATTERY.d, BATTERY.z1, 0.14, 0.03, 0.08, 4),
  hub: cap(HUB.x0, HUB.x1, WALL, WALL + HUB.d, HUB.z1, 0.12, 0.03, 0.07, 5),
  wallbox: cap(WALLBOX.x0, WALLBOX.x1, WALL, WALL + WALLBOX.d, WALLBOX.z1, 0.1, 0.02, 0.05, 6),
  heatPump: cap(HEAT_PUMP.x0, HEAT_PUMP.x1, HEAT_PUMP.y0, HEAT_PUMP.y1, HEAT_PUMP.z1, 0.2, 0.05, 0.11, 7),
  meter: cap(METER.x0, METER.x1, METER.y0, METER.y1, METER.z1, 0.18, 0.05, 0.1, 8),
  crossarm: cap(POLE.x - POLE.arm, POLE.x + POLE.arm, POLE.y - 0.09, POLE.y + 0.09, ARM_Z, 0.1, 0.03, 0.05, 9),
  poleTop: cap(POLE.x - POLE_W, POLE.x + POLE_W, POLE.y - POLE_W, POLE.y + POLE_W, POLE.h, 0.14, 0.04, 0.05, 10),
  carRoof: cap(CAR_ROOF.x0, CAR_ROOF.x1, CAR_ROOF.y0, CAR_ROOF.y1, CAR_ROOF.z, 0.16, 0.05, 0.07, 11),
  carHood: cap(CAR.x0 + 0.08, CAR.x1 - 0.08, CAR.y1 - 1.05, CAR.y1 - 0.1, 1.08, 0.08, 0, 0.04, 12),
  carBoot: cap(CAR.x0 + 0.08, CAR.x1 - 0.08, CAR.y0 + 0.1, CAR.y0 + 0.5, 1.08, 0.08, 0, 0.04, 13),
} satisfies Record<string, CapShapes>;

export type CapId = keyof typeof CAPS;

// ---- Roof -------------------------------------------------------------------------------------------------------

const BLANKET = 0.14;
const { x0: RX0, x1: RX1, ridgeY, ridgeZ, backEaveY, eaveY, eaveZ, thick } = ROOF;
const onRoof: Place = (u, v) => roofPt(u, v, BLANKET);

/** The rake (gable) edge at x: snow thickness along the slope from eave (v = 0) to ridge, hanging a little over. */
function rake(x: number, pt: (v: number, lift: number) => V3, seed: number): string {
  const n = 10;
  const top: P2[] = [];
  const bottom: P2[] = [];
  for (let i = 0; i <= n; i++) {
    const v = i / n;
    top.push(iso(pt(v, BLANKET + 0.08)));
    bottom.push(iso(pt(v, -thick - 0.04 - 0.12 * wobble(seed, v))));
  }
  return `${smooth(top, false)}${smooth(bottom.reverse(), false).replace(/^M/, 'L')}Z`;
}

const backPt = (x: number) => (v: number, lift: number): V3 => [x, backEaveY + (ridgeY - backEaveY) * v, eaveZ + (ridgeZ - eaveZ) * v + lift];
const frontPt = (x: number) => (v: number, lift: number): V3 => roofPt(x, v, lift);

export const ROOF_SNOW = {
  back: poly([[RX0, ridgeY, ridgeZ + BLANKET], [RX1, ridgeY, ridgeZ + BLANKET], [RX1, backEaveY, eaveZ + BLANKET], [RX0, backEaveY, eaveZ + BLANKET]]),
  front: poly([roofPt(RX0, 1, BLANKET), roofPt(RX1, 1, BLANKET), roofPt(RX1, 0, BLANKET), roofPt(RX0, 0, BLANKET)]),
  /** Thickness edge and rounded overhang lip along the eave. */
  eave: lip([RX0 - 0.06, eaveY + 0.08, 0], [RX1 + 0.08, eaveY + 0.08, 0], eaveZ - thick * 0.5, BLANKET + thick * 0.5 + 0.08, 0.12, 21),
  rakeFront: rake(RX1 + 0.06, frontPt(RX1 + 0.06), 22),
  rakeBack: rake(RX1 + 0.06, backPt(RX1 + 0.06), 23),
  /** Rounded crest along the ridge. */
  ridge: cap(RX0 - 0.02, RX1 + 0.04, ridgeY - 0.26, ridgeY + 0.26, ridgeZ + 0.06, 0.2, 0, 0.12, 24),
  /** Irregular drifts: snow slid off the panels piles above the eave, and a ribbon lies above the top row. */
  drifts: [
    mound(onRoof, 7.3, 0.06, 0.7, 0.045, 0.12),
    mound(onRoof, 11.4, 0.055, 1.1, 0.04, 0.1),
    mound(onRoof, 15.6, 0.07, 0.5, 0.05, 0.14),
    mound(onRoof, 10.2, 0.95, 1.4, 0.03, 0.08),
  ] satisfies Tones[],
};

/** A few panel cells whose lower edge the snow slid off: [row, column, fraction of the row height]. */
export const PV_PEEKS: ReadonlyArray<readonly [number, number, number]> = [[0, 1, 0.16], [0, 4, 0.1], [1, 6, 0.12], [1, 2, 0.08]];

// ---- Ground -----------------------------------------------------------------------------------------------------

/** Gentle mounds on the snowed-over lawn. */
export const FIELD_MOUNDS: Tones[] = [
  mound(onGround, 19.6, 6.6, 2.2, 1.5, 0.34),
  mound(onGround, 21.6, 10.6, 1.5, 1.2, 0.26),
  mound(onGround, 14.3, 13.9, 1.9, 1.0, 0.24),
  mound(onGround, 18.6, 14.3, 1.7, 1.1, 0.3),
  mound(onGround, -1.8, 5.2, 1.1, 1.9, 0.3),
  mound(onGround, -2.0, 12.3, 0.9, 1.5, 0.24),
  mound(onGround, 5.0, 13.7, 0.8, 0.9, 0.2),
  mound(onGround, 9.0, 13.6, 1.0, 0.8, 0.18),
];

/** Drifts piled against the house walls (the path to the door stays clear). */
export const WALL_DRIFTS: Tones[] = [
  drift([7.95, WALL, 0], [10.0, WALL, 0], [0, 1], 0.8, 0.5, 31, true),
  drift([11.35, WALL, 0], [16.0, WALL, 0], [0, 1], 0.95, 0.58, 32, true),
];
/** Along the gable wall (its face is the shade side). */
export const SIDE_DRIFT: Tones = drift([HOUSE.x1, WALL, 0], [HOUSE.x1, HOUSE.y0 + 0.3, 0], [1, 0], 0.95, 0.62, 33, true);

/** Plough bank along the right edge of the driveway. */
export const DRIVE_BANK: Tones = drift([3.5, 11.1, 0], [3.65, 16.5, 0], [1, 0], 0.6, 0.36, 41);

const CURB_Y = STREET.y0 - 0.62;
/** Snowbank along the road, broken at the driveway and the garden path. */
export const ROAD_BANKS: Tones[] = [
  drift([-3.0, CURB_Y, 0], [0.45, CURB_Y, 0], [0, 1], 0.55, 0.4, 51),
  drift([3.85, CURB_Y, 0], [9.95, CURB_Y, 0], [0, 1], 0.55, 0.42, 52),
  drift([11.35, CURB_Y, 0], [23.3, CURB_Y, 0], [0, 1], 0.58, 0.46, 53),
];

/** Drifts on the garden side of the front hedges. */
export const HEDGE_DRIFTS: Tones[] = [
  drift([7.3, 16.05, 0], [9.8, 16.05, 0], [0, -1], 0.7, 0.45, 61, true),
  drift([11.5, 16.05, 0], [19.5, 16.05, 0], [0, -1], 0.75, 0.48, 62, true),
];
