// Soft layered clouds: a shadow base, a body of overlapping lobes and a sunlit highlight, in 2–3 tones of the
// weather's palette. They sway slowly; overcast, rain, snow and storm add a full deck along the top.
import clsx from 'clsx';
import type { CSSProperties } from 'react';
import type { CloudSpec, CloudTones, WeatherScene } from './weatherScene';

// Lobes are soft radial fills (solid core, feathered edge), so overlapping lobes merge like vapour, not bubbles.
const LOBES: ReadonlyArray<[number, number, number]> = [
  [-78, 4, 54], [-22, -20, 72], [46, -8, 60], [100, 12, 42],
];
const HIGHLIGHTS: ReadonlyArray<[number, number, number]> = [[-30, -36, 44], [38, -26, 34]];

function Cloud({ c, fill, animate }: { c: CloudSpec; fill: (tone: keyof CloudTones) => string; animate: boolean }) {
  const style = animate ? ({ '--dur': `${c.duration_s}s`, '--delay': `${c.delay_s}s`, '--drift': `${c.drift}px` } as CSSProperties) : undefined;
  return (
    <g transform={`translate(${c.x.toFixed(1)} ${c.y.toFixed(1)}) scale(${c.scale.toFixed(3)})`} opacity={c.opacity} data-wx="cloud">
      <g className={clsx(animate && 'wx-anim wx-drift')} style={style}>
        <ellipse cx={6} cy={30} rx={150} ry={40} fill={fill('shadow')} />
        {LOBES.map(([x, y, r]) => (
          <circle key={`${x}`} cx={x} cy={y} r={r} fill={fill('body')} />
        ))}
        <ellipse cx={0} cy={16} rx={140} ry={34} fill={fill('body')} />
        {HIGHLIGHTS.map(([x, y, r]) => (
          <circle key={`h${x}`} cx={x} cy={y} r={r} fill={fill('highlight')} opacity={0.8} />
        ))}
      </g>
    </g>
  );
}

function SoftFill({ id, color, core }: { id: string; color: string; core: number }) {
  return (
    <radialGradient id={id}>
      <stop offset="0" stopColor={color} stopOpacity={1} />
      <stop offset={core} stopColor={color} stopOpacity={0.94} />
      <stop offset="1" stopColor={color} stopOpacity={0} />
    </radialGradient>
  );
}

export function Clouds({ scene, animate, uid }: { scene: WeatherScene; animate: boolean; uid: string }) {
  const { deck, view, tones } = scene;
  const fill = (tone: keyof CloudTones): string => `url(#${uid}-c-${tone})`;
  return (
    <g>
      <defs>
        <SoftFill id={`${uid}-c-shadow`} color={tones.shadow} core={0.45} />
        <SoftFill id={`${uid}-c-body`} color={tones.body} core={0.58} />
        <SoftFill id={`${uid}-c-highlight`} color={tones.highlight} core={0.35} />
      </defs>
      {deck && (
        <>
          <defs>
            <linearGradient id={`${uid}-deck`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor={deck.color} stopOpacity={deck.opacity} />
              <stop offset="0.55" stopColor={deck.color} stopOpacity={deck.opacity * 0.55} />
              <stop offset="1" stopColor={deck.color} stopOpacity={0} />
            </linearGradient>
          </defs>
          <rect data-wx="deck" x={0} y={0} width={view.w} height={view.h * 0.5} fill={`url(#${uid}-deck)`} />
        </>
      )}
      {scene.clouds.map((c, i) => (
        <Cloud key={i} c={c} fill={fill} animate={animate} />
      ))}
    </g>
  );
}
