// Pure layout of the live weather sky: where the sun and moon sit, how many clouds, which precipitation and how much.
// Everything random comes from a fixed seed so a scene is stable between renders and in screenshots.
import type { SimSnapshot, Weather } from '../../../shared/contract';
import { mixHex } from '../../app/brand/sky';

export type WeatherVariant = 'desktop' | 'phone';
/** The env fields the sky reads; the layer quantises them so a scene only re-lays out on visible change. */
export type Env = Pick<SimSnapshot['env'], 'sunElev_deg' | 'clearness' | 'ambient_C' | 'sunrise_ms' | 'sunset_ms'>;

export interface SceneInput {
  weather: Weather;
  env: Env;
  localHour: number;
  /** Grid down. Kept for callers; the weather never changes with it (the outage has its own signals). */
  island: boolean;
  variant: WeatherVariant;
  /** Local UTC offset, to centre the sun's arc on true solar noon (sunrise/sunset midpoint). */
  utcOffset_min?: number;
  /** Width / height of the layer's box; the view matches it so nothing is cropped (default 1.5). */
  aspect?: number;
}

/** ViewBox per variant; the SVG slices to fill its box, anchored top-right where the open sky is. */
/** View width per variant; the height follows the layer's measured aspect, so fractions of the view are fractions of
 *  the hero and nothing is sliced off. */
export const VIEW_W: Record<WeatherVariant, number> = { desktop: 1500, phone: 800 };

export function viewFor(variant: WeatherVariant, aspect = 1.5): { w: number; h: number } {
  const w = VIEW_W[variant];
  return { w, h: Math.round(w / Math.min(3, Math.max(0.4, aspect))) };
}

export const PARTICLE_MAX: Record<WeatherVariant, { drops: number; flakes: number }> = {
  desktop: { drops: 80, flakes: 60 },
  phone: { drops: 36, flakes: 28 },
};

export interface Body {
  x: number;
  y: number;
  r: number;
  opacity: number;
}

export interface CloudSpec {
  x: number;
  y: number;
  scale: number;
  drift: number; // viewBox units of sway
  duration_s: number;
  delay_s: number;
  opacity: number;
}

export interface Particle {
  /** Storm only: a faster, heavier streak. */
  heavy?: boolean;
  x: number;
  y: number;
  size: number;
  duration_s: number;
  delay_s: number;
  sway: number;
}

export interface CloudTones {
  shadow: string;
  body: string;
  highlight: string;
}

export interface WeatherScene {
  view: { w: number; h: number };
  sun: Body | null;
  moon: Body | null;
  stars: Array<Body & { delay_s: number }>;
  clouds: CloudSpec[];
  deck: { color: string; opacity: number } | null;
  tones: CloudTones;
  precip: { kind: 'rain' | 'snow'; particles: Particle[]; color: string } | null;
  lightning: boolean;
}

/** mulberry32: small, fast, good enough for layout. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp = (v: number, lo = 0, hi = 1): number => Math.min(hi, Math.max(lo, v));
const HOUR_MS = 3_600_000;

/** Share of the sun hidden by the cloud cover, per weather. */
const SUN_VISIBLE: Record<Weather, number> = { clear: 1, partly: 0.9, overcast: 0.3, rain: 0.14, snow: 0.32, storm: 0 };
const DECK: Partial<Record<Weather, { day: string; opacity: number }>> = {
  overcast: { day: '#C9D0D6', opacity: 0.7 },
  snow: { day: '#DDE4EB', opacity: 0.65 },
  rain: { day: '#8D99A7', opacity: 0.8 },
  storm: { day: '#434C59', opacity: 0.9 },
};
const TONES: Record<Weather, CloudTones> = {
  // Fair-weather cumulus: white tops over a blue-grey base, so they read against the pale day sky.
  clear: { shadow: '#B9C5D1', body: '#F7F9FB', highlight: '#FFFFFF' },
  partly: { shadow: '#AEBBC8', body: '#F4F7FA', highlight: '#FFFFFF' },
  overcast: { shadow: '#B7C0C9', body: '#D8DDE2', highlight: '#EDF0F2' },
  snow: { shadow: '#C9D3DD', body: '#E7ECF1', highlight: '#F8FAFC' },
  rain: { shadow: '#76828F', body: '#98A3AF', highlight: '#B5BEC8' },
  storm: { shadow: '#39414C', body: '#4D5663', highlight: '#646E7B' },
};
const NIGHT_INK = '#0E1A2B';

/** 0 at night … 1 in full daylight (−6° … +6° sun elevation). */
export function daylight(sunElev_deg: number): number {
  return clamp((sunElev_deg + 6) / 12);
}

