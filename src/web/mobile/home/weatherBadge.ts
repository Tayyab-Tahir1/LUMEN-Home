// What the Home title's weather pill says: an icon kind, a short label and the rounded outdoor temperature.
import type { SimSnapshot, Weather } from '../../../shared/contract';

export type WeatherKind = 'sun' | 'moon' | 'partly' | 'cloud' | 'rain' | 'snow' | 'storm';

export interface WeatherBadge {
  kind: WeatherKind;
  label: string;
  temp: string;
}

const BY_WEATHER: Record<Weather, { kind: WeatherKind; label: string }> = {
  clear: { kind: 'sun', label: 'Clear' },
  partly: { kind: 'partly', label: 'Partly cloudy' },
  overcast: { kind: 'cloud', label: 'Overcast' },
  rain: { kind: 'rain', label: 'Rain' },
  snow: { kind: 'snow', label: 'Snow' },
  storm: { kind: 'storm', label: 'Storm' },
};

/** Below this sun elevation (degrees) a clear or partly cloudy sky shows the moon. */
const NIGHT_BELOW = -2;

function temperature(c: number): string {
  const n = Math.round(c);
  return n < 0 ? `−${-n}°` : `${Math.abs(n)}°`;
}

export function weatherBadge(snap: SimSnapshot): WeatherBadge {
  const temp = temperature(snap.env.ambient_C);
  const night = snap.env.sunElev_deg < NIGHT_BELOW;
  if (night && (snap.weather === 'clear' || snap.weather === 'partly')) {
    return { kind: 'moon', label: snap.weather === 'clear' ? 'Clear night' : 'Partly cloudy', temp };
  }
  return { ...BY_WEATHER[snap.weather], temp };
}
