// Each of the 11 flow keys is drawn along source cable → Lumen hub → sink cable, in the SOURCE colour.
// Paths are sampled once at module load into typed arrays so the particle loop only does lookups.
import { FLOW_KEYS, type FlowKey, type Sink, type Source } from '../../../shared/contract';
import { NODE_COLOR, splitFlowKey } from '../../app/flowLabels';
import { iso, type P2 } from './iso';
import { CABLES, HUB, OCCLUDERS, PROUD, type CableId } from './scene';

/** Cable pair a flow travels on: out of its source, into its sink. */
export function flowCables(key: FlowKey): [from: CableId, to: CableId] {
  const { from, to } = splitFlowKey(key);
  return [from, to];
}

/** Particle colour of a flow = its source colour (brand rule). */
export function flowColor(key: FlowKey): string {
  return NODE_COLOR[splitFlowKey(key).from];
}

/** Parallel lanes so flows sharing a cable stay distinguishable (viewBox units). */
const LANE_BY_SINK: Record<Sink, number> = { home: -2.4, battery: -0.8, ev: 0.8, grid: 2.4 };
const LANE_BY_SOURCE: Record<Source, number> = { pv: -2.4, battery: -0.8, ev: 0.8, grid: 2.4 };

interface Seg {
  a: P2;
  b: P2;
  hidden: boolean;
  lane: number;
  /** Screen silhouette that hides this segment's particles where they pass behind it. */
  occluder?: readonly P2[];
}

const OCCLUDER_2D: Partial<Record<CableId, P2[]>> = Object.fromEntries(
  Object.entries(OCCLUDERS).map(([id, pts]) => [id, pts.map(iso)]),
);

/** Even-odd point-in-polygon test in screen units. */
function inside(poly: readonly P2[], x: number, y: number): boolean {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]!;
    const [xj, yj] = poly[j]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

const HUB_CENTER = iso([(HUB.x0 + HUB.x1) / 2, PROUD + HUB.d / 2, (HUB.z0 + HUB.z1) / 2]);

function cableSegs(id: CableId, outward: boolean, lane: number): Seg[] {
  const route = CABLES[id];
  const pts = route.points.map(iso);
  const ranges = route.hidden ?? [];
  const segs: Seg[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    segs.push({ a: pts[i] as P2, b: pts[i + 1] as P2, hidden: ranges.some(([s, e]) => i >= s && i < e), lane, occluder: OCCLUDER_2D[id] });
  }
  if (outward) return segs;
  return segs.reverse().map((s) => ({ ...s, a: s.b, b: s.a }));
}

/** Screen segments of a flow: reversed source cable, hidden hop through the hub, sink cable. */
export function flowSegments(key: FlowKey): Seg[] {
  const { from, to } = splitFlowKey(key);
  const inbound = cableSegs(from, false, LANE_BY_SINK[to]);
  const outbound = cableSegs(to, true, LANE_BY_SOURCE[from]);
  const last = inbound[inbound.length - 1];
  const first = outbound[0];
  const hop: Seg[] = last && first
    ? [{ a: last.b, b: HUB_CENTER, hidden: true, lane: 0 }, { a: HUB_CENTER, b: first.a, hidden: true, lane: 0 }]
    : [];
  return [...inbound, ...hop, ...outbound];
}

export interface SampledPath {
  key: FlowKey;
  source: Source;
  sink: Sink;
  color: string;
  /** Number of samples; sample i sits at arc length i * step. */
  n: number;
  step: number;
  length: number;
  xs: Float32Array;
  ys: Float32Array;
  /** 0–1 visibility: fades in/out at the ends and around devices (hub, wallbox, meter). */
  alpha: Float32Array;
  /** Sample index at the hub (midpoint of the hidden hop) — used for the reduced-motion arrow split. */
  hubIndex: number;
}

export const SAMPLE_STEP = 1.5;
const FADE = 12;

export function samplePath(key: FlowKey, step = SAMPLE_STEP): SampledPath {
  const segs = flowSegments(key);
  const lens = segs.map((s) => Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]));
  const length = lens.reduce((a, l) => a + l, 0);
  const n = Math.max(2, Math.floor(length / step) + 1);
  const xs = new Float32Array(n);
  const ys = new Float32Array(n);
  const hidden = new Uint8Array(n);
  let si = 0;
  let segStart = 0;
  let hubIndex = 0;
  for (let i = 0; i < n; i++) {
    const s = i * step;
    while (si < segs.length - 1 && s > segStart + (lens[si] ?? 0)) {
      segStart += lens[si] ?? 0;
      si++;
    }
    const seg = segs[si] as Seg;
    const len = lens[si] || 1;
    const t = Math.min(1, Math.max(0, (s - segStart) / len));
    const dx = (seg.b[0] - seg.a[0]) / len;
    const dy = (seg.b[1] - seg.a[1]) / len;
    xs[i] = seg.a[0] + (seg.b[0] - seg.a[0]) * t - dy * seg.lane;
    ys[i] = seg.a[1] + (seg.b[1] - seg.a[1]) * t + dx * seg.lane;
    hidden[i] = seg.hidden || (seg.occluder !== undefined && inside(seg.occluder, xs[i] ?? 0, ys[i] ?? 0)) ? 1 : 0;
    if (seg.hidden && seg.b === HUB_CENTER) hubIndex = i;
  }
  const alpha = new Float32Array(n);
  const fadeN = Math.ceil(FADE / step);
  for (let i = 0; i < n; i++) {
    if (hidden[i]) continue;
    let d = Math.min(i, n - 1 - i);
    for (let k = 1; k <= fadeN && k < d; k++) {
      if (hidden[i - k] || hidden[i + k]) {
        d = k;
        break;
      }
    }
    alpha[i] = Math.min(1, d / fadeN);
  }
  const { from, to } = splitFlowKey(key);
  return { key, source: from, sink: to, color: flowColor(key), n, step, length, xs, ys, alpha, hubIndex };
}

let cache: Record<FlowKey, SampledPath> | null = null;

/** All 11 flow paths, sampled once. */
export function flowPaths(): Record<FlowKey, SampledPath> {
  if (cache) return cache;
  const out = {} as Record<FlowKey, SampledPath>;
  for (const k of FLOW_KEYS) out[k] = samplePath(k);
  cache = out;
  return out;
}
