// Geometry of the Home tab's illustrated house (HouseFigure.tsx): the viewBox, where each part stands, the cable
// routes into the Lumen hub, and where the five value chips sit. Pure functions only, so the chip layout the
// component renders is the exact layout the overlap tests check (tests/web/mobile/houseGeometry.test.ts).
//
// Scene, left to right on one ground line (front view, not the desktop's 30° iso): grid pole with a service drop →
// utility annex carrying the wall battery and the Lumen hub → hip-roof house with a 10-cell PV array and a heat
// pump in front → wallbox and the car on the driveway. One conduit runs underground from the hub to the wallbox.
import type { NodeId } from '../../app/flowLabels';

export interface Point {
  x: number;
  y: number;
}

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface NamedBox {
  name: string;
  box: Box;
}

/** viewBox units == rendered px at a 390-wide phone: the house card spans the screen minus the page's 16 px side
 *  padding and the card's 1 px border, each doubled (390 − 34 = 356). The SVG scales fluidly for other widths. */
export const HOUSE_VIEWBOX = { w: 356, h: 412 } as const;
export const GROUND_Y = 300;

/** Screen-width chrome around the figure: page padding (16×2) + card border (1×2). */
const CONTENT_WIDTH_INSET = 34;

export function contentWidthAt(screenWidth: number): number {
  return screenWidth - CONTENT_WIDTH_INSET;
}

export function scaleAt(screenWidth: number): number {
  return contentWidthAt(screenWidth) / HOUSE_VIEWBOX.w;
}

/** The Lumen hub box on the annex wall; every cable ends on its edge. */
export const HUB_BOX = { x: 78, y: 230, w: 28, h: 32 } as const;

/** Where each part stands (viewBox units) — shared by the art and the overlap boxes. */
export const PARTS = {
  pole: { x: 14, top: 112, armY: 126, armX0: 4, armX1: 40 },
  annex: { x0: 38, x1: 116, roofY: 214, mastX: 84, mastTop: 194 },
  battery: { x: 46, y: 234, w: 24, h: 60 },
  house: { x0: 116, x1: 222, wallTop: 194, eaveX0: 108, eaveX1: 230, ridgeY: 124, ridgeX0: 138, ridgeX1: 200 },
  heatPump: { x: 186, y: 268, w: 36, h: 32 },
  charger: { x: 238, y: 256, w: 10, h: 44 },
  car: { x: 252, y: 250, w: 100, h: 50 },
  conduitY: 308,
  homeSocket: { x: 152, y: 246 },
} as const;

export interface Cable {
  id: NodeId;
  /** Part end first, hub end last. */
  points: Point[];
  d: string;
  length: number;
}

function sampleQuad(a: Point, c: Point, b: Point, steps: number): Point[] {
  const out: Point[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    out.push({ x: u * u * a.x + 2 * u * t * c.x + t * t * b.x, y: u * u * a.y + 2 * u * t * c.y + t * t * b.y });
  }
  return out;
}

function polyLength(points: readonly Point[]): number {
  let len = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    len += Math.hypot(b.x - a.x, b.y - a.y);
  }
  return len;
}

function cable(id: NodeId, points: Point[]): Cable {
  const d = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
  return { id, points, d, length: polyLength(points) };
}

const hubTop = HUB_BOX.y;
const hubBottom = HUB_BOX.y + HUB_BOX.h;
const hubRight = HUB_BOX.x + HUB_BOX.w;

/** Cable routes, part → hub. The grid's is an overhead service drop sagging from the pole's crossarm to the
 *  weatherhead mast on the annex roof, then down the mast into the hub. */
export const CABLES: Record<NodeId, Cable> = {
  grid: cable('grid', [
    ...sampleQuad({ x: 36, y: 128 }, { x: 56, y: 190 }, { x: PARTS.annex.mastX, y: 198 }, 10),
    { x: PARTS.annex.mastX, y: hubTop },
  ]),
  pv: cable('pv', [
    { x: 126, y: 188 },
    { x: 100, y: 188 },
    { x: 100, y: hubTop },
  ]),
  battery: cable('battery', [
    { x: PARTS.battery.x + PARTS.battery.w, y: 280 },
    { x: 86, y: 280 },
    { x: 86, y: hubBottom },
  ]),
  ev: cable('ev', [
    { x: 243, y: 276 },
    { x: 243, y: PARTS.conduitY },
    { x: 100, y: PARTS.conduitY },
    { x: 100, y: hubBottom },
  ]),
  home: cable('home', [
    { x: PARTS.homeSocket.x, y: PARTS.homeSocket.y },
    { x: hubRight, y: PARTS.homeSocket.y },
  ]),
};

/** Point `dist` units along a cable from its part end. */
function pointAlong(c: Cable, dist: number): Point {
  let left = Math.max(0, Math.min(c.length, dist));
  for (let i = 1; i < c.points.length; i++) {
    const a = c.points[i - 1]!;
    const b = c.points[i]!;
    const seg = Math.hypot(b.x - a.x, b.y - a.y);
    if (left <= seg || i === c.points.length - 1) {
      const k = seg === 0 ? 0 : Math.min(1, left / seg);
      return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
    }
    left -= seg;
  }
  return c.points[0]!;
}

/** Total length of a flow's journey: its source cable into the hub, then its sink cable out. */
export function journeyLength(path: { from: NodeId; to: NodeId }): number {
  return CABLES[path.from].length + CABLES[path.to].length;
}

/** Point at `t` (0–1) along a flow's part → hub → part journey, parameterised by length so dots move at a
 *  constant speed across segments of different lengths. */
