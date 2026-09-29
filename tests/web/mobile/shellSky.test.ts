import { describe, expect, it } from 'vitest';
import { mockSnapshot } from '../../../src/shared/fixtures';
import { INK_DARK, skyFor } from '../../../src/web/app/brand/sky';
import { shellSky } from '../../../src/web/mobile/shell/shellSky';

const snap = mockSnapshot();
const outage = (sunElev_deg: number, weather = snap.weather) => ({
  ...snap,
  weather,
  env: { ...snap.env, sunElev_deg },
  grid: { ...snap.grid, up: false },
});

describe('shellSky', () => {
  it('keeps the real daylight sky and dark ink during a daytime outage', () => {
    const sky = shellSky(outage(35, 'clear'));
    expect(sky.phase).toBe('day');
    expect(sky).toEqual(skyFor(35, snap.localHour, false, 'clear'));
    expect(sky.ink).toBe(INK_DARK);
  });

  it('follows the weather tint during an outage, not the island navy', () => {
    const sky = shellSky(outage(35, 'rain'));
    expect(sky.phase).not.toBe('island');
    expect(sky).toEqual(skyFor(35, snap.localHour, false, 'rain'));
  });

  it('turns to the night sky only when the sun has set', () => {
    const sky = shellSky(outage(-15, 'clear'));
    expect(sky.phase).toBe('night');
    expect(sky.ink).not.toBe(INK_DARK);
  });
});
