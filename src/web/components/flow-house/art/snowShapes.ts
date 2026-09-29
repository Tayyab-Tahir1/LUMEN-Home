// Piled-snow geometry on the 30° iso grid: domed mounds, drifts and banks with an uneven edge, and ledge caps with a
// rounded overhang lip. Pure functions of world coordinates; callers build their shapes once at module load, so no
// path changes per tick. Three tones per shape: shadow body, mid face and a sunlit crest.
import { iso, SCALE, type P2, type V3 } from '../iso';

const fmt = (n: number): string => (Math.round(n * 10) / 10).toString();

/** A smooth curve through screen points (Catmull-Rom as cubic Béziers). */
export function smooth(pts: readonly P2[], closed: boolean): string {
  const n = pts.length;
  if (n < 2) return '';
  const at = (i: number): P2 => (closed ? pts[(i + n) % n]! : pts[Math.min(n - 1, Math.max(0, i))]!);
  let d = `M${fmt(pts[0]![0])} ${fmt(pts[0]![1])}`;
  const last = closed ? n : n - 1;
  for (let i = 0; i < last; i++) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const c1: P2 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2: P2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += `C${fmt(c1[0])} ${fmt(c1[1])} ${fmt(c2[0])} ${fmt(c2[1])} ${fmt(p2[0])} ${fmt(p2[1])}`;
  }
  return closed ? `${d}Z` : d;
}

/** Deterministic 0–1 noise, smooth in t: a few seeded sines. */
export function wobble(seed: number, t: number): number {
  const a = Math.sin(seed * 12.9898) * 43758.5453;
  const ph = a - Math.floor(a);
  return 0.5 + 0.28 * Math.sin((t * 2.3 + ph) * Math.PI * 2) + 0.18 * Math.sin((t * 5.1 + ph * 3.7) * Math.PI * 2);
}

export interface Tones {
  /** Blue-grey shadow side: the silhouette pushed towards the shade (+x), peeking out lower right. */
  shadow: string;
  /** The body, in the mid tone. */
  mid: string;
  /** Sunlit crest, upper left. */
  lit: string;
}

/** Maps a (u, v) footprint coordinate to a world point (the ground, a roof slope …). */
export type Place = (u: number, v: number) => V3;
export const onGround: Place = (u, v) => [u, v, 0];

/**
 * A soft dome on a footprint ellipse centred at (u, v): the footprint's upper screen half is lifted by the height, so the
 * top reads rounded and the base sits flat. The shadow copy leans to +x, the lit crest sits up and to the left.
 */
export function mound(place: Place, u: number, v: number, ru: number, rv: number, h: number, n = 28): Tones {
  const ring = (k: number, lift: number, du: number, dv: number): P2[] => {
    const base: P2[] = [];
    for (let i = 0; i < n; i++) {
      const a = (2 * Math.PI * i) / n;
      base.push(iso(place(u + du + ru * k * Math.cos(a), v + dv + rv * k * Math.sin(a))));
    }
    const ys = base.map((p) => p[1]);
    const top = Math.min(...ys);
    const bottom = Math.max(...ys);
    return base.map(([x, y]) => {
      const up = bottom === top ? 0 : (bottom - y) / (bottom - top);
      return [x, y - h * lift * SCALE * up ** 0.7];
    });
  };
  return {
    shadow: smooth(ring(1.02, 0.8, ru * 0.14, rv * 0.02), true),
    mid: smooth(ring(1, 1, 0, 0), true),
    lit: smooth(ring(0.62, 1.1, -ru * 0.16, -rv * 0.14), true),
  };
}

/**
 * An elongated drift along a → b on the ground. `normal` points to the side it spreads towards; with `wall` the crest
 * leans on a wall at a → b (a drift piled against a house or fence), otherwise it is a free bank.
 */
