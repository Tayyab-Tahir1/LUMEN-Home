// Cables of the house figure: neutral tracks (always visible, so the house reads as wired), active flows drawn
// over them in the SOURCE colour with width ∝ kW, and up to 24 glowing dots moving along each flow's part → hub →
// part journey (positioned by useFlowDots). With reduced motion the dots are replaced by static arrowheads.
import type { MutableRefObject } from 'react';
import { NODE_COLOR, type NodeId } from '../../app/flowLabels';
import { DOT_CAP, edgeWidth, NODE_ORDER, type SpokeLoad } from './flowGeometry';
import { CABLES, type Point } from './houseGeometry';

const TRACK_WIDTH = 5;
const SOURCES: readonly NodeId[] = ['pv', 'grid', 'battery', 'ev'];

export function CableTracks({ color, island }: { color: string; island: boolean }) {
  return (
    <g aria-hidden="true" fill="none" strokeLinecap="round" strokeLinejoin="round">
      {NODE_ORDER.map((id) => (
        <path
          key={id}
          d={CABLES[id].d}
          stroke={island && id === 'grid' ? 'var(--color-grid)' : color}
          strokeWidth={id === 'grid' ? TRACK_WIDTH - 2 : TRACK_WIDTH}
          strokeDasharray={island && id === 'grid' ? '4 7' : undefined}
          opacity={island && id === 'grid' ? 0.7 : 1}
          data-testid={id === 'grid' ? 'house-grid-wire' : undefined}
          data-down={island && id === 'grid' ? true : undefined}
        />
      ))}
    </g>
  );
}

/** Path `d` oriented in the direction power moves: part → hub when the part is the source. */
function orientedD(id: NodeId, outgoing: boolean): string {
  const pts = outgoing ? CABLES[id].points : [...CABLES[id].points].reverse();
  return pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
}

function ArrowHead({ id, tip, from, color }: { id: NodeId; tip: Point; from: Point; color: string }) {
  const len = Math.hypot(tip.x - from.x, tip.y - from.y) || 1;
  const ux = (tip.x - from.x) / len;
  const uy = (tip.y - from.y) / len;
  const size = 9;
  const bx = tip.x - ux * size;
  const by = tip.y - uy * size;
  const d = `M ${tip.x} ${tip.y} L ${bx - uy * size * 0.6} ${by + ux * size * 0.6} L ${bx + uy * size * 0.6} ${by - ux * size * 0.6} Z`;
  return <path data-testid={`flow-arrow-${id}`} d={d} fill={color} stroke="#FFFFFF" strokeWidth={1.2} strokeLinejoin="round" />;
}

export function EnergizedCables({ loads, reducedMotion }: { loads: Record<NodeId, SpokeLoad>; reducedMotion: boolean }) {
  return (
    <g aria-hidden="true" fill="none" strokeLinecap="round" strokeLinejoin="round">
      {NODE_ORDER.filter((id) => loads[id].kW > 0).map((id) => {
        const load = loads[id];
        const pts = load.outgoing ? CABLES[id].points : [...CABLES[id].points].reverse();
        const tip = pts[pts.length - 1];
        const before = pts[pts.length - 2];
        return (
          <g key={id}>
            <path
              data-testid={`flow-spoke-active-${id}`}
              data-color={load.color}
              d={orientedD(id, load.outgoing)}
              stroke={load.color}
              strokeWidth={edgeWidth(load.kW) * (id === 'grid' ? 0.8 : 1)}
            />
            {reducedMotion && tip && before && <ArrowHead id={id} tip={tip} from={before} color={load.color} />}
          </g>
        );
      })}
    </g>
  );
}

export type DotRefs = MutableRefObject<Array<SVGCircleElement | null>>;

export function GlowDefs() {
  return (
    <defs>
      {SOURCES.map((id) => (
        <radialGradient key={id} id={`house-glow-${id}`}>
          <stop offset="0%" stopColor={NODE_COLOR[id]} stopOpacity="0.6" />
          <stop offset="100%" stopColor={NODE_COLOR[id]} stopOpacity="0" />
        </radialGradient>
      ))}
    </defs>
  );
}

/** Fixed pool of dots, positioned by `useFlowDots` — no per-frame React renders. */
export function DotLayer({ glow, core, shine }: { glow: DotRefs; core: DotRefs; shine: DotRefs }) {
  return (
    <g aria-hidden="true" data-testid="house-dots">
      {Array.from({ length: DOT_CAP }, (_, i) => (
        <g key={i}>
          <circle ref={(el) => { glow.current[i] = el; }} r={0} opacity={0} />
          <circle ref={(el) => { core.current[i] = el; }} r={0} opacity={0} stroke="#FFFFFF" strokeWidth={1.2} />
          <circle ref={(el) => { shine.current[i] = el; }} r={0} opacity={0} fill="#FFFFFF" />
        </g>
      ))}
    </g>
  );
}
