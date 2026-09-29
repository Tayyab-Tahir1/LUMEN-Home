// Pure flow semantics for the Home tab's house figure (HouseFigure.tsx): which cables carry power right now, in
// which colour, how wide, and how many dots travel them. No geometry here — cable routes, the hub and the chip
// layout live in houseGeometry.ts — and no React, so all of it is unit-tested directly.
//
// Hub model (docs/dev/briefs/S5b-mobile-2d.md, kept for the S10 house): every part has one cable to the Lumen hub.
// A flow `a>b` is drawn as a dot travelling cable a (part → hub) then cable b (hub → part).
import { FLOW_KEYS, type FlowKey, type Flows } from '../../../shared/contract';
import { NODE_COLOR, splitFlowKey, type NodeId } from '../../app/flowLabels';

/** Flows at or below this are not drawn (brand: > 0.05 kW), and doubles as the idle/charging threshold. */
export const MIN_FLOW_KW = 0.05;

/** Render order (also the chip tab order): Solar, Grid, Home, Battery, Car. */
export const NODE_ORDER: readonly NodeId[] = ['pv', 'grid', 'home', 'battery', 'ev'];

export interface SpokeLoad {
  id: NodeId;
  /** Total kW of every flow touching this node (as source or sink). */
  kW: number;
  /** Source colour of the largest single flow on this spoke — "like Cables.tsx on desktop". */
  color: string;
  /** True while the node is the SOURCE of its largest flow (spoke carries power node → hub). */
  outgoing: boolean;
}

/** How loaded each of the five spokes is right now, for the energised overlay drawn on top of its track — same
 *  "total kW, colour of the largest flow" rule as the desktop house's `cableLoads.ts`. When `excludeGrid` is set
 *  (island mode), any flow touching the grid is skipped entirely — not just zeroed on the grid spoke itself —
 *  so a grid-fed flow the engine hasn't cleared yet can't still show up on, say, Home's spoke. */
export function buildSpokeLoads(flows: Flows, minKw = MIN_FLOW_KW, opts: { excludeGrid?: boolean } = {}): Record<NodeId, SpokeLoad> {
  const totals = {} as Record<NodeId, { kW: number; topKw: number; color: string; outgoing: boolean }>;
  for (const id of NODE_ORDER) totals[id] = { kW: 0, topKw: 0, color: NODE_COLOR[id], outgoing: false };
  for (const key of FLOW_KEYS) {
    const kW = flows[key];
    if (!(kW > minKw)) continue;
    const { from, to } = splitFlowKey(key);
    if (opts.excludeGrid && (from === 'grid' || to === 'grid')) continue;
    for (const id of [from, to] as NodeId[]) {
      const t = totals[id];
      t.kW += kW;
      if (kW > t.topKw) {
        t.topKw = kW;
        t.color = NODE_COLOR[from];
        t.outgoing = from === id;
      }
    }
  }
  const out = {} as Record<NodeId, SpokeLoad>;
  for (const id of NODE_ORDER) out[id] = { id, kW: totals[id].kW, color: totals[id].color, outgoing: totals[id].outgoing };
  return out;
}

/** Loads to actually draw: island mode drops every flow touching the grid, from every node's total, even if the
 *  engine still reports one. */
export function visibleSpokeLoads(flows: Flows, gridUp: boolean, minKw = MIN_FLOW_KW): Record<NodeId, SpokeLoad> {
  return buildSpokeLoads(flows, minKw, { excludeGrid: !gridUp });
}

/** Active-flow stroke width (viewBox units), drawn on top of the neutral cable track: 8–11 by kW, fully opaque.
 *  Narrower than the S5b spokes (9–16) because the house's cables run next to each other into one hub box. */
export function edgeWidth(kW: number): number {
  return Math.min(11, 8 + kW * 0.5);
}

/** Dot core radius in viewBox units — "≥ 10 px diameter (up to 15 px at high kW)". The diagram's whole SVG scales
 *  down with the card (`scaleAt`), and the narrowest supported width (360 px) scales it to ~0.91×, so the floor
 *  here is picked so radius × 2 × scaleAt(360) still clears 10 px — a plain 5–7.5 (fix round 2's original value)
 *  only cleared it at 390 px (10.56 px) and fell to 9.6 px at 360 px, caught by a real-DOM measurement while
 *  verifying the fix-round-2 mid-animation screenshot. Radius now runs 5.6–7.5. */
export function dotRadius(kW: number): number {
  return Math.min(7.5, 5.6 + kW * 0.3);
}

/** Dot speed along a cable, in viewBox units per second — brand rule "speed ∝ kW". */
export function dotSpeed(kW: number): number {
  return Math.min(120, 40 + kW * 10);
}

/** How many dots a single flow gets, before the global cap. */
function dotCountFor(kW: number): number {
  return Math.min(4, Math.max(1, 1 + Math.floor(kW / 1.5)));
}

export interface FlowPath {
  key: FlowKey;
  from: NodeId;
  to: NodeId;
  kW: number;
  /** Always the SOURCE node's colour, never the sink's. */
  color: string;
}

/** Active flows (largest kW first) — the granularity dots animate at; each travels spoke(from) then spoke(to). */
export function buildFlowPaths(flows: Flows, minKw = MIN_FLOW_KW): FlowPath[] {
  return FLOW_KEYS.filter((k) => flows[k] > minKw)
    .map((key) => {
      const { from, to } = splitFlowKey(key);
      return { key, from, to, kW: flows[key], color: NODE_COLOR[from] };
    })
    .sort((a, b) => b.kW - a.kW);
}

/** Paths to actually animate: island mode drops every flow touching the grid. */
export function visibleFlowPaths(flows: Flows, gridUp: boolean, minKw = MIN_FLOW_KW): FlowPath[] {
  const paths = buildFlowPaths(flows, minKw);
  return gridUp ? paths : paths.filter((p) => p.from !== 'grid' && p.to !== 'grid');
}

export const DOT_CAP = 24;

export interface DotSpec {
  pathIndex: number;
  /** Starting position along the journey, 0–1, evenly spread across that flow's dots. */
  phase: number;
  /** viewBox units per second. */
  speed: number;
}

/** Dot layout for the current flows, largest flows first, capped at `DOT_CAP` total. */
export function buildDotSpecs(paths: readonly FlowPath[], cap = DOT_CAP): DotSpec[] {
  const specs: DotSpec[] = [];
  for (let i = 0; i < paths.length && specs.length < cap; i++) {
    const path = paths[i];
    if (!path) continue;
    const n = dotCountFor(path.kW);
    const speed = dotSpeed(path.kW);
    for (let j = 0; j < n && specs.length < cap; j++) specs.push({ pathIndex: i, phase: j / n, speed });
  }
  return specs;
}

