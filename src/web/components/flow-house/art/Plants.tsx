// Trees, trimmed hedges and shrubs. Under snow each carries caps on its canopy or top.
import { box, iso } from '../iso';
import type { ScenePalette } from '../palette';
import { lobeCap, shrubLobes, treeParts, type Circle } from './plantGeometry';
import { CapArt } from './SnowCaps';
import { cap } from './snowShapes';

interface PlantProps {
  P: ScenePalette;
  snow: boolean;
}

function LobeSnow({ lobes, P, seed }: { lobes: readonly Circle[]; P: ScenePalette; seed: number }) {
  return (
    <g data-snow-layer="canopy" pointerEvents="none">
      {lobes.map((c, i) => <path key={i} d={lobeCap(c, seed + i)} fill={i === 0 ? P.snowMid : P.snowLit} stroke={P.snowShadow} strokeWidth={0.8} />)}
    </g>
  );
}

export function Tree({ x, y, s, P, snow }: PlantProps & { x: number; y: number; s: number }) {
  const t = treeParts(x, y, s);
  const { x0, x1, y0, y1, z1 } = t.trunk;
  const trunk = box(x0, x1, y0, y1, 0, z1);
  const collar = box(x0, x1, y0, y1, t.collarZ, z1);
  const [shade, mid, top] = t.canopy;
  const [gx, gy] = iso([x + 0.5 * s, y - 0.3 * s, 0]);
  const r = 26 * s;
  return (
    <g>
      <ellipse cx={gx} cy={gy} rx={r * 0.9} ry={r * 0.42} fill={P.shadow} />
      <path d={trunk.left} fill={P.trunk} />
      <path d={trunk.right} fill={P.trunk} opacity={0.8} />
      <path d={collar.left} fill={P.foliageShade} opacity={0.55} />
      <path d={collar.right} fill={P.foliageShade} opacity={0.7} />
      <circle cx={shade.cx} cy={shade.cy} r={shade.r} fill={P.foliageShade} className="fh-t" />
      <circle cx={mid.cx} cy={mid.cy} r={mid.r} fill={P.foliageMid} className="fh-t" />
      <circle cx={top.cx} cy={top.cy} r={top.r} fill={P.foliage} className="fh-t" />
      <circle cx={top.cx - r * 0.28} cy={top.cy - r * 0.08} r={r * 0.22} fill="#fff" opacity={0.12} />
      {snow && <LobeSnow lobes={[shade, top]} P={P} seed={x + y} />}
    </g>
  );
}

export function Shrub({ x, y, s, P, snow }: PlantProps & { x: number; y: number; s: number }) {
  const lobes = shrubLobes(x, y, s);
  const [gx, gy] = iso([x + 0.25 * s, y - 0.1 * s, 0]);
  return (
    <g>
      <ellipse cx={gx} cy={gy} rx={17 * s} ry={7 * s} fill={P.shadow} />
      <circle cx={lobes[0].cx} cy={lobes[0].cy} r={lobes[0].r} fill={P.hedgeShade} className="fh-t" />
      <circle cx={lobes[1].cx} cy={lobes[1].cy} r={lobes[1].r} fill={P.hedge} className="fh-t" />
      <circle cx={lobes[2].cx} cy={lobes[2].cy} r={lobes[2].r} fill={P.hedgeTop} className="fh-t" />
      {snow && <LobeSnow lobes={[lobes[0], lobes[2]]} P={P} seed={x * 3 + y} />}
    </g>
  );
}

const HEDGE_H = 0.62;

/** A trimmed hedge: a clipped box with a leafy rounded front edge. */
export function Hedge({ x0, x1, y0, y1, P, snow }: PlantProps & { x0: number; x1: number; y0: number; y1: number }) {
  const b = box(x0, x1, y0, y1, 0, HEDGE_H);
  const alongX = x1 - x0 >= y1 - y0;
  const len = alongX ? x1 - x0 : y1 - y0;
  const n = Math.max(2, Math.round(len / 0.38));
  const bumps = Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n;
    return iso(alongX ? [x0 + (x1 - x0) * t, y1, HEDGE_H - 0.04] : [x1, y0 + (y1 - y0) * t, HEDGE_H - 0.04]);
  });
  const leaves = Array.from({ length: n }, (_, i) => {
    const t = (i + 0.5) / n;
    return iso(alongX ? [x0 + (x1 - x0) * t, y1, HEDGE_H * (0.3 + 0.35 * ((i * 7) % 3) / 2)] : [x1, y0 + (y1 - y0) * t, HEDGE_H * (0.3 + 0.35 * ((i * 5) % 3) / 2)]);
  });
  return (
    <g className="fh-edge">
      <path d={b.left} fill={P.hedge} stroke={P.hedgeShade} className="fh-t" />
      <path d={b.right} fill={P.hedgeShade} stroke={P.hedgeShade} className="fh-t" />
      <path d={b.top} fill={P.hedgeTop} stroke={P.hedgeShade} className="fh-t" />
      {leaves.map(([lx, ly], i) => <circle key={`l${i}`} cx={lx} cy={ly} r={2.2} fill={P.hedgeShade} opacity={0.55} className="fh-t" />)}
      {bumps.map(([bx, by], i) => <circle key={`b${i}`} cx={bx} cy={by} r={4.2} fill={P.hedgeTop} className="fh-t" />)}
      {snow && <CapArt c={cap(x0, x1, y0, y1, HEDGE_H, 0.15, 0.07, 0.12, Math.round(x0 * 10 + y0))} P={P} />}
    </g>
  );
}
