// Total power on each of the five cables and the source colour of its largest flow.
import { FLOW_KEYS, type Flows } from '../../../shared/contract';
import { NODE_COLOR, splitFlowKey } from '../../app/flowLabels';
import { MIN_FLOW_KW } from './particles';
import type { CableId } from './scene';

const IDS: readonly CableId[] = ['pv', 'battery', 'ev', 'grid', 'home'];

export interface CableLoad {
  kW: number;
  color: string;
}

/** Total kW on each cable and the source colour of its largest flow. */
/** Total kW per cable (a flow counts on both its source and its sink cable). */
export function cableLoads(flows: Flows): Record<CableId, CableLoad> {
  const out = {} as Record<CableId, CableLoad & { top: number }>;
  for (const id of IDS) out[id] = { kW: 0, color: NODE_COLOR[id], top: 0 };
  for (const key of FLOW_KEYS) {
    const kW = flows[key];
    if (!(kW > MIN_FLOW_KW)) continue;
    const { from, to } = splitFlowKey(key);
    for (const id of [from, to] as CableId[]) {
      const c = out[id];
      c.kW += kW;
      if (kW > c.top) {
        c.top = kW;
        c.color = NODE_COLOR[from];
      }
    }
  }
  return out;
}