const DAY_H = 24;

/** Solar noon in local hours: the sunrise/sunset midpoint when the offset is known, else a Baltic-summer 12:45. */
function solarNoon(env: Env, utcOffset_min: number | undefined): number {
  if (utcOffset_min === undefined) return 12.75;
  const mid = (env.sunrise_ms + env.sunset_ms) / 2 + utcOffset_min * 60_000;
  return (((mid / HOUR_MS) % DAY_H) + DAY_H) % DAY_H;
}

function sunBody(env: Env, localHour: number, weather: Weather, view: { w: number; h: number }, utcOffset_min?: number): Body | null {
  const elev = env.sunElev_deg;
  if (elev <= -1) return null;
  // No wall-clock time in the props: place solar noon at 12:45 local and spread the arc over the day length.
  const dayLen = clamp((env.sunset_ms - env.sunrise_ms) / HOUR_MS, 4, 20);
  const frac = clamp((localHour - (solarNoon(env, utcOffset_min) - dayLen / 2)) / dayLen);
  // The house fills the middle and the badges float beside it, so the sun follows a path through the sky they leave
  // free: low in the open corner right of the roof at sunrise, over the Solar badge (never behind it) around noon,
  // above the ridge towards sunset. It never hides behind the roof or a badge.
  const [fx, fy] = along(SUN_PATH, frac);
  const x = view.w * fx;
  const y = view.h * fy;
  const rise = clamp((elev + 1) / 3);
  return { x, y, r: view.w > 1000 ? 38 : 30, opacity: rise * SUN_VISIBLE[weather] };
}

/** Sun positions (fractions of the view) at sunrise, mid-morning, noon, mid-afternoon and sunset. */
const SUN_PATH: ReadonlyArray<[number, number]> = [[0.93, 0.33], [0.87, 0.15], [0.72, 0.075], [0.6, 0.07], [0.52, 0.09]];

/** Piecewise-linear point at t ∈ [0, 1] along evenly spaced path points. */
function along(path: ReadonlyArray<[number, number]>, t: number): [number, number] {
  const u = clamp(t) * (path.length - 1);
  const i = Math.min(path.length - 2, Math.floor(u));
  const a = path[i]!;
  const b = path[i + 1]!;
  const k = u - i;
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
}

/** Fair-weather clouds sit in the sky the house leaves free: the top-right band and the corner right of the roof. */
const OPEN_SKY: ReadonlyArray<[number, number, number]> = [
  [0.9, 0.07, 0.8], [0.94, 0.3, 0.7], [0.56, 0.05, 0.55],
];

function cloudCount(weather: Weather, clearness: number, variant: WeatherVariant): number {
  const phone = variant === 'phone';
  if (weather === 'clear') return clearness < 0.97 ? 1 : 0;
  if (weather === 'partly') return phone ? 3 : clearness < 0.6 ? 4 : 3;
  return phone ? 5 : 8;
}

function makeClouds(input: SceneInput, view: { w: number; h: number }, sun: Body | null): CloudSpec[] {
  const r = seeded(0x5eed + input.weather.length * 97 + (input.variant === 'phone' ? 7 : 0));
  const n = cloudCount(input.weather, input.env.clearness, input.variant);
  const deck = DECK[input.weather] !== undefined;
  const out: CloudSpec[] = [];
  if (!deck) return openClouds(input, view, sun, n, r);
  for (let i = 0; i < n; i++) {
    const deckX = view.w * (-0.05 + (1.1 * (i + 0.5)) / n) + (r() - 0.5) * 60;
    const openX = view.w * (0.3 + 0.66 * ((i + r() * 0.6) / n));
    out.push({
      x: deck ? deckX : openX,
      y: deck ? view.h * (0.02 + r() * 0.14) : view.h * (0.07 + r() * 0.2),
      scale: deck ? 1.5 + r() * 0.6 : input.weather === 'clear' ? 0.55 : 0.8 + r() * 0.45,
      drift: 40 + r() * 70,
      duration_s: 60 + r() * 60,
      delay_s: -r() * 60,
      opacity: deck ? 0.92 : input.weather === 'clear' ? 0.55 : 0.9,
    });
  }
  return out;
}

function openClouds(input: SceneInput, view: { w: number; h: number }, sun: Body | null, n: number, r: () => number): CloudSpec[] {
  const clear = input.weather === 'clear';
  const spots = [...OPEN_SKY];
  // Partly cloudy: one cloud crosses the lower right of the sun, which stays half visible.
  if (!clear && sun) spots.unshift([(sun.x + sun.r * 1.4) / view.w, (sun.y + sun.r * 0.9) / view.h, 0.62]);
  return spots.slice(0, n).map(([fx, fy, scale]) => ({
    x: view.w * fx,
    y: view.h * fy,
    scale: clear ? scale * 0.7 : scale,
    drift: 30 + r() * 40,
    duration_s: 70 + r() * 50,
    delay_s: -r() * 60,
    opacity: clear ? 0.7 : 0.96,
  }));
}

