// Isometric projection on a 30° grid. World units are metres: x runs right-down, y left-down, z up.
// Screen = viewBox units. Every face of the illustration is generated from these helpers so angles stay exact.

export type V3 = readonly [x: number, y: number, z: number];
export type P2 = readonly [x: number, y: number];

/** Pixels (viewBox units) per metre. */
export const SCALE = 30;
const C = Math.cos(Math.PI / 6);
const S = 0.5;

export function iso([x, y, z]: V3): P2 {
  return [(x - y) * C * SCALE, ((x + y) * S - z) * SCALE];
}

const fmt = (n: number): string => (Math.round(n * 10) / 10).toString();

/** SVG path for a closed polygon of world points. */
export function poly(points: readonly V3[]): string {
  return points.map((p, i) => {
    const [x, y] = iso(p);
    return `${i === 0 ? 'M' : 'L'}${fmt(x)} ${fmt(y)}`;
  }).join('') + 'Z';
}

/** SVG path for an open polyline of world points. */
export function line(points: readonly V3[]): string {
  return points.map((p, i) => {
    const [x, y] = iso(p);
    return `${i === 0 ? 'M' : 'L'}${fmt(x)} ${fmt(y)}`;
  }).join('');
}

export interface BoxFaces {
  top: string;
  /** Face at y = y1 (normal +y), drawn lower-left on screen. */
  left: string;
  /** Face at x = x1 (normal +x), drawn lower-right on screen. */
  right: string;
  /** Screen outline of the visible silhouette (hit area / focus ring). */
  outline: string;
}

/** The three visible faces of an axis-aligned box [x0,x1]×[y0,y1]×[z0,z1]. */
export function box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): BoxFaces {
  return {
    top: poly([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]]),
    left: poly([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]]),
    right: poly([[x1, y1, z1], [x1, y0, z1], [x1, y0, z0], [x1, y1, z0]]),
    outline: poly([[x0, y0, z1], [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y1, z1]]),
  };
}

/** A rectangle lying on the front wall plane y = const: u along x, v along z. */
export function onFront(y: number, x0: number, x1: number, z0: number, z1: number): string {
  return poly([[x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]]);
}

/** A rectangle lying on the side wall plane x = const: u along y (decreasing to the right on screen), v along z. */
export function onSide(x: number, y0: number, y1: number, z0: number, z1: number): string {
  return poly([[x, y1, z1], [x, y0, z1], [x, y0, z0], [x, y1, z0]]);
}

/** Axis-aligned screen bounds of world points. */
export function bounds(points: readonly V3[]): { minX: number; minY: number; maxX: number; maxY: number } {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    const [x, y] = iso(p);
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  return { minX, minY, maxX, maxY };
}

/** Linear interpolation between two world points. */
export function lerp3(a: V3, b: V3, t: number): V3 {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}
