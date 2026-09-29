import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SimSnapshot, Weather } from '../../../src/shared/contract';
import { mockSnapshot } from '../../../src/shared/fixtures';
import { WeatherLayer, type WeatherLayerProps } from '../../../src/web/components/weather/WeatherLayer';
import { PARTICLE_MAX, viewFor, weatherScene } from '../../../src/web/components/weather/weatherScene';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

type Env = SimSnapshot['env'];
const DAY: Partial<Env> = { sunElev_deg: 35, clearness: 0.95, ambient_C: 14 };
const NIGHT: Partial<Env> = { sunElev_deg: -25, clearness: 0.95, ambient_C: 6 };

function props(weather: Weather, env: Partial<Env>, extra: Partial<WeatherLayerProps> = {}): WeatherLayerProps {
  return { weather, env: { ...mockSnapshot().env, ...env }, localHour: env === NIGHT ? 22 : 12, island: false, variant: 'desktop', ...extra };
}

const count = (c: HTMLElement, sel: string): number => c.querySelectorAll(sel).length;

function mockReducedMotion(reduced: boolean): void {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: reduced && query.includes('reduce'),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

describe('WeatherLayer', () => {
  it('draws a sun by day and a moon with stars at night when clear', () => {
    const day = render(<WeatherLayer {...props('clear', DAY)} />).container;
    expect(count(day, '[data-wx="sun"]')).toBe(1);
    expect(count(day, '[data-wx="moon"]')).toBe(0);
    cleanup();
    const night = render(<WeatherLayer {...props('clear', NIGHT)} />).container;
    expect(count(night, '[data-wx="sun"]')).toBe(0);
    expect(count(night, '[data-wx="moon"]')).toBe(1);
    expect(count(night, '[data-wx="star"]')).toBeGreaterThan(8);
  });

  it('hides the sun below the horizon and dims it under a deck', () => {
    const low = render(<WeatherLayer {...props('clear', { ...DAY, sunElev_deg: -3 })} />).container;
    expect(count(low, '[data-wx="sun"]')).toBe(0);
    cleanup();
    const over = render(<WeatherLayer {...props('overcast', { ...DAY, clearness: 0.2 })} />).container;
    const sun = over.querySelector<SVGElement>('[data-wx="sun"]');
    expect(Number(sun?.getAttribute('opacity') ?? 0)).toBeLessThan(0.4);
  });

  it('draws 0–1 wisps when clear, 3–4 clouds when partly and a full deck when overcast', () => {
    const clear = render(<WeatherLayer {...props('clear', DAY)} />).container;
    expect(count(clear, '[data-wx="cloud"]')).toBeLessThanOrEqual(1);
    expect(count(clear, '[data-wx="deck"]')).toBe(0);
    cleanup();
    const partly = render(<WeatherLayer {...props('partly', { ...DAY, clearness: 0.55 })} />).container;
    expect(count(partly, '[data-wx="cloud"]')).toBeGreaterThanOrEqual(3);
    expect(count(partly, '[data-wx="cloud"]')).toBeLessThanOrEqual(4);
    cleanup();
    const over = render(<WeatherLayer {...props('overcast', { ...DAY, clearness: 0.2 })} />).container;
    expect(count(over, '[data-wx="deck"]')).toBe(1);
    expect(count(over, '[data-wx="cloud"]')).toBeGreaterThanOrEqual(6);
  });

  it('rains streaks for rain, snows flakes for snow and adds lightning in a storm', () => {
    const rain = render(<WeatherLayer {...props('rain', { ...DAY, clearness: 0.3 })} />).container;
    expect(count(rain, '[data-wx="drop"]')).toBeGreaterThan(20);
    expect(count(rain, '[data-wx="flake"]')).toBe(0);
    cleanup();
    const snow = render(<WeatherLayer {...props('snow', { ...DAY, ambient_C: -4 })} />).container;
    expect(count(snow, '[data-wx="flake"]')).toBeGreaterThan(20);
    expect(count(snow, '[data-wx="drop"]')).toBe(0);
    cleanup();
    const storm = render(<WeatherLayer {...props('storm', { ...DAY, clearness: 0.1, ambient_C: 8 })} />).container;
    expect(count(storm, '[data-wx="drop"]')).toBeGreaterThan(20);
    expect(count(storm, '[data-wx="lightning"]')).toBe(1);
    cleanup();
    const frozen = render(<WeatherLayer {...props('storm', { ...DAY, clearness: 0.1, ambient_C: -2 })} />).container;
    expect(count(frozen, '[data-wx="flake"]')).toBeGreaterThan(20);
    expect(count(frozen, '[data-wx="drop"]')).toBe(0);
  });

  it('caps particles and draws fewer for the phone', () => {
    const desk = render(<WeatherLayer {...props('storm', { ...DAY, ambient_C: 8 })} />).container;
    const deskDrops = count(desk, '[data-wx="drop"]');
    expect(deskDrops).toBeLessThanOrEqual(PARTICLE_MAX.desktop.drops);
    cleanup();
    const phone = render(<WeatherLayer {...props('storm', { ...DAY, ambient_C: 8 }, { variant: 'phone' })} />).container;
    expect(count(phone, '[data-wx="drop"]')).toBeLessThan(deskDrops);
    cleanup();
    const snow = render(<WeatherLayer {...props('snow', DAY)} />).container;
    expect(count(snow, '[data-wx="flake"]')).toBeLessThanOrEqual(PARTICLE_MAX.desktop.flakes);
  });

  it('keeps the layers out of the way of pointer and screen reader', () => {
    const c = render(<WeatherLayer {...props('rain', DAY)} />).container;
    for (const layer of c.querySelectorAll<HTMLElement>('[data-wx-layer]')) {
      expect(layer.getAttribute('aria-hidden')).toBe('true');
      expect(layer.style.pointerEvents).toBe('none');
    }
  });

  it('renders a static composition under reduced motion: visible particles, no animation, no flash', () => {
    mockReducedMotion(true);
    const c = render(<WeatherLayer {...props('storm', { ...DAY, ambient_C: 8 })} />).container;
    expect(count(c, '[data-wx="drop"]')).toBeGreaterThan(20);
    expect(count(c, '.wx-anim')).toBe(0);
    expect(count(c, '[data-wx="lightning"]')).toBe(0);
    expect(c.querySelector('[data-wx-layer="precip"]')?.getAttribute('data-static')).toBe('true');
    cleanup();
    mockReducedMotion(false);
    const moving = render(<WeatherLayer {...props('storm', { ...DAY, ambient_C: 8 })} />).container;
    expect(count(moving, '.wx-anim')).toBeGreaterThan(20);
  });

  it('keeps every particle where it is when a new tick re-renders the layer', () => {
    const base = props('rain', { ...DAY, clearness: 0.3 });
    const view = render(<WeatherLayer {...base} />);
    const spots = (): string[] => [...view.container.querySelectorAll('[data-wx="drop"]')].map((d) => d.parentElement?.getAttribute('transform') ?? '');
    const before = spots();
    view.rerender(<WeatherLayer {...base} env={{ ...base.env, sunElev_deg: 35.1, ambient_C: 14.2, clearness: 0.31 }} localHour={12.01} />);
    expect(spots()).toEqual(before);
  });

  it('snows the full flake count with a shadow under each flake, and storms add heavier streaks', () => {
    const snow = render(<WeatherLayer {...props('snow', { ...DAY, ambient_C: -4 })} />).container;
    expect(count(snow, '[data-wx="flake"]')).toBe(PARTICLE_MAX.desktop.flakes);
    cleanup();
    const storm = weatherScene({ weather: 'storm', env: { sunElev_deg: 30, clearness: 0.1, ambient_C: 8, sunrise_ms: 0, sunset_ms: 12 * 3_600_000 }, localHour: 12, island: false, variant: 'desktop' });
    expect(storm.precip?.particles.filter((p) => p.heavy).length).toBeGreaterThan(5);
  });

  it('shows a partly-cloudy sun half behind one of its clouds', () => {
    const s = weatherScene({ weather: 'partly', env: { sunElev_deg: 30, clearness: 0.55, ambient_C: 12, sunrise_ms: 0, sunset_ms: 12 * 3_600_000 }, localHour: 12, island: false, variant: 'desktop' });
    expect(s.sun).not.toBeNull();
    const sun = s.sun!;
    const near = s.clouds.filter((c) => Math.hypot(c.x - sun.x, c.y - sun.y) < sun.r * 5);
    expect(near.length).toBe(1);
    expect(near[0]!.x).toBeGreaterThan(sun.x);
  });

  it('keeps the real sky in an outage: a noon island scene is the noon scene', () => {
    const env = { sunElev_deg: 35, clearness: 0.95, ambient_C: 14, sunrise_ms: 0, sunset_ms: 12 * 3_600_000 };
    const up = weatherScene({ weather: 'clear', env, localHour: 12, island: false, variant: 'desktop' });
    const down = weatherScene({ weather: 'clear', env, localHour: 12, island: true, variant: 'desktop' });
    expect(down.sun).not.toBeNull();
    expect(down.stars).toHaveLength(0);
    expect(down).toEqual(up);
  });

  it('matches the view to the layer so a wide hero is not sliced', () => {
    expect(viewFor('desktop', 2)).toEqual({ w: 1500, h: 750 });
    expect(viewFor('desktop', 1.5)).toEqual({ w: 1500, h: 1000 });
  });

  it('puts a sunrise sun low in the open corner right of the roof, clearly visible', () => {
    const HOUR = 3_600_000;
    const env = { sunElev_deg: 3, clearness: 0.95, ambient_C: 10, sunrise_ms: 4 * HOUR, sunset_ms: 16.5 * HOUR };
    const s = weatherScene({ weather: 'clear', env, localHour: 7.5, island: false, variant: 'desktop', utcOffset_min: 180 });
    expect(s.sun).not.toBeNull();
    expect(s.sun!.x / s.view.w).toBeGreaterThan(0.85);
    expect(s.sun!.y / s.view.h).toBeGreaterThan(0.2);
    expect(s.sun!.opacity).toBeGreaterThan(0.9);
  });
});