function makeStars(input: SceneInput, view: { w: number; h: number }): WeatherScene['stars'] {
  if (input.env.sunElev_deg > -4) return [];
  if (input.weather !== 'clear' && input.weather !== 'partly') return [];
  const r = seeded(0x57a2);
  const n = (input.variant === 'phone' ? 14 : 28) * (input.weather === 'partly' ? 0.6 : 1);
  const out: WeatherScene['stars'] = [];
  for (let i = 0; i < Math.round(n); i++) {
    const x = view.w * (0.3 + r() * 0.7);
    const y = view.h * (0.03 + r() * 0.32);
    out.push({ x, y, r: 0.9 + r() * 1.4, opacity: 0.45 + r() * 0.5, delay_s: -r() * 4 });
  }
  return out;
}

function makeParticles(kind: 'rain' | 'snow', input: SceneInput, view: { w: number; h: number }): Particle[] {
  const max = PARTICLE_MAX[input.variant];
  const heavy = input.weather === 'storm';
  const n = kind === 'rain' ? Math.round(max.drops * (heavy ? 1 : 0.88)) : max.flakes;
  const r = seeded(kind === 'rain' ? 0xd409 : 0xf1a4e);
  const out: Particle[] = [];
  for (let i = 0; i < n; i++) {
    out.push({
      x: view.w * ((i + r()) / n) * 1.12 - view.w * 0.06,
      y: r() * view.h,
      size: kind === 'rain' ? 44 + r() * 30 : 2.8 + r() * 3.6,
      duration_s: kind === 'rain' ? (heavy ? 0.55 : 0.75) + r() * 0.35 : 7 + r() * 6,
      delay_s: -r() * (kind === 'rain' ? 1.2 : 12),
      sway: kind === 'rain' ? 0 : 12 + r() * 22,
      ...(heavy && kind === 'rain' && i % 6 === 0 ? { heavy: true } : {}),
    });
  }
  return out;
}

const cache = new Map<string, WeatherScene>();
const CACHE_MAX = 8;

/** The scene for these inputs. Pure and memoised, so the sky and precipitation layers share one build. */
export function weatherScene(input: SceneInput): WeatherScene {
  const key = JSON.stringify(input);
  const hit = cache.get(key);
  if (hit) return hit;
  const scene = buildScene(input);
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value as string);
  cache.set(key, scene);
  return scene;
}

function buildScene(input: SceneInput): WeatherScene {
  const view = viewFor(input.variant, input.aspect);
  const d = daylight(input.env.sunElev_deg);
  const night = 1 - d;
  const sun = sunBody(input.env, input.localHour, input.weather, view, input.utcOffset_min);
  const moonOn = night > 0.7 && (input.weather === 'clear' || input.weather === 'partly');
  const deckSpec = DECK[input.weather];
  const tone = TONES[input.weather];
  // Clouds catch a little moon and city light: they stay a step lighter than the night sky so a deck still reads.
  const nightK = 0.66 * night;
  const tones: CloudTones = {
    shadow: mixHex(tone.shadow, NIGHT_INK, nightK),
    body: mixHex(tone.body, NIGHT_INK, nightK),
    highlight: mixHex(tone.highlight, NIGHT_INK, nightK * 0.92),
  };
  const kind = input.weather === 'rain' || (input.weather === 'storm' && input.env.ambient_C > 0) ? 'rain'
    : input.weather === 'snow' || input.weather === 'storm' ? 'snow' : null;
  const lightOnDark = night > 0.5 || input.weather === 'storm';
  return {
    view,
    sun: sun && sun.opacity > 0.01 ? sun : null,
    moon: moonOn ? { x: view.w * 0.86, y: view.h * 0.12, r: view.w > 1000 ? 22 : 18, opacity: 0.95 } : null,
    stars: makeStars(input, view),
    clouds: makeClouds(input, view, sun),
    deck: deckSpec ? { color: mixHex(deckSpec.day, NIGHT_INK, nightK), opacity: deckSpec.opacity } : null,
    tones,
    precip: kind
      ? { kind, particles: makeParticles(kind, input, view), color: kind === 'snow' ? '#FFFFFF' : lightOnDark ? '#C9D5E3' : '#4F6075' }
      : null,
    lightning: input.weather === 'storm',
  };
}
