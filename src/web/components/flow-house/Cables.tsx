// The five cables to the hub. Always: a warm-neutral conduit (≥ 5 px, 1 px darker casing) so every device reads as
// wired. When power flows: an opaque line 8–16 px by kW in the colour of the cable's largest source, over a soft glow
// made of two wider translucent strokes (a blur filter here re-rasterised the whole scene on every repaint).
// Two layers: runs on the wall and the service drop sit behind the equipment and the car; the car's charging lead hangs
// in front of them.
import { memo } from 'react';
import { line } from './iso';
import type { CableLoad } from './cableLoads';
import { ENERGY, type ScenePalette } from './palette';
import { cableWidth, CONDUIT, MIN_FLOW_KW } from './particles';
import { cableRuns, type CableId } from './scene';

const IDS: readonly CableId[] = ['grid', 'battery', 'home', 'pv', 'ev'];
/** Runs (by index) that hang in front of the equipment and the car: the charging lead. */
const FRONT: Partial<Record<CableId, number>> = { ev: 1 };
/** Halo strokes under the energised line: extra width in px and opacity, outermost first. */
const GLOW: ReadonlyArray<readonly [extra: number, opacity: number]> = [[14, 0.12], [7, 0.22]];
const DEAD_DASH = '8 12';

export type CableLayer = 'wall' | 'front';

interface Run {
  id: CableId;
  key: string;
  d: string;
}

function layerRuns(layer: CableLayer): Run[] {
  const out: Run[] = [];
  for (const id of IDS) {
    cableRuns(id).forEach((pts, i) => {
      const front = FRONT[id] === i;
      if (front === (layer === 'front')) out.push({ id, key: `${id}${i}`, d: line(pts) });
    });
  }
  return out;
}

const RUNS: Record<CableLayer, Run[]> = { wall: layerRuns('wall'), front: layerRuns('front') };

export interface CablesProps {
  loads: Record<CableId, CableLoad>;
  island: boolean;
  layer: CableLayer;
  /** The car's charging lead only hangs while the car is plugged in. */
  evPlugged: boolean;
  P: ScenePalette;
}

export const Cables = memo(function Cables({ loads, island, layer, evPlugged, P }: CablesProps) {
  const runs = RUNS[layer].filter((r) => !(layer === 'front' && r.id === 'ev' && !evPlugged));
  const dead = (id: CableId): boolean => island && id === 'grid';
  const live = runs.filter((r) => loads[r.id].kW > MIN_FLOW_KW && !dead(r.id));
  const stroke = { vectorEffect: 'non-scaling-stroke' as const };
  return (
    <g fill="none" strokeLinecap="round" strokeLinejoin="round" data-testid={`house-cables-${layer}`}>
      {runs.map((r) => (
        <path
          key={`c${r.key}`}
          d={r.d}
          stroke={dead(r.id) ? ENERGY.grid.offEdge : P.conduitEdge}
          strokeWidth={CONDUIT.casing}
          strokeDasharray={dead(r.id) ? DEAD_DASH : undefined}
          data-cable={r.id}
          data-kw={loads[r.id].kW.toFixed(2)}
          className="fh-t"
          {...stroke}
        />
      ))}
      {runs.map((r) => (
        <path
          key={`k${r.key}`}
          d={r.d}
          stroke={dead(r.id) ? ENERGY.grid.off : P.conduit}
          strokeWidth={CONDUIT.width}
          strokeDasharray={dead(r.id) ? DEAD_DASH : undefined}
          className="fh-t"
          {...stroke}
        />
      ))}
      {GLOW.map(([extra, opacity]) =>
        live.map((r) => (
          <path
            key={`g${extra}${r.key}`}
            d={r.d}
            stroke={loads[r.id].color}
            strokeOpacity={opacity}
            strokeWidth={cableWidth(loads[r.id].kW) + extra}
            className="fh-sleeve"
            {...stroke}
          />
        )),
      )}
      {live.map((r) => (
        <path
          key={`e${r.key}`}
          d={r.d}
          stroke={loads[r.id].color}
          strokeWidth={cableWidth(loads[r.id].kW)}
          data-energised={r.id}
          className="fh-sleeve"
          {...stroke}
        />
      ))}
    </g>
  );
});