export function drift(a: V3, b: V3, normal: readonly [number, number], width: number, h: number, seed: number, wall = false, n = 18): Tones {
  const [nx, ny] = normal;
  const pt = (t: number, off: number, z: number): P2 => iso([a[0] + (b[0] - a[0]) * t + nx * off, a[1] + (b[1] - a[1]) * t + ny * off, z]);
  const ts = Array.from({ length: n + 1 }, (_, i) => i / n);
  const taper = (t: number): number => Math.sin(Math.PI * t) ** 0.55;
  const hAt = (t: number): number => h * taper(t) * (0.7 + 0.6 * wobble(seed, t));
  const wAt = (t: number): number => width * (0.55 + 0.45 * taper(t)) * (0.8 + 0.4 * wobble(seed + 7, t));
  const crestOff = (t: number): number => (wall ? 0.02 : wAt(t) * 0.35);
  const crest = ts.map((t) => pt(t, crestOff(t), hAt(t)));
  const along = (k: number, zk: number): P2[] => ts.map((t) => pt(t, crestOff(t) + (wAt(t) - crestOff(t)) * k, hAt(t) * zk)).reverse();
  const toShade = (p: P2): P2 => [p[0] + 5, p[1] + 2.5];
  return {
    shadow: smooth([...crest.map(toShade), ...along(1.12, 0).map(toShade)], true),
    mid: smooth([...crest, ...along(1, 0)], true),
    lit: smooth([...crest, ...along(0.42, 0.62)], true),
  };
}

export interface CapShapes {
  top: string;
  /** Face towards +y (lower left on screen). */
  left: string;
  /** Face towards +x (lower right on screen, the shade side). */
  right: string;
  /** Soft shadow the lip casts on the faces below it. */
  cast: string;
}

/** Lip along p → q (world): `t` thick above z, its lower edge a row of rounded bulges hanging up to `drip` below z. */
export function lip(p: V3, q: V3, z: number, t: number, drip: number, seed: number): string {
  const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
  const k = Math.max(2, Math.round(len / 0.6));
  const at = (s: number, zz: number): P2 => iso([p[0] + (q[0] - p[0]) * s, p[1] + (q[1] - p[1]) * s, zz]);
  const pt = ([x, y]: P2): string => `${fmt(x)} ${fmt(y)}`;
  let d = `M${pt(at(0, z + t))}L${pt(at(1, z + t))}L${pt(at(1, z))}`;
  for (let i = k; i > 0; i--) {
    const s0 = i / k;
    const s1 = (i - 1) / k;
    const deep = drip * (0.55 + 0.9 * wobble(seed, (s0 + s1) / 2));
    // A quadratic through the midpoint twice as deep as the bulge: a rounded belly between shallow cusps.
    d += `Q${pt(at((s0 + s1) / 2, z - deep * 2))} ${pt(at(s1, z - drip * 0.1))}`;
  }
  return `${d}Z`;
}

/** A snow cap on a box top [x0,x1]×[y0,y1] at height z: `t` thick, `over` past the edges, lips `drip` deep. Without
 *  `rightFace` the +x edge stops flush (the box abuts something taller there, like the garage against the house). */
export function cap(x0: number, x1: number, y0: number, y1: number, z: number, t: number, over: number, drip: number, seed = 1, rightFace = true): CapShapes {
  const X0 = x0 - over;
  const X1 = rightFace ? x1 + over : x1;
  const Y0 = y0 - over;
  const Y1 = y1 + over;
  // The top bulges a little in the middle, so it reads as a soft pillow rather than a slab.
  const topPts: P2[] = [
    iso([X0, Y0, z + t]), iso([(X0 + X1) / 2, Y0, z + t * 1.25]), iso([X1, Y0, z + t]), iso([X1, (Y0 + Y1) / 2, z + t * 1.2]),
    iso([X1, Y1, z + t]), iso([(X0 + X1) / 2, Y1, z + t * 1.2]), iso([X0, Y1, z + t]), iso([X0, (Y0 + Y1) / 2, z + t * 1.25]),
  ];
  const castDepth = Math.max(0.06, drip * 1.4);
  const cast = [
    iso([x0, y1 + 0.01, z]), iso([x1, y1 + 0.01, z]), iso([x1 + 0.01, y1, z]), iso([x1 + 0.01, y0, z]),
    iso([x1 + 0.01, y0, z - castDepth]), iso([x1 + 0.01, y1, z - castDepth * 1.3]), iso([x1, y1 + 0.01, z - castDepth * 1.3]), iso([x0, y1 + 0.01, z - castDepth]),
  ].map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${fmt(x)} ${fmt(y)}`).join('') + 'Z';
  return {
    top: smooth(topPts, true),
    left: lip([X0, Y1, 0], [X1, Y1, 0], z, t, drip, seed),
    right: rightFace ? lip([X1, Y1, 0], [X1, Y0, 0], z, t, drip, seed + 3) : '',
    cast,
  };
}
