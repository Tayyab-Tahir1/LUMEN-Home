// World layout of the illustrated home (metres). The front wall (y = WALL) carries the energy equipment so every
// cable meets at the Lumen hub: solar from the roof, battery and car from the left, grid from the street, home to the right.
// Equipment is drawn larger than life so it reads on a projector; cable anchors are derived from the equipment boxes.
import { bounds, box, iso, type V3 } from './iso';

export const HOUSE = { x0: 6, x1: 16, y0: 3, y1: 10.5, h: 6, storey: 3, ridgeY: 6.75, ridgeH: 2.6, over: 0.45, gableOver: 0.3 };
export const GARAGE = { x0: 0.4, x1: 6, y0: 4.4, y1: 10.5, h: 3.1 };
export const WALL = HOUSE.y1;
/** Equipment and conduits sit just proud of the front wall. */
export const PROUD = WALL + 0.06;

const slope = HOUSE.ridgeH / (HOUSE.y1 - HOUSE.ridgeY);
export const ROOF = {
  x0: HOUSE.x0 - HOUSE.gableOver,
  x1: HOUSE.x1 + HOUSE.gableOver,
  ridgeY: HOUSE.ridgeY,
  ridgeZ: HOUSE.h + HOUSE.ridgeH,
  eaveY: HOUSE.y1 + HOUSE.over,
  backEaveY: HOUSE.y0 - HOUSE.over,
  eaveZ: HOUSE.h - HOUSE.over * slope,
  thick: 0.22,
};

/** Point on the front roof slope: v = 0 at the eave, 1 at the ridge; `lift` raises it off the tiles. */
export function roofPt(x: number, v: number, lift = 0): V3 {
  return [x, ROOF.eaveY + (ROOF.ridgeY - ROOF.eaveY) * v, ROOF.eaveZ + (ROOF.ridgeZ - ROOF.eaveZ) * v + lift];
}

export const GARAGE_DOOR = { x0: 0.7, x1: 3.3, z1: 2.3 };
export const FRONT_DOOR = { x0: 10.15, x1: 11.15, z1: 2.25 };
/** The shade over the front door, jutting 0.75 m out from the wall. */
export const DOOR_CANOPY = box(FRONT_DOOR.x0 - 0.25, FRONT_DOOR.x1 + 0.25, WALL, WALL + 0.75, FRONT_DOOR.z1 + 0.18, FRONT_DOOR.z1 + 0.3);
/** Three stacked modules on the garage wall. */
export const BATTERY = { x0: 3.6, x1: 4.95, z0: 0.12, z1: 2.5, d: 0.44 };
export const WALLBOX = { x0: 5.14, x1: 5.86, z0: 0.66, z1: 1.68, d: 0.3 };
export const HUB = { x0: 6.18, x1: 7.73, z0: 0.72, z1: 2.42, d: 0.34 };
export const CAR = { x0: 1.0, x1: 3.1, y0: 11.55, y1: 16.35 };
/** Street-side meter cabinet, right of the car (clear of the car's badge); the service drop leaves from its top. */
export const METER = { x0: 5.8, x1: 7.0, y0: 15.3, y1: 15.9, z1: 1.75 };
export const POLE = { x: -0.9, y: 16.95, h: 7.5, arm: 1.2 };
/** Beside the back corner of the gable, leaving the lawn in front of it for the Home badge. */
export const HEAT_PUMP = { x0: 16.35, x1: 17.55, y0: 1.2, y1: 3.1, z1: 1.35 };
export const PV = { x0: 6.35, x1: 15.45, v0: 0.12, v1: 0.9, rows: 2 };

export const PLOT = { x0: -3.2, x1: 23.5, y0: 0.6, y1: 17.3, thick: 0.7 };
export const STREET = { y0: 17.3, y1: 20.2 };
export const DRIVE = { x0: 0.8, x1: 3.3 };
export const PATH = { x0: 10.25, x1: 11.05 };

/** A hanging cable from a to b (hub end first), with the exact end points. */
function sag(a: V3, b: V3, drop: number, n = 12): V3[] {
  const pts: V3[] = [a];
  for (let i = 1; i < n; i++) {
    const t = i / n;
    pts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t - drop * 4 * t * (1 - t)]);
  }
  pts.push(b);
  return pts;
}

const Y = PROUD;
export const CHARGE_PORT: V3 = [CAR.x1 + 0.02, CAR.y0 + 0.8, 0.9];
export const POLE_TOP: V3 = [POLE.x, POLE.y, POLE.h - 0.55];
const METER_MID = (METER.x0 + METER.x1) / 2;
const METER_MID_Y = (METER.y0 + METER.y1) / 2;
const METER_TOP: V3 = [METER_MID, METER_MID_Y, METER.z1];
const WALLBOX_MID = (WALLBOX.x0 + WALLBOX.x1) / 2;
/** Exits on the hub, ≥ 0.9 m apart so neighbouring 16 px lines keep a clear gap: solar and home leave the top,
 * grid the bottom, battery (above the wallbox) and car (into the wallbox) the left side. The battery cable climbs over
 * the wallbox and drops into the top of the battery, so a charging flow has a long, visible run. */
const HUB_L = HUB.x0 + 0.37;
const HUB_R = HUB_L + 0.95;
const EV_Z = (WALLBOX.z0 + WALLBOX.z1) / 2;
const BATT_Z = EV_Z + 0.92;
const BATT_TRAY_Z = GARAGE.h - 0.25;
const BATT_MID = (BATTERY.x0 + BATTERY.x1) / 2;

