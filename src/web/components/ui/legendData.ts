// Legend items and chip labels shared by charts and lists.
import type { ReactNode } from 'react';
import type { ApplianceState, Tier } from '../../../shared/contract';
import { LEGEND_ORDER, NODE_COLOR, NODE_LABEL, type NodeId } from '../../app/flowLabels';

export interface LegendItem {
  key: string;
  label: ReactNode;
  color: string;
  shape?: SwatchShape;
  /** 'block' only: the solid top edge the chart draws on the block. */
  edge?: string;
}

/** How a legend swatch is drawn — always the same mark as in the chart. */
export type SwatchShape = 'square' | 'dot' | 'line' | 'dash' | 'thick' | 'band' | 'hairline' | 'block';

/** Legend for the given sources, always in the fixed brand order. */
export function sourceLegend(nodes: readonly NodeId[], labels: Partial<Record<NodeId, ReactNode>> = {}): LegendItem[] {
  return LEGEND_ORDER.filter((n) => nodes.includes(n)).map((n) => ({ key: n, label: labels[n] ?? NODE_LABEL[n], color: NODE_COLOR[n] }));
}

export const TIER_LABEL: Record<Tier, string> = { critical: 'Critical', essential: 'Essential', comfort: 'Comfort' };

export const STATUS_LABEL: Record<ApplianceState['status'], string> = {
  on: 'On',
  idle: 'Idle',
  eco: 'Eco',
  deferred: 'Deferred',
  shed: 'Off to save power',
};

