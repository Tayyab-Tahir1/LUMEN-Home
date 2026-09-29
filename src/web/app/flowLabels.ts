// Labels, colours and helpers for the source→sink flow matrix, shared by every surface.
import { FLOW_KEYS, type FlowKey, type Flows, type Sink, type Source } from '../../shared/contract';

export type NodeId = Source | Sink;

export const NODE_LABEL: Record<NodeId, string> = {
  pv: 'Solar',
  battery: 'Battery',
  ev: 'Car',
  grid: 'Grid',
  home: 'Home',
};

/** CSS colour (theme variable) per node; a flow is always drawn in its SOURCE colour. */
export const NODE_COLOR: Record<NodeId, string> = {
  pv: 'var(--color-pv)',
  battery: 'var(--color-battery)',
  ev: 'var(--color-ev)',
  grid: 'var(--color-grid)',
  home: 'var(--color-home)',
};

/** Fixed legend order everywhere: Solar · Battery · EV · Grid · Home. */
export const LEGEND_ORDER: readonly NodeId[] = ['pv', 'battery', 'ev', 'grid', 'home'];

export interface ActiveFlow {
  key: FlowKey;
  from: Source;
  to: Sink;
  kW: number;
}

export function splitFlowKey(key: FlowKey): { from: Source; to: Sink } {
  const [from, to] = key.split('>') as [Source, Sink];
  return { from, to };
}

/** Flows above `minKw`, largest first. */
export function activeFlows(flows: Flows, minKw = 0.05): ActiveFlow[] {
  return FLOW_KEYS.filter((k) => flows[k] > minKw)
    .map((k) => ({ key: k, ...splitFlowKey(k), kW: flows[k] }))
    .sort((a, b) => b.kW - a.kW);
}