export type CableId = 'pv' | 'battery' | 'ev' | 'grid' | 'home';

export interface CableRoute {
  points: V3[];
  /** Indices [a, b] of a segment hidden inside a device (particles vanish there). */
  hidden?: Array<[number, number]>;
}

export const CABLES: Record<CableId, CableRoute> = {
  pv: {
    points: [[HUB_L, Y, HUB.z1], [HUB_L, Y, HOUSE.h - 0.35], [HUB_L, ROOF.eaveY - 0.05, ROOF.eaveZ + 0.02], roofPt(HUB_L, PV.v0 + 0.06, 0.12)],
  },
  battery: {
    points: [[HUB.x0, Y, BATT_Z], [WALLBOX.x0 + 0.3, Y, BATT_Z], [WALLBOX.x0 + 0.3, Y, BATT_TRAY_Z], [BATT_MID, Y, BATT_TRAY_Z], [BATT_MID, Y, BATTERY.z1]],
  },
  ev: {
    points: [
      [HUB.x0, Y, EV_Z], [WALLBOX.x1, Y, EV_Z],
      ...sag([WALLBOX_MID, Y + WALLBOX.d, WALLBOX.z0 + 0.2], CHARGE_PORT, 0.5, 10),
    ],
    hidden: [[1, 2]],
  },
  grid: {
    points: [
      [HUB_R, Y, HUB.z0], [HUB_R, Y, 0.03], [HUB_R, 13, 0.03], [METER_MID, 13, 0.03], [METER_MID, METER.y0, 0.03],
      ...sag(METER_TOP, POLE_TOP, 0.6, 14),
    ],
    hidden: [[4, 5]],
  },
  home: {
    points: [[HUB_R, Y, HUB.z1], [HUB_R, Y, HOUSE.storey], [HOUSE.x1 + 0.08, Y, HOUSE.storey], [HOUSE.x1 + 0.08, 4.1, HOUSE.storey]],
  },
};

/**
 * Silhouettes that hide a cable's particles where it passes behind them: the service drop runs behind the car on its
 * way from the meter up to the pole (the car is drawn over the conduit; particles vanish there too).
 */
export const OCCLUDERS: Partial<Record<CableId, V3[]>> = {
  grid: [[CAR.x0, CAR.y0, 1.7], [CAR.x1, CAR.y0, 1.7], [CAR.x1, CAR.y0, 0], [CAR.x1, CAR.y1, 0], [CAR.x0, CAR.y1, 0], [CAR.x0, CAR.y1, 1.7]],
};

/** Visible stretches of a cable in world points (device interiors removed). */
export function cableRuns(id: CableId): V3[][] {
  const { points, hidden = [] } = CABLES[id];
  const runs: V3[][] = [];
  let run: V3[] = [points[0]!];
  for (let i = 0; i < points.length - 1; i++) {
    if (hidden.some(([s, e]) => i >= s && i < e)) {
      if (run.length > 1) runs.push(run);
      run = [points[i + 1]!];
    } else {
      run.push(points[i + 1]!);
    }
  }
  if (run.length > 1) runs.push(run);
  return runs;
}

/** World anchor of each energy object's badge (the badge is offset from it on screen, see Badges). */
// Each badge has its own zone, checked at 1024×768, 1280×720 and 1440×900 so none covers its device or another badge:
// solar above the right of the ridge (inside the frame, clear of the headline and the panels), home on the lawn beside
// the gable, grid up-right of the pole top (below a two-line island headline), battery on the garage roof (left of the
// solar cable), car on the street.
export const BADGE_ANCHOR: Record<CableId, V3> = {
  pv: roofPt(14.7, 1.04, 1.1),
  battery: [BATTERY.x1, WALL + BATTERY.d, BATTERY.z1 + 0.7],
  ev: [CAR.x1 + 0.1, CAR.y1 + 0.1, 0],
  grid: [POLE.x + 2.03, POLE.y, POLE.h + 2.34],
  home: [HOUSE.x1 + 0.35, 4.5, 0],
};

/** Everything that must stay inside the frame (ground corners are allowed to crop). */
const KEEP_IN_VIEW: V3[] = [
  [ROOF.x0, ROOF.ridgeY, ROOF.ridgeZ + 0.5], [ROOF.x1 + 5.8, ROOF.backEaveY, 0],
  [POLE.x - POLE.arm - 0.5, POLE.y, POLE.h + 0.4], [POLE.x - POLE.arm - 0.5, POLE.y, 0], [CAR.x1, CAR.y1 + 1.2, 0],
  [HOUSE.x1, HOUSE.y1 + 0.5, 0],
];
const b = bounds(KEEP_IN_VIEW);
const PAD = 12;
export const VIEWBOX = { x: b.minX - PAD, y: b.minY - PAD, w: b.maxX - b.minX + 2 * PAD, h: b.maxY - b.minY + 2 * PAD };

/** Badge position as a % of the frame, for the HTML overlay. */
export function toPercent(p: V3): { left: number; top: number } {
  const [x, y] = iso(p);
  return { left: ((x - VIEWBOX.x) / VIEWBOX.w) * 100, top: ((y - VIEWBOX.y) / VIEWBOX.h) * 100 };
}

/** PV columns scale gently with the installed peak power. */
export function pvColumns(kWp: number): number {
  return kWp >= 8.5 ? 8 : kWp >= 6.5 ? 7 : 6;
}
