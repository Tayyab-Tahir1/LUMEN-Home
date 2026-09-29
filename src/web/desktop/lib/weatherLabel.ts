// Weather condition label and icon for the header chip (the moon replaces the sun after dark).
import { Cloud, CloudLightning, CloudRain, CloudSnow, CloudSun, Moon, Sun, type LucideIcon } from 'lucide-react';
import type { SimSnapshot, Weather } from '../../../shared/contract';

const WEATHER: Record<Weather, { label: string; Icon: LucideIcon }> = {
  clear: { label: 'Clear', Icon: Sun },
  partly: { label: 'Partly cloudy', Icon: CloudSun },
  overcast: { label: 'Overcast', Icon: Cloud },
  rain: { label: 'Rain', Icon: CloudRain },
  snow: { label: 'Snow on panels', Icon: CloudSnow },
  storm: { label: 'Storm', Icon: CloudLightning },
};

export function weatherOf(snap: SimSnapshot): { label: string; Icon: LucideIcon } {
  const w = WEATHER[snap.weather];
  if (snap.env.sunElev_deg < -2 && (snap.weather === 'clear' || snap.weather === 'partly')) {
    return { label: snap.weather === 'clear' ? 'Clear night' : 'Partly cloudy', Icon: Moon };
  }
  return w;
}
