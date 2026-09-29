// Today's flows as a two-column Sankey: sources (Solar, Battery, Car, Grid) → sinks (Home, Battery, Car, Grid).
// Inputs are rounded to 0.1 kWh first so the 4 Hz snapshot only re-lays the diagram when a number visibly changes.
import { sankey, sankeyLinkHorizontal, type SankeyGraph } from 'd3-sankey';
import { FLOW_KEYS, type DayTotals, type FlowKey, type Sink, type Source } from '../../../shared/contract';
import { splitFlowKey } from '../../app/flowLabels';
import { todayEdges } from '../lib/todayFlows';
import { spreadLabels } from './chartGeometry';

/** The day totals the Sankey needs, rounded (kWh to 0.1, self-sufficiency to 1 %). */
export interface TodayFlowInput {
  pv: number;
  home: number;
  ev: number;
  exp: number;
  battIn: number;
  battOut: number;
  v2h: number;
  ss: number;
}

const r1 = (v: number): number => (Number.isFinite(v) ? Math.round(v * 10) / 10 : 0);

export function roundTodayTotals(t: DayTotals): TodayFlowInput {
  return {
    pv: r1(t.pv_kWh),
    home: r1(t.home_kWh),
    ev: r1(t.ev_kWh),
    exp: r1(t.export_kWh),
    battIn: r1(t.battIn_kWh),
    battOut: r1(t.battOut_kWh),
    v2h: r1(t.v2h_kWh),
    ss: Number.isFinite(t.selfSufficiency_pct) ? Math.round(t.selfSufficiency_pct) : 0,
  };
}

export interface FlowEdge {
  key: FlowKey;
  from: Source;
  to: Sink;
  kWh: number;
}

/** Non-zero source→sink energies for today, rounded to 0.1 kWh. */
export function flowEdges(i: TodayFlowInput): FlowEdge[] {
  const totals: DayTotals = {
    pv_kWh: i.pv, curtailed_kWh: 0, home_kWh: i.home, ev_kWh: i.ev, import_kWh: 0, export_kWh: i.exp,
    battIn_kWh: i.battIn, battOut_kWh: i.battOut, v2h_kWh: i.v2h, unserved_kWh: 0, cost: 0,
    selfSufficiency_pct: i.ss, selfConsumption_pct: 0,
  };
  const e = todayEdges(totals);
  return FLOW_KEYS.map((key) => ({ key, ...splitFlowKey(key), kWh: r1(e[key]) })).filter((x) => x.kWh > 0);
}

const SOURCE_ORDER: readonly Source[] = ['pv', 'battery', 'ev', 'grid'];
const SINK_ORDER: readonly Sink[] = ['home', 'battery', 'ev', 'grid'];

interface NodeDatum {
  id: string;
  side: 'from' | 'to';
  node: Source | Sink;
  order: number;
}
interface LinkDatum {
  key: FlowKey;
  from: Source;
  to: Sink;
}

export interface SankeyNodeShape {
  id: string;
  side: 'from' | 'to';
  node: Source | Sink;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  kWh: number;
  /** Label centre after de-overlapping. */
  labelY: number;
}

export interface SankeyLinkShape {
  key: FlowKey;
  from: Source;
  to: Sink;
  d: string;
  width: number;
  kWh: number;
}

export interface SankeyShape {
  nodes: SankeyNodeShape[];
  links: SankeyLinkShape[];
}

export const SANKEY_DIMS = { nodeWidth: 10, nodePadding: 18, labelGap: 32, pad: 6 } as const;

export function sankeyShape(edges: readonly FlowEdge[], width: number, height: number, labelW: number): SankeyShape {
  if (edges.length === 0 || width <= labelW * 2 + 40) return { nodes: [], links: [] };
  const used = new Set<string>();
  for (const e of edges) {
    used.add(`from:${e.from}`);
    used.add(`to:${e.to}`);
  }
  const nodes: NodeDatum[] = [
    ...SOURCE_ORDER.map((n, order) => ({ id: `from:${n}`, side: 'from' as const, node: n, order })),
    ...SINK_ORDER.map((n, order) => ({ id: `to:${n}`, side: 'to' as const, node: n, order })),
  ].filter((n) => used.has(n.id));
  const links = edges.map((e) => ({ source: `from:${e.from}`, target: `to:${e.to}`, value: e.kWh, key: e.key, from: e.from, to: e.to }));

  const layout = sankey<NodeDatum, LinkDatum>()
    .nodeId((n) => n.id)
    .nodeWidth(SANKEY_DIMS.nodeWidth)
    .nodePadding(SANKEY_DIMS.nodePadding)
    .nodeSort((a, b) => a.order - b.order)
    .extent([[labelW, SANKEY_DIMS.pad], [width - labelW, height - SANKEY_DIMS.pad]]);
  const graph: SankeyGraph<NodeDatum, LinkDatum> = layout({ nodes, links });
  const path = sankeyLinkHorizontal<NodeDatum, LinkDatum>();

  const shaped = (['from', 'to'] as const).flatMap((side) => {
    const col = graph.nodes.filter((n) => n.side === side).sort((a, b) => (a.y0 ?? 0) - (b.y0 ?? 0));
    const mid = col.map((n) => ((n.y0 ?? 0) + (n.y1 ?? 0)) / 2);
    const ys = spreadLabels(mid, SANKEY_DIMS.labelGap, 14, height - 14);
    return col.map((n, i): SankeyNodeShape => ({
      id: n.id, side: n.side, node: n.node,
      x0: n.x0 ?? 0, x1: n.x1 ?? 0, y0: n.y0 ?? 0, y1: n.y1 ?? 0, kWh: n.value ?? 0, labelY: ys[i] ?? mid[i] ?? 0,
    }));
  });
  return {
    nodes: shaped,
    links: graph.links.map((l) => ({
      key: l.key, from: l.from, to: l.to, d: path(l) ?? '', width: Math.max(1, l.width ?? 1), kWh: l.value,
    })),
  };
}