export function pointAtFlowPath(path: { from: NodeId; to: NodeId }, t: number): Point {
  const from = CABLES[path.from];
  const to = CABLES[path.to];
  const d = Math.max(0, Math.min(1, t)) * (from.length + to.length);
  if (d <= from.length) return d === 0 ? { ...from.points[0]! } : pointAlong(from, d);
  return pointAlong(to, to.length - (d - from.length));
}

/** Where the art stands (viewBox units), for the chip overlap check. */
function artBoxes(carHome: boolean): NamedBox[] {
  const { pole, annex, battery, house, heatPump, charger, car } = PARTS;
  const boxes: NamedBox[] = [
    { name: 'art-pole', box: { x0: pole.armX0, y0: pole.top, x1: pole.armX1, y1: GROUND_Y } },
    { name: 'art-service-drop', box: { x0: 34, y0: 124, x1: 88, y1: 200 } },
    { name: 'art-annex', box: { x0: annex.x0, y0: annex.mastTop, x1: annex.x1, y1: GROUND_Y } },
    { name: 'art-battery', box: { x0: battery.x, y0: battery.y, x1: battery.x + battery.w, y1: battery.y + battery.h } },
    { name: 'art-house', box: { x0: house.eaveX0, y0: 108, x1: house.eaveX1, y1: GROUND_Y } },
    { name: 'art-heat-pump', box: { x0: heatPump.x, y0: heatPump.y, x1: heatPump.x + heatPump.w, y1: GROUND_Y } },
    { name: 'art-charger', box: { x0: charger.x - 2, y0: charger.y, x1: charger.x + charger.w + 2, y1: GROUND_Y } },
    { name: 'art-conduit', box: { x0: 94, y0: GROUND_Y, x1: 249, y1: PARTS.conduitY + 6 } },
  ];
  boxes.push(
    carHome
      ? { name: 'art-car', box: { x0: car.x, y0: car.y, x1: car.x + car.w, y1: GROUND_Y } }
      : { name: 'art-car-away', box: { x0: 262, y0: 268, x1: 344, y1: 296 } },
  );
  return boxes;
}

export function artBoxesAt(screenWidth: number, opts: { carHome: boolean }): NamedBox[] {
  const s = scaleAt(screenWidth);
  return artBoxes(opts.carHome).map(({ name, box }) => ({
    name,
    box: { x0: box.x0 * s, y0: box.y0 * s, x1: box.x1 * s, y1: box.y1 * s },
  }));
}

/** Chip size and spacing, in real (unscaled) px — HTML overlays, so the type stays legible at any width. */
/** `h` fits the content: 8 + 26 (icon row) + 4 + 15 + 4 + 15 + 8 = 80, plus 2 for the border. */
export const CHIP = { h: 82, pad: 10, gap: 8, top: 10, groundRowY: 320, roofCenterX: 169 } as const;

export function chipWidthAt(screenWidth: number): number {
  return (contentWidthAt(screenWidth) - 2 * CHIP.pad - 2 * CHIP.gap) / 3;
}

/**
 * Real-px chip boxes inside the figure at a given screen width. Sky row: Grid over the pole, Solar over the roof
 * (pushed right if it would crowd Grid). Ground row, in the art's left-to-right order: Battery, Home, Car.
 */
export function chipLayout(screenWidth: number): Record<NodeId, Box> {
  const cw = contentWidthAt(screenWidth);
  const s = scaleAt(screenWidth);
  const w = chipWidthAt(screenWidth);
  const box = (x0: number, y0: number): Box => ({ x0, y0, x1: x0 + w, y1: y0 + CHIP.h });
  const pvX = Math.min(cw - CHIP.pad - w, Math.max(CHIP.pad + w + 12, CHIP.roofCenterX * s - w / 2));
  const groundY = CHIP.groundRowY * s;
  return {
    grid: box(CHIP.pad, CHIP.top),
    pv: box(pvX, CHIP.top),
    battery: box(CHIP.pad, groundY),
    home: box(CHIP.pad + w + CHIP.gap, groundY),
    ev: box(CHIP.pad + 2 * (w + CHIP.gap), groundY),
  };
}

/** The "On backup" tag (island mode): top-right, in the sky beside the solar chip, in real px. */
export const BACKUP_TAG = { w: 88, h: 26 } as const;

export function backupTagBox(screenWidth: number): Box {
  const x1 = contentWidthAt(screenWidth) - CHIP.pad;
  return { x0: x1 - BACKUP_TAG.w, y0: CHIP.top, x1, y1: CHIP.top + BACKUP_TAG.h };
}

/** The figure's own box at a given width; only the horizontal edges clip (height follows the viewBox). */
export function containerBox(screenWidth: number): Box {
  return { x0: 0, y0: 0, x1: contentWidthAt(screenWidth), y1: HOUSE_VIEWBOX.h * scaleAt(screenWidth) };
}

function intersects(a: Box, b: Box): boolean {
  return a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
}

/** Every pair of boxes that overlaps — empty means the layout is clean. */
export function findOverlaps(boxes: readonly NamedBox[]): Array<[string, string]> {
  const hits: Array<[string, string]> = [];
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const bi = boxes[i]!;
      const bj = boxes[j]!;
      if (intersects(bi.box, bj.box)) hits.push([bi.name, bj.name]);
    }
  }
  return hits;
}

/** Every box that pokes outside the container. */
export function findOutOfBounds(boxes: readonly NamedBox[], container: Box): string[] {
  return boxes
    .filter((b) => b.box.x0 < container.x0 || b.box.x1 > container.x1 || b.box.y0 < container.y0 || b.box.y1 > container.y1)
    .map((b) => b.name);
}
