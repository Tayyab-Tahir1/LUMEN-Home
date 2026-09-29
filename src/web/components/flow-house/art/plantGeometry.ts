// Tree, shrub and garden-bed geometry, shared by the art and its tests.
import { iso } from '../iso';

export interface Circle {
  cx: number;
  cy: number;
  r: number;
}

export interface TreeParts {
  trunk: { x0: number; x1: number; y0: number; y1: number; z1: number };
  /** Height where the trunk enters the canopy's shadow. */
  collarZ: number;
  /** Shade, mid and sunlit lobes, back to front. */
  canopy: readonly [Circle, Circle, Circle];
}

const TRUNK_HALF = 0.12;
/** The trunk runs up into the canopy (its top sits inside the lowest lobe), so there is never a gap between them. */
const TRUNK_TOP = 2.0;
const COLLAR = 1.25;
const CANOPY_Z = 2.3;
const CANOPY_R = 26;

export function treeParts(x: number, y: number, s: number): TreeParts {
  const [cx, cy] = iso([x, y, CANOPY_Z * s]);
  const r = CANOPY_R * s;
  return {
    trunk: { x0: x - TRUNK_HALF * s, x1: x + TRUNK_HALF * s, y0: y - TRUNK_HALF * s, y1: y + TRUNK_HALF * s, z1: TRUNK_TOP * s },
    collarZ: COLLAR * s,
    canopy: [
      { cx: cx + r * 0.28, cy: cy + r * 0.1, r: r * 0.78 },
      { cx: cx - r * 0.2, cy: cy + r * 0.18, r: r * 0.72 },
      { cx: cx - r * 0.02, cy: cy - r * 0.34, r: r * 0.66 },
    ],
  };
}

/** A low round shrub: three lobes on the ground at (x, y). */
export function shrubLobes(x: number, y: number, s: number): readonly [Circle, Circle, Circle] {
  const [cx, cy] = iso([x, y, 0.42 * s]);
  const r = 15 * s;
  return [
    { cx: cx + r * 0.35, cy: cy + r * 0.12, r: r * 0.72 },
    { cx: cx - r * 0.3, cy: cy + r * 0.15, r: r * 0.68 },
    { cx, cy: cy - r * 0.25, r: r * 0.66 },
  ];
}

/** Snow resting on a lobe: the top arc with a soft, wavy lower edge. */
export function lobeCap({ cx, cy, r }: Circle, seed: number): string {
  const pts: Array<[number, number]> = [];
  const n = 9;
  for (let i = 0; i <= n; i++) {
    const a = Math.PI * (1.12 + (0.76 * i) / n);
    pts.push([cx + r * 1.02 * Math.cos(a), cy + r * 1.02 * Math.sin(a)]);
  }
  for (let i = n; i >= 0; i--) {
    const a = Math.PI * (1.12 + (0.76 * i) / n);
    const k = 0.5 + 0.12 * Math.sin(i * 1.7 + seed);
    pts.push([cx + r * 0.9 * Math.cos(a), cy + r * 1.02 * Math.sin(a) * k - r * 0.1]);
  }
  return pts.map(([px, py], i) => `${i === 0 ? 'M' : 'L'}${px.toFixed(1)} ${py.toFixed(1)}`).join('') + 'Z';
}
