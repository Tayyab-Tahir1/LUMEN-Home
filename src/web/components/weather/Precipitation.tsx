// Rain streaks and snowflakes falling over the scene. Animated: each particle loops from above the top edge to below
// the bottom with a staggered negative delay. Static (reduced motion): the same particles frozen where they are.
import clsx from 'clsx';
import type { CSSProperties } from 'react';
import type { WeatherScene } from './weatherScene';

/** Rain slants down to the left: horizontal run per unit of fall. */
const SLANT = 0.26;

type Precip = NonNullable<WeatherScene['precip']>;

function Rain({ p, h, animate }: { p: Precip; h: number; animate: boolean }) {
  return (
    <g stroke={p.color} strokeLinecap="round" strokeWidth={1.7} opacity={0.78}>
      {p.particles.map((d, i) => {
        const len = d.heavy ? d.size * 1.35 : d.size;
        const fall = h + len * 2;
        const style = animate ? ({ '--dur': `${d.heavy ? d.duration_s * 0.7 : d.duration_s}s`, '--delay': `${d.delay_s}s`, '--dx': `${(-fall * SLANT).toFixed(1)}px`, '--dy': `${fall.toFixed(1)}px` } as CSSProperties) : undefined;
        const y0 = animate ? -len : d.y;
        return (
          <g key={i} transform={`translate(${d.x.toFixed(1)} ${y0.toFixed(1)})`}>
            <line data-wx="drop" x1={0} y1={0} x2={-len * SLANT} y2={len} strokeWidth={d.heavy ? 2.6 : undefined} className={clsx(animate && 'wx-anim wx-fall')} style={style} />
          </g>
        );
      })}
    </g>
  );
}

function Snow({ p, h, animate }: { p: Precip; h: number; animate: boolean }) {
  return (
    <g fill={p.color} stroke="rgb(96 116 140 / 0.5)" strokeWidth={0.9}>
      {p.particles.map((f, i) => {
        const fall = h + 20;
        const fallStyle = animate ? ({ '--dur': `${f.duration_s}s`, '--delay': `${f.delay_s}s`, '--dx': '0px', '--dy': `${fall}px` } as CSSProperties) : undefined;
        const swayStyle = animate ? ({ '--dur': `${(2.4 + (i % 5) * 0.5).toFixed(1)}s`, '--delay': `${-(i % 7) * 0.4}s`, '--sway': `${f.sway.toFixed(1)}px` } as CSSProperties) : undefined;
        return (
          <g key={i} transform={`translate(${f.x.toFixed(1)} ${(animate ? -10 : f.y).toFixed(1)})`}>
            <g className={clsx(animate && 'wx-anim wx-fall')} style={fallStyle}>
              <g className={clsx(animate && 'wx-sway')} style={swayStyle}>
                {/* A soft blue-grey shadow lifts the flake off the pale winter sky and the white roof. */}
                <circle cx={0.9} cy={1.3} r={f.size * 1.15} fill="rgb(74 92 118 / 0.28)" stroke="none" />
                <circle data-wx="flake" r={f.size} />
              </g>
            </g>
          </g>
        );
      })}
    </g>
  );
}

export function Precipitation({ scene, animate }: { scene: WeatherScene; animate: boolean }) {
  const p = scene.precip;
  if (!p) return null;
  return p.kind === 'rain' ? <Rain p={p} h={scene.view.h} animate={animate} /> : <Snow p={p} h={scene.view.h} animate={animate} />;
}
