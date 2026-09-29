// Sun (disc + soft radial glow), moon (crescent) and a sparse, gently twinkling star field.
import clsx from 'clsx';
import type { CSSProperties } from 'react';
import type { WeatherScene } from './weatherScene';

export function Sun({ sun, uid }: { sun: NonNullable<WeatherScene['sun']>; uid: string }) {
  return (
    <g data-wx="sun" opacity={sun.opacity.toFixed(3)} style={{ transition: 'opacity 600ms' }}>
      <defs>
        <radialGradient id={`${uid}-glow`}>
          <stop offset="0" stopColor="#FFF2C6" stopOpacity={0.85} />
          <stop offset="0.35" stopColor="#FFE39A" stopOpacity={0.35} />
          <stop offset="1" stopColor="#FFE39A" stopOpacity={0} />
        </radialGradient>
        <radialGradient id={`${uid}-disc`} cx="0.42" cy="0.4">
          <stop offset="0" stopColor="#FFFBEA" />
          <stop offset="0.7" stopColor="#FFE7A3" />
          <stop offset="1" stopColor="#F9D57A" />
        </radialGradient>
      </defs>
      <circle cx={sun.x} cy={sun.y} r={sun.r * 4.2} fill={`url(#${uid}-glow)`} />
      <circle cx={sun.x} cy={sun.y} r={sun.r} fill={`url(#${uid}-disc)`} />
    </g>
  );
}

export function Moon({ moon, uid }: { moon: NonNullable<WeatherScene['moon']>; uid: string }) {
  const { x, y, r } = moon;
  return (
    <g data-wx="moon" opacity={moon.opacity}>
      <defs>
        <radialGradient id={`${uid}-halo`}>
          <stop offset="0" stopColor="#E8EEF8" stopOpacity={0.22} />
          <stop offset="1" stopColor="#E8EEF8" stopOpacity={0} />
        </radialGradient>
        <mask id={`${uid}-crescent`}>
          <circle cx={x} cy={y} r={r} fill="#fff" />
          <circle cx={x + r * 0.55} cy={y - r * 0.25} r={r * 0.92} fill="#000" />
        </mask>
      </defs>
      <circle cx={x} cy={y} r={r * 3.4} fill={`url(#${uid}-halo)`} />
      <circle cx={x} cy={y} r={r} fill="#F1ECDD" mask={`url(#${uid}-crescent)`} />
    </g>
  );
}

export function Stars({ stars, animate }: { stars: WeatherScene['stars']; animate: boolean }) {
  return (
    <g fill="#F4F1E8">
      {stars.map((s, i) => (
        // The twinkle animates a wrapper, so each star keeps its own base opacity.
        <g
          key={i}
          className={clsx(animate && i % 3 === 0 && 'wx-anim wx-twinkle')}
          style={animate ? ({ '--delay': `${s.delay_s}s` } as CSSProperties) : undefined}
        >
          <circle data-wx="star" cx={s.x} cy={s.y} r={s.r} opacity={s.opacity} />
        </g>
      ))}
    </g>
  );
}
