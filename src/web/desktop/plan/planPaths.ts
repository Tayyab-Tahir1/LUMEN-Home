// SVG path builders for the Plan board (d3-shape). Points sit at step midpoints and the horizon edges are
// extended so every row spans the full shared axis.
import { area, curveMonotoneX, curveStepAfter, line } from 'd3-shape';
import type { Series } from '../../../shared/contract';
import type { Linear } from './planLayout';

const MIN_MS = 60_000;

interface Pt {
  t: number;
  lo: number;
  mid: number;
  hi: number;
}

function midPoints(s: Series, factor = 1): Pt[] {
  const step = s.step_min * MIN_MS;
  const n = s.p50.length;
  const pts: Pt[] = [];
  for (let i = 0; i < n; i++) {
    pts.push({ t: s.t0_ms + i * step + step / 2, lo: (s.p10[i] ?? 0) * factor, mid: (s.p50[i] ?? 0) * factor, hi: (s.p90[i] ?? 0) * factor });
  }
  const first = pts[0];
  const last = pts[n - 1];
  if (first && last) {
    pts.unshift({ ...first, t: s.t0_ms });
    pts.push({ ...last, t: s.t0_ms + n * step });
  }
  return pts;
}

export interface BandPaths {
  band: string;
  median: string;
}

/** P10–P90 band and P50 median for a forecast series. */
export function bandPaths(s: Series, x: Linear, y: Linear): BandPaths {
  const pts = midPoints(s);
  const band = area<Pt>()
    .x((p) => x(p.t))
    .y0((p) => y(p.lo))
    .y1((p) => y(p.hi))
    .curve(curveMonotoneX)(pts);
  const median = line<Pt>()
    .x((p) => x(p.t))
    .y((p) => y(p.mid))
    .curve(curveMonotoneX)(pts);
  return { band: band ?? '', median: median ?? '' };
}

interface StepPt {
  t: number;
  v: number;
  lo: number;
  hi: number;
}

function stepPoints(s: Series, factor: number): StepPt[] {
  const step = s.step_min * MIN_MS;
  const pts: StepPt[] = s.p50.map((v, i) => ({
    t: s.t0_ms + i * step,
    v: v * factor,
    lo: (s.p10[i] ?? v) * factor,
    hi: (s.p90[i] ?? v) * factor,
  }));
  const last = pts[pts.length - 1];
  if (last) pts.push({ ...last, t: s.t0_ms + s.p50.length * step });
  return pts;
}

export interface PricePaths {
  line: string;
  /** P10–P90 band from `knownUntil` on (empty when every price is published). */
  estimate: string;
}

/** Stepped price line (display units) plus the uncertainty band once prices are no longer published. */
export function pricePaths(s: Series, knownUntil_ms: number, factor: number, x: Linear, y: Linear): PricePaths {
  const pts = stepPoints(s, factor);
  const stepLine = line<StepPt>()
    .x((p) => x(p.t))
    .y((p) => y(p.v))
    .curve(curveStepAfter)(pts);
  const est = pts.filter((p, i) => p.t >= knownUntil_ms || (pts[i + 1]?.t ?? 0) > knownUntil_ms);
  const clipped = est.map((p) => (p.t < knownUntil_ms ? { ...p, t: knownUntil_ms } : p));
  const estimate =
    clipped.length > 1
      ? area<StepPt>()
          .x((p) => x(p.t))
          .y0((p) => y(p.lo))
          .y1((p) => y(p.hi))
          .curve(curveStepAfter)(clipped)
      : null;
  return { line: stepLine ?? '', estimate: estimate ?? '' };
}

export interface SocPt {
  t: number;
  v: number | null;
}

/** Plan SoC samples at step starts plus the horizon end (linear: power is constant within a step); null breaks the line. */
export function socPoints(values: readonly number[], hidden: readonly boolean[], t0_ms: number, step_min: number): SocPt[] {
  const step = step_min * MIN_MS;
  const pts: SocPt[] = values.map((v, i) => ({ t: t0_ms + i * step, v: hidden[i] ? null : v }));
  const last = pts[pts.length - 1];
  if (last) pts.push({ t: t0_ms + values.length * step, v: last.v });
  return pts;
}

export function socLine(pts: readonly SocPt[], x: Linear, y: Linear): string {
  return (
    line<SocPt>()
      .defined((p) => p.v !== null)
      .x((p) => x(p.t))
      .y((p) => y(p.v ?? 0))(pts) ?? ''
  );
}

export function socArea(pts: readonly SocPt[], x: Linear, y: Linear): string {
  return (
    area<SocPt>()
      .defined((p) => p.v !== null)
      .x((p) => x(p.t))
      .y0(y(0))
      .y1((p) => y(p.v ?? 0))(pts) ?? ''
  );
}
