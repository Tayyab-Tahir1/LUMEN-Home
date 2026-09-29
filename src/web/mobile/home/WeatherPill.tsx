// Weather beside the Home large title: a duotone condition icon, the outdoor temperature and a short label.
import type { ComponentType } from 'react';
import type { SimSnapshot } from '../../../shared/contract';
import { IconCloud, IconMoon, IconPartly, IconRain, IconSnow, IconStorm, IconSun, type DuoIconProps } from '../icons';
import { weatherBadge, type WeatherKind } from './weatherBadge';

const ICON: Record<WeatherKind, { Icon: ComponentType<DuoIconProps>; color: string }> = {
  sun: { Icon: IconSun, color: 'var(--color-pv)' },
  moon: { Icon: IconMoon, color: 'var(--color-mark-cyan)' },
  partly: { Icon: IconPartly, color: 'var(--color-grid)' },
  cloud: { Icon: IconCloud, color: 'var(--color-grid)' },
  rain: { Icon: IconRain, color: 'var(--color-ev)' },
  snow: { Icon: IconSnow, color: 'var(--color-grid)' },
  storm: { Icon: IconStorm, color: 'var(--color-warn)' },
};

export function WeatherPill({ snap }: { snap: SimSnapshot }) {
  const w = weatherBadge(snap);
  const { Icon, color } = ICON[w.kind];
  return (
    <div className="m-weather-pill" data-testid="weather-pill" data-kind={w.kind} aria-label={`${w.label}, ${w.temp.replace('°', ' degrees')}`}>
      <Icon size={26} color={color} />
      <div className="leading-none">
        <div className="num font-mono text-[18px] font-semibold tracking-[-0.02em]">{w.temp}</div>
        <div className="mt-1 text-[11.5px] font-medium opacity-75">{w.label}</div>
      </div>
    </div>
  );
}
