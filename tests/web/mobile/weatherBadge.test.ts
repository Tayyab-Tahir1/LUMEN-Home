import { describe, expect, it } from 'vitest';
import { mockSnapshot } from '../../../src/shared/fixtures';
import { weatherBadge } from '../../../src/web/mobile/home/weatherBadge';

const snap = mockSnapshot();
const at = (weather: typeof snap.weather, sunElev_deg: number, ambient_C = 10.4) => ({
  ...snap,
  weather,
  env: { ...snap.env, sunElev_deg, ambient_C },
});

describe('weatherBadge', () => {
  it('names the sky and rounds the outdoor temperature', () => {
    expect(weatherBadge(at('clear', 30))).toEqual({ kind: 'sun', label: 'Clear', temp: '10°' });
    expect(weatherBadge(at('partly', 30)).kind).toBe('partly');
    expect(weatherBadge(at('overcast', 30)).kind).toBe('cloud');
    expect(weatherBadge(at('rain', 30)).label).toBe('Rain');
    expect(weatherBadge(at('snow', 30)).label).toBe('Snow');
    expect(weatherBadge(at('storm', 30)).kind).toBe('storm');
  });

  it('shows the moon on a clear or partly cloudy night', () => {
    expect(weatherBadge(at('clear', -10))).toMatchObject({ kind: 'moon', label: 'Clear night' });
    expect(weatherBadge(at('partly', -10)).kind).toBe('moon');
    expect(weatherBadge(at('rain', -10)).kind).toBe('rain');
  });

  it('uses a real minus sign below zero and never shows "-0°"', () => {
    expect(weatherBadge(at('snow', 5, -7.6)).temp).toBe('−8°');
    expect(weatherBadge(at('snow', 5, -0.3)).temp).toBe('0°');
  });
});
