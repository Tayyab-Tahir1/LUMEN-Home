import { describe, expect, it } from 'vitest';
import type { Weather } from '../../../src/shared/contract';
import { INK_DARK, INK_LIGHT, SKY, luminance, skyFor } from '../../../src/web/app/brand/sky';

const WEATHERS: Weather[] = ['clear', 'partly', 'overcast', 'rain', 'snow', 'storm'];
const contrast = (a: string, b: string): number => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};

describe('skyFor weather tints', () => {
  it('clear keeps the brand phase colours', () => {
    expect(skyFor(30, 12, false, 'clear')).toMatchObject({ phase: 'day', top: SKY.day.top, bottom: SKY.day.bottom });
    expect(skyFor(-20, 23, false, 'clear')).toMatchObject({ phase: 'night', top: SKY.night.top, bottom: SKY.night.bottom });
    expect(skyFor(30, 12, false)).toEqual(skyFor(30, 12, false, 'clear'));
  });

  it('every weather tints the day sky, darker as the cloud deck thickens', () => {
    const day = Object.fromEntries(WEATHERS.map((w) => [w, luminance(skyFor(30, 12, false, w).top)])) as Record<Weather, number>;
    for (const w of WEATHERS.filter((x) => x !== 'clear')) expect(skyFor(30, 12, false, w).top).not.toBe(SKY.day.top);
    expect(day.storm).toBeLessThan(day.rain);
    expect(day.rain).toBeLessThan(day.overcast);
    expect(day.overcast).toBeLessThan(day.partly);
    expect(day.partly).toBeLessThan(day.clear);
    expect(day.snow).toBeGreaterThan(day.overcast);
  });

  it('every weather tints the night sky too, storm the darkest', () => {
    for (const w of WEATHERS.filter((x) => x !== 'clear')) expect(skyFor(-20, 23, false, w).top).not.toBe(SKY.night.top);
    const storm = luminance(skyFor(-20, 23, false, 'storm').top);
    for (const w of WEATHERS) expect(storm).toBeLessThanOrEqual(luminance(skyFor(-20, 23, false, w).top));
  });

  it('the ink keeps ≥ 4.5:1 on both gradient stops for 6 weathers × day/night', () => {
    for (const w of WEATHERS) {
      for (const [elev, hour] of [[30, 12], [-20, 22]] as const) {
        const s = skyFor(elev, hour, false, w);
        expect(contrast(s.ink, s.top), `${w} ${hour}h top`).toBeGreaterThanOrEqual(4.5);
        expect(contrast(s.ink, s.bottom), `${w} ${hour}h bottom`).toBeGreaterThanOrEqual(4.5);
      }
    }
    // Twilight: the blends between night, dawn/dusk and day are where mid-greys hide.
    for (const w of WEATHERS) {
      for (const hour of [7, 18]) {
        for (const elev of [-6, -3, 0, 3, 6]) {
          const s = skyFor(elev, hour, false, w);
          expect(contrast(s.ink, s.top), `${w} ${hour}h ${elev}° top`).toBeGreaterThanOrEqual(4.5);
          expect(contrast(s.ink, s.bottom), `${w} ${hour}h ${elev}° bottom`).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
    expect(skyFor(30, 12, false, 'storm').ink).toBe(INK_LIGHT);
    expect(skyFor(30, 12, false, 'rain').ink).toBe(INK_DARK);
  });

  it('an outage keeps the real time-of-day and weather sky', () => {
    for (const w of WEATHERS) {
      for (const [elev, hour] of [[30, 12], [2, 18], [-20, 22]] as const) {
        expect(skyFor(elev, hour, true, w), `${w} ${hour}h`).toEqual(skyFor(elev, hour, false, w));
      }
    }
    const noon = skyFor(30, 12, true, 'clear');
    expect(noon.phase).toBe('day');
    expect(luminance(noon.top)).toBeGreaterThan(0.6);
  });

  it('the ink keeps ≥ 4.5:1 with the grid up and down, in every weather and phase', () => {
    for (const island of [false, true]) {
      for (const w of WEATHERS) {
        for (const [elev, hour] of [[30, 12], [3, 7], [0, 18], [-4, 18], [-20, 22]] as const) {
          const s = skyFor(elev, hour, island, w);
          const tag = `${island ? 'island' : 'grid'} ${w} ${hour}h ${elev}°`;
          expect(contrast(s.ink, s.top), `${tag} top`).toBeGreaterThanOrEqual(4.5);
          expect(contrast(s.ink, s.bottom), `${tag} bottom`).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
  });
});
