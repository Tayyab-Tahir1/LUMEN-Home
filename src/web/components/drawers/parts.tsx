// Building blocks shared by the detail drawers.
import { scaleLinear } from 'd3-scale';
import { area, curveMonotoneX, line } from 'd3-shape';
import type { ReactNode } from 'react';
import { localClock } from '../../../shared/format';
import { Num } from '../ui/Num';

export function Section({ title, children, aside }: { title: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="border-t border-line pt-4 first:border-t-0 first:pt-0">
      <div className="mb-2.5 flex items-baseline justify-between gap-2">
        <h3 className="lumen-eyebrow">{title}</h3>
        {aside && <span className="text-caption text-ink-2">{aside}</span>}
      </div>
      {children}
    </section>
  );
}

export interface Stat {
  label: string;
  value: string;
  note?: string;
  /** Words rather than a number (tariff names, modes). */
  plain?: boolean;
}

export function StatGrid({ stats }: { stats: readonly Stat[] }) {
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
      {stats.map((s) => (
        <div key={s.label} className="min-w-0">
          <dt className="text-caption text-ink-2">{s.label}</dt>
          <dd>
            {s.plain ? <span className="text-small font-medium">{s.value}</span> : <Num value={s.value} className="text-[17px] font-medium" />}
            {s.note && <div className="truncate text-[11.5px] text-ink-2">{s.note}</div>}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** Big live figure with a short caption, used at the top of every drawer. */
export function Hero({ value, caption, testId }: { value: string; caption: ReactNode; testId?: string }) {
  return (
    <div className="mb-5">
      {/\d/.test(value) ? (
        <Num value={value} className="text-hero font-medium tracking-[-0.03em]" data-testid={testId} />
      ) : (
        <span className="text-h1 font-semibold" data-testid={testId}>{value}</span>
      )}
      <div className="mt-1.5 text-small text-ink-2">{caption}</div>
    </div>
  );
}

export function SocRing({ pct, color, size = 112, label }: { pct: number; color: string; size?: number; label: string }) {
  const r = size / 2 - 8;
  const c = 2 * Math.PI * r;
  const k = Math.max(0, Math.min(100, pct)) / 100;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} className="shrink-0">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--color-surface-sunk)" strokeWidth={10} />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke={color}
        strokeWidth={10}
        strokeLinecap="round"
        strokeDasharray={`${c * k} ${c}`}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
        style={{ transition: 'stroke-dasharray 600ms var(--ease-out-expo)' }}
      />
      <text x="50%" y="50%" dy="0.35em" textAnchor="middle" className="fill-ink font-mono text-[22px] font-medium">
        {Math.round(pct)}
        <tspan className="fill-ink-2 text-[13px]"> %</tspan>
      </text>
    </svg>
  );
}

export interface MiniSeriesProps {
  t0_ms: number;
  step_min: number;
  mid: readonly number[];
  lo?: readonly number[];
  hi?: readonly number[];
  color: string;
  offset: number;
  /** Hours shown from t0. */
  hours?: number;
  yMax?: number;
  /** Horizontal reference (e.g. the backup reserve) with its label. */
  refLine?: { value: number; label: string };
  step?: boolean;
  unit: string;
  ariaLabel: string;
  height?: number;
}

/** Compact time-series chart for drawers: optional P10–P90 band, median line, reference line, hour ticks. */
export function MiniSeries({ t0_ms, step_min, mid, lo, hi, color, offset, hours = 24, yMax, refLine, step, unit, ariaLabel, height = 116 }: MiniSeriesProps) {
  const width = 360;
  const padL = 30;
  const padB = 16;
  const padT = 18;
  const n = Math.min(mid.length, Math.round((hours * 60) / step_min) + 1);
  const pts = Array.from({ length: n }, (_, i) => ({ t: t0_ms + i * step_min * 60_000, m: mid[i] ?? 0, lo: lo?.[i] ?? mid[i] ?? 0, hi: hi?.[i] ?? mid[i] ?? 0 }));
  const max = yMax ?? Math.max(0.5, ...pts.map((p) => p.hi)) * 1.1;
  const x = scaleLinear().domain([t0_ms, t0_ms + hours * 3_600_000]).range([padL, width - 4]);
  const y = scaleLinear().domain([0, max]).range([height - padB, padT]).nice();
  const bandPath = area<(typeof pts)[number]>().x((p) => x(p.t)).y0((p) => y(p.lo)).y1((p) => y(p.hi)).curve(curveMonotoneX)(pts) ?? '';
  const midPath = step
    ? pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(p.t).toFixed(1)} ${y(p.m).toFixed(1)}H${x(p.t + step_min * 60_000).toFixed(1)}`).join('')
    : line<(typeof pts)[number]>().x((p) => x(p.t)).y((p) => y(p.m)).curve(curveMonotoneX)(pts) ?? '';
  const every = (hours > 24 ? 12 : 6) * 3_600_000;
  const off = offset * 60_000;
  const ticks: number[] = [];
  for (let t = Math.ceil((t0_ms + off + 3_600_000) / every) * every - off; t < t0_ms + hours * 3_600_000 - 1_800_000; t += every) ticks.push(t);
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full" role="img" aria-label={ariaLabel}>
      {y.ticks(3).map((v) => (
        <g key={v}>
          <line x1={padL} x2={width - 4} y1={y(v)} y2={y(v)} stroke="var(--color-grid-line, var(--color-line))" />
          <text x={padL - 5} y={y(v) + 3.5} textAnchor="end" className="fill-ink-2 font-mono text-[10px]">{v}</text>
        </g>
      ))}
      <text x={0} y={9} className="fill-ink-2 text-[9.5px]">{unit}</text>
      {lo && hi && <path d={bandPath} fill={color} opacity={0.18} />}
      <path d={midPath} fill="none" stroke={color} strokeWidth={1.8} strokeLinejoin="round" />
      {refLine && (
        <g>
          <line x1={padL} x2={width - 4} y1={y(refLine.value)} y2={y(refLine.value)} stroke="var(--color-ink-2)" strokeDasharray="4 3" />
          <text x={width - 6} y={y(refLine.value) - 4} textAnchor="end" className="fill-ink-2 text-[10px]">{refLine.label}</text>
        </g>
      )}
      {ticks.map((t) => (
        <text key={t} x={x(t)} y={height - 3} textAnchor="middle" className="fill-ink-2 font-mono text-[10px]">{localClock(t, offset)}</text>
      ))}
      <line x1={x(t0_ms)} x2={x(t0_ms)} y1={4} y2={height - padB} stroke="var(--color-ink)" />
    </svg>
  );
}
