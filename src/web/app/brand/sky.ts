// Ambient sky colours keyed to the sun in the live snapshot (brand-guidelines §1 "Ambient Sky"), tinted by the weather.
import type { Weather } from '../../../shared/contract';

export type SkyPhase = 'night' | 'dawn' | 'day' | 'dusk';

export interface Sky {
  phase: SkyPhase;
  top: string;
  bottom: string;
  /** Text colour that keeps ≥ 4.5:1 on both gradient stops (the stops are nudged away from it when neither ink would). */
  ink: string;
}

export const SKY: Record<SkyPhase, { top: string; bottom: string }> = {
  night: { top: '#0E1A2B', bottom: '#1B2A40' },
  dawn: { top: '#F6C9A8', bottom: '#FAF7F2' },
  day: { top: '#DCEBF2', bottom: '#FAF7F2' },
  dusk: { top: '#E8A987', bottom: '#F3E6DA' },
};

export const INK_DARK = '#1D1A17';
export const INK_LIGHT = '#EDE9E3';

const hexToRgb = (hex: string): [number, number, number] => {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const toHex = (rgb: [number, number, number]): string =>
  `#${rgb.map((c) => Math.round(c).toString(16).padStart(2, '0')).join('')}`.toUpperCase();

export function mixHex(a: string, b: string, t: number): string {
  const k = Math.min(1, Math.max(0, t));
  const ca = hexToRgb(a);
  const cb = hexToRgb(b);
  return toHex([ca[0] + (cb[0] - ca[0]) * k, ca[1] + (cb[1] - ca[1]) * k, ca[2] + (cb[2] - ca[2]) * k]);
}

/** WCAG relative luminance of a hex colour. */
export function luminance(hex: string): number {
  const lin = hexToRgb(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}

interface Stops {
  top: string;
  bottom: string;
}

/** Weather targets by daylight and night, and how far the phase colours move towards them (0 = none). */
export const WEATHER_SKY: Record<Exclude<Weather, 'clear'>, { day: Stops; night: Stops; k: number }> = {
  partly: { day: { top: '#C9D8E2', bottom: '#F2F1EE' }, night: { top: '#101B2C', bottom: '#1C293D' }, k: 0.55 },
  overcast: { day: { top: '#B4BDC4', bottom: '#E4E3E0' }, night: { top: '#161D28', bottom: '#222A36' }, k: 0.85 },
  rain: { day: { top: '#7F90A3', bottom: '#BEC6CF' }, night: { top: '#111A26', bottom: '#1B2431' }, k: 0.9 },
  storm: { day: { top: '#3D4757', bottom: '#555F6D' }, night: { top: '#080D15', bottom: '#10161F' }, k: 0.95 },
  snow: { day: { top: '#DCE6EE', bottom: '#F4F7FA' }, night: { top: '#1A2940', bottom: '#2A3A52' }, k: 0.8 },
};

function contrast(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** The ink with the better worst-case contrast over both gradient stops. */
function inkFor(top: string, bottom: string): string {
  const worst = (ink: string): number => Math.min(contrast(ink, top), contrast(ink, bottom));
  return worst(INK_LIGHT) > worst(INK_DARK) ? INK_LIGHT : INK_DARK;
}

const MIN_CONTRAST = 4.5;
const CLAMP_STEP = 0.08;

/** Twilight and weather blends can land mid-grey, where neither ink reaches 4.5:1: push both stops away from the
 *  better ink (darker under light ink, lighter under dark ink) until it does. */
function legible(top: string, bottom: string): Stops & { ink: string } {
  const ink = inkFor(top, bottom);
  const away = ink === INK_LIGHT ? '#0B1220' : '#FFFFFF';
  let t = top;
  let b = bottom;
  for (let i = 0; i < 12 && Math.min(contrast(ink, t), contrast(ink, b)) < MIN_CONTRAST; i++) {
    t = mixHex(t, away, CLAMP_STEP);
    b = mixHex(b, away, CLAMP_STEP);
  }
  return { top: t, bottom: b, ink };
}

function phaseStops(sunElev_deg: number, localHour: number): { phase: SkyPhase } & Stops {
  if (sunElev_deg <= -6) return { phase: 'night', ...SKY.night };
  if (sunElev_deg >= 6) return { phase: 'day', ...SKY.day };
  const phase = localHour < 12 ? 'dawn' : 'dusk';
  const twilight = SKY[phase];
  const t = (sunElev_deg + 6) / 12;
  const [from, to, k] = t < 0.5 ? [SKY.night, twilight, t / 0.5] : [twilight, SKY.day, (t - 0.5) / 0.5];
  return { phase, top: mixHex(from.top, to.top, k), bottom: mixHex(from.bottom, to.bottom, k) };
}

/** Sky gradient for a sun elevation and weather; twilight blends night ↔ dawn/dusk ↔ day between −6° and +6°.
 *  A grid outage (`island`) keeps the real sky: the outage is told by its own signals, never by darkening the scene. */
export function skyFor(sunElev_deg: number, localHour: number, island: boolean, weather: Weather = 'clear'): Sky {
  const tint = weather === 'clear' ? null : WEATHER_SKY[weather];
  const base = phaseStops(sunElev_deg, localHour);
  let { top, bottom } = base;
  if (tint) {
    const d = Math.min(1, Math.max(0, (sunElev_deg + 6) / 12));
    top = mixHex(top, mixHex(tint.night.top, tint.day.top, d), tint.k);
    bottom = mixHex(bottom, mixHex(tint.night.bottom, tint.day.bottom, d), tint.k);
  }
  return { phase: base.phase, ...legible(top, bottom) };
}
