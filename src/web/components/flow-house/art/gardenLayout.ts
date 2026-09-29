// The garden's fixed layout: mowing stripes, grass tufts, the stepping-stone path and the flower beds.
import { box, iso, poly, type BoxFaces, type P2 } from '../iso';
import { DRIVE, PATH, PLOT, STREET, WALL } from '../scene';

const LAWN_END = STREET.y0 - 0.7;

/** Alternate mowing stripes across the lawn. */
export const STRIPES: string[] = [];
for (let y = PLOT.y0 + 0.7; y + 0.7 <= LAWN_END; y += 1.4) {
  STRIPES.push(poly([[PLOT.x0, y, 0], [PLOT.x1, y, 0], [PLOT.x1, y + 0.7, 0], [PLOT.x0, y + 0.7, 0]]));
}

function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

/** Where no grass grows: paving, the house and garage footprint, the curb. */
function onGrass(x: number, y: number): boolean {
  if (y > LAWN_END - 0.2 || y < PLOT.y0 + 0.2 || x < PLOT.x0 + 0.2 || x > PLOT.x1 - 0.2) return false;
  if (x > 0.2 && x < 16.2 && y > 2.8 && y < 10.7) return false;
  if (y > WALL && x > DRIVE.x0 - 0.6 && x < DRIVE.x1 + 0.6) return false;
  if (y > WALL && x > PATH.x0 - 0.35 && x < PATH.x1 + 0.35) return false;
  return true;
}

/** A tuft: three short blades, bottom-centred at a screen point. */
function tuft([x, y]: P2, k: number): string {
  const f = (n: number): string => n.toFixed(1);
  return `M${f(x - 3 * k)} ${f(y)}L${f(x - 1.4 * k)} ${f(y - 5 * k)}M${f(x)} ${f(y)}L${f(x + 0.3 * k)} ${f(y - 6.5 * k)}M${f(x + 3 * k)} ${f(y)}L${f(x + 1.6 * k)} ${f(y - 4.6 * k)}`;
}

export const TUFTS: string[] = (() => {
  const r = seeded(0x7a11);
  const out: string[] = [];
  for (let i = 0; i < 160 && out.length < 54; i++) {
    const x = PLOT.x0 + r() * (PLOT.x1 - PLOT.x0);
    const y = PLOT.y0 + r() * (LAWN_END - PLOT.y0);
    if (onGrass(x, y)) out.push(tuft(iso([x, y, 0]), 0.8 + r() * 0.5));
  }
  return out;
})();

/** Under snow only a few tufts poke through, just past the drifts at the walls. */
export const SNOW_TUFTS: string[] = ([[17.2, 5.1], [17.3, 7.5], [17.15, 9.2], [12.3, 11.62], [15.1, 11.66]] as const).map(([x, y]) => tuft(iso([x, y, 0]), 0.9));

/** Gravel strip from the pavement to the door step, with stepping stones. */
export const PATH_GRAVEL = poly([[PATH.x0 - 0.2, WALL + 0.5, 0], [PATH.x1 + 0.2, WALL + 0.5, 0], [PATH.x1 + 0.2, LAWN_END, 0], [PATH.x0 - 0.2, LAWN_END, 0]]);
export const STONES: BoxFaces[] = [];
for (let i = 0, y = WALL + 0.72; y + 0.55 < LAWN_END - 0.1; i++, y += 0.84) {
  const dx = i % 2 === 0 ? -0.06 : 0.07;
  STONES.push(box(PATH.x0 + dx, PATH.x1 + dx, y, y + 0.58, 0, 0.06));
}

export interface Bed {
  soil: BoxFaces;
  plants: Array<{ at: P2; bloom: 0 | 1 | 2 | null }>;
}

function bed(x0: number, x1: number): Bed {
  const soil = box(x0, x1, WALL + 0.06, WALL + 0.82, 0, 0.16);
  const plants: Bed['plants'] = [];
  const n = Math.max(2, Math.round((x1 - x0) / 0.46));
  for (let i = 0; i < n; i++) {
    const x = x0 + ((i + 0.5) * (x1 - x0)) / n;
    const y = WALL + (i % 2 === 0 ? 0.36 : 0.56);
    plants.push({ at: iso([x, y, 0.36]), bloom: i % 4 === 3 ? null : ((i % 3) as 0 | 1 | 2) });
  }
  return { soil, plants };
}

/** Flower beds under the kitchen and living-room windows. */
export const BEDS: Bed[] = [bed(8.1, 9.95), bed(11.45, 15.75)];
