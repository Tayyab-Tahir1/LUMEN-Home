// One rAF loop moving the house figure's dot pool (DotLayer in HouseCables.tsx) along each flow's part → hub →
// part journey, at a speed ∝ kW, capped at 24 dots. Attributes are set directly: no per-frame React renders.
import { useEffect, useRef } from 'react';
import { buildDotSpecs, DOT_CAP, dotRadius, type DotSpec, type FlowPath } from './flowGeometry';
import type { DotRefs } from './HouseCables';
import { journeyLength, pointAtFlowPath } from './houseGeometry';

function place(el: SVGCircleElement, x: number, y: number, r: number, opacity: string): void {
  el.setAttribute('cx', String(x));
  el.setAttribute('cy', String(y));
  el.setAttribute('r', String(r));
  el.setAttribute('opacity', opacity);
}

/** Identity of the flow dot a slot draws: which flow, and which of that flow's evenly spaced dots. */
function slotKey(paths: readonly FlowPath[], spec: DotSpec): string {
  return `${paths[spec.pathIndex]?.key ?? '?'}@${spec.phase}`;
}

/** One rAF loop for the whole dot pool. It reads the latest flows through refs, so a new snapshot never restarts
 *  it (that would reset every dot's phase and make the motion stutter). Unused slots are hidden once, not per frame. */
export function useFlowDots(paths: FlowPath[], reducedMotion: boolean): { glow: DotRefs; core: DotRefs; shine: DotRefs } {
  const glow = useRef<Array<SVGCircleElement | null>>([]);
  const core = useRef<Array<SVGCircleElement | null>>([]);
  const shine = useRef<Array<SVGCircleElement | null>>([]);
  const pathsRef = useRef<FlowPath[]>([]);
  const specsRef = useRef<DotSpec[]>([]);
  // Each slot starts at its spec's phase (the flow's dots evenly spread along the journey) and keeps moving from
  // wherever it is while it serves the same flow dot; it is re-seeded only when it is handed a different one.
  // Filled by the effect below, which runs (on mount too) before the animation effect starts its loop.
  const phases = useRef<number[]>([]);
  const slotKeys = useRef<Array<string | null>>([]);

  useEffect(() => {
    const specs = buildDotSpecs(paths);
    for (let i = 0; i < DOT_CAP; i++) {
      const spec = specs[i];
      const key = spec ? slotKey(paths, spec) : null;
      if (spec && key !== (slotKeys.current[i] ?? null)) phases.current[i] = spec.phase;
      slotKeys.current[i] = key;
    }
    pathsRef.current = paths;
    specsRef.current = specs;
  }, [paths]);

  useEffect(() => {
    const shown: boolean[] = Array.from({ length: DOT_CAP }, () => true);
    const hide = (i: number): void => {
      if (!shown[i]) return;
      shown[i] = false;
      glow.current[i]?.setAttribute('opacity', '0');
      core.current[i]?.setAttribute('opacity', '0');
      shine.current[i]?.setAttribute('opacity', '0');
    };
    if (reducedMotion) {
      for (let i = 0; i < DOT_CAP; i++) hide(i);
      return;
    }
    let raf = 0;
    let last = performance.now();
    const frame = (now: number): void => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      for (let i = 0; i < DOT_CAP; i++) {
        const spec = specsRef.current[i];
        const path = spec ? pathsRef.current[spec.pathIndex] : undefined;
        const g = glow.current[i];
        const c = core.current[i];
        const s = shine.current[i];
        if (!spec || !path || !g || !c || !s) {
          hide(i);
          continue;
        }
        shown[i] = true;
        const phase = ((phases.current[i] ?? spec.phase) + (spec.speed * dt) / journeyLength(path)) % 1;
        phases.current[i] = phase;
        const p = pointAtFlowPath(path, phase);
        const r = dotRadius(path.kW);
        place(g, p.x, p.y, r * 2.4, '1');
        g.setAttribute('fill', `url(#house-glow-${path.from})`);
        place(c, p.x, p.y, r, '1');
        c.setAttribute('fill', path.color);
        place(s, p.x - r * 0.32, p.y - r * 0.32, 1.3, '0.9');
      }
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [reducedMotion]);

  return { glow, core, shine };
}
