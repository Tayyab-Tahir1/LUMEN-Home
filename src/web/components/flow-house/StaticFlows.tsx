// prefers-reduced-motion: every active flow becomes a still, dashed arrow in its source colour with a kW label. Each
// dash carries a white casing so it stays visible on top of an energised cable of the same colour.
import { memo } from 'react';
import type { Flows } from '../../../shared/contract';
import { formatKw } from '../../../shared/format';
import { activeFlows } from '../../app/flowLabels';
import { flowPaths, type SampledPath } from './flowPaths';

const DASH = '10 9';
const stroke = { vectorEffect: 'non-scaling-stroke' as const };

/** Visible stretches of a sampled path as SVG path data, thinned to every 3rd sample. */
function runs(p: SampledPath): string[] {
  const out: string[] = [];
  let cur = '';
  for (let i = 0; i < p.n; i += 3) {
    const vis = (p.alpha[i] ?? 0) > 0.2;
    if (vis) cur += `${cur ? 'L' : 'M'}${(p.xs[i] ?? 0).toFixed(1)} ${(p.ys[i] ?? 0).toFixed(1)}`;
    else if (cur) {
      out.push(cur);
      cur = '';
    }
  }
  if (cur) out.push(cur);
  return out;
}

export const StaticFlows = memo(function StaticFlows({ flows, markerId }: { flows: Flows; markerId: string }) {
  const paths = flowPaths();
  const list = activeFlows(flows);
  const casingId = `${markerId}-casing`;
  return (
    <g data-testid="flow-arrows" fill="none" strokeLinecap="round">
      <defs>
        <marker id={markerId} viewBox="0 0 10 10" refX="6" refY="5" markerWidth="3.4" markerHeight="3.4" orient="auto-start-reverse">
          <path d="M0 0L10 5L0 10Z" fill="context-stroke" />
        </marker>
        <marker id={casingId} viewBox="-2 -2 14 14" refX="6" refY="5" markerWidth="2.6" markerHeight="2.6" orient="auto-start-reverse">
          <path d="M0 0L10 5L0 10Z" fill="#FFFFFF" stroke="#FFFFFF" strokeWidth={2.5} strokeLinejoin="round" />
        </marker>
      </defs>
      {list.map((f, idx) => {
        const p = paths[f.key];
        const r = runs(p);
        const labelAt = Math.min(p.n - 1, Math.round(p.hubIndex + (p.n - p.hubIndex) * (0.35 + 0.1 * (idx % 3))));
        return (
          <g key={f.key} style={{ color: p.color }}>
            {r.map((d, i) => (
              <g key={i}>
                <path d={d} stroke="#FFFFFF" strokeOpacity={0.95} strokeWidth={7} strokeDasharray={DASH} markerEnd={i === r.length - 1 ? `url(#${casingId})` : undefined} {...stroke} />
                <path d={d} stroke={p.color} strokeWidth={4} strokeDasharray={DASH} markerEnd={i === r.length - 1 ? `url(#${markerId})` : undefined} {...stroke} />
              </g>
            ))}
            <text x={p.xs[labelAt]} y={(p.ys[labelAt] ?? 0) - 12} className="fh-arrow-label" textAnchor="middle">
              {formatKw(f.kW)}
            </text>
          </g>
        );
      })}
    </g>
  );
});
