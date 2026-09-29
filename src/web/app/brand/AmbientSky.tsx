import type { CSSProperties, ReactNode, Ref } from 'react';
import type { Weather } from '../../../shared/contract';
import { skyFor } from './sky';

export interface AmbientSkyProps {
  sunElev_deg: number;
  localHour: number;
  /** Grid down. The sky still follows the real time of day and weather. */
  island: boolean;
  /** Tints the gradient (greyer when overcast, slate in rain and storm, pale and cold in snow). */
  weather?: Weather;
  children?: ReactNode;
  className?: string;
  ref?: Ref<HTMLDivElement>;
}

/** Full-bleed gradient that follows the sun in the live snapshot; 600 ms transitions (instant with reduced motion). */
export function AmbientSky({ sunElev_deg, localHour, island, weather = 'clear', children, className, ref }: AmbientSkyProps) {
  const sky = skyFor(sunElev_deg, localHour, island, weather);
  const style = {
    '--sky-top': sky.top,
    '--sky-bottom': sky.bottom,
    background: 'linear-gradient(180deg, var(--sky-top) 0%, var(--sky-bottom) 100%)',
    color: sky.ink,
    transition: '--sky-top 600ms var(--ease-out-expo), --sky-bottom 600ms var(--ease-out-expo), color 600ms',
  } as CSSProperties;
  return (
    <div ref={ref} className={className} style={style} data-sky={sky.phase} data-weather={weather} data-testid="ambient-sky">
      {children}
    </div>
  );
}
