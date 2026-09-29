import { describe, expect, it } from 'vitest';
import type { SimSnapshot } from '../../src/shared/contract';
import { CITIES } from '../../src/sim/cities';
import { createEngine, type Engine } from '../../src/sim/engine';
import { pvPower } from '../../src/sim/pv';
import { poaClear } from '../../src/sim/solar';
import { ANCHOR, HOUR_MS } from '../../src/sim/time';
import { at5, makeTruth, RAIN_CLEARNESS, skyFor, STEP_MS, type SkyMode } from '../../src/sim/weather';

const LONG = 120_000;

function dayPv(sky: Exclude<SkyMode, 'auto'>): number {
  const cfg = CITIES.tallinn;
  const truth = makeTruth(cfg, ANCHOR.average, { sky, snow: false, tMean: 12, tAmp: 4, seed: 7 });
  let e = 0;
  for (let t = truth.midnight_ms; t < truth.midnight_ms + 24 * HOUR_MS; t += STEP_MS) {
    const mid = t + STEP_MS / 2;
    const poa = poaClear(mid, cfg.household.lat, cfg.household.lon, cfg.tilt_deg) * at5(truth.k, truth.midnight_ms, mid);
    e += pvPower(cfg, poa, at5(truth.temp, truth.midnight_ms, mid), truth.snow) * (STEP_MS / HOUR_MS);
  }
  return e;
}

function runUntil(e: Engine, until_ms: number, each: (s: SimSnapshot) => void): void {
  for (let i = 0; i < 10_000 && e.snapshot().ts_ms < until_ms; i++) each(e.tick(250).snap);
}

describe('rain weather', () => {
  it('rain is a heavy-cloud sky between partly and overcast, at the documented clearness', () => {
    expect(RAIN_CLEARNESS).toBeGreaterThan(0.22);
    expect(RAIN_CLEARNESS).toBeLessThan(0.6);
    expect(skyFor('tallinn', 'average', 'rain')).toEqual({ sky: 'rain', snow: false });
    const truth = makeTruth(CITIES.tallinn, ANCHOR.average, { sky: 'rain', snow: false, tMean: 12, tAmp: 4, seed: 7 });
    expect(truth.weather).toBe('rain');
    expect(truth.c_day).toBeCloseTo(RAIN_CLEARNESS, 5);
  });

  it('a rain day yields less PV than clear and more than overcast', () => {
    const clear = dayPv('clear');
    const rain = dayPv('rain');
    const overcast = dayPv('overcast');
    expect(rain).toBeLessThan(clear * 0.5);
    expect(rain).toBeGreaterThan(overcast);
  });

  it('setWeather rain round-trips through the engine', () => {
    const e = createEngine({ city: 'tallinn', dayType: 'average', speed: 60, startLocalHour: 12 });
    expect(e.apply({ type: 'setWeather', weather: 'rain' }, 'console').ok).toBe(true);
    const s = e.snapshot();
    expect(s.weather).toBe('rain');
    expect(s.weatherOverride).toBe('rain');
    expect(s.env.snowOnPanels).toBe(false);
    expect(e.apply({ type: 'setWeather', weather: null }, 'console').ok).toBe(true);
    expect(e.snapshot().weatherOverride).toBeNull();
  }, LONG);
});

describe('env.snowOnPanels', () => {
  it('stays true inside a storm window while weather reads storm', () => {
    const e = createEngine({ city: 'tallinn', dayType: 'winter', speed: 300, startLocalHour: 11 });
    expect(e.apply({ type: 'setWeather', weather: 'snow' }, 'console').ok).toBe(true);
    expect(e.snapshot().env.snowOnPanels).toBe(true);
    expect(e.apply({ type: 'stormWarning', etaH: 0.25, outageH: null }, 'console').ok).toBe(true);
    const eta = e.snapshot().grid.storm?.eta_ms ?? 0;
    let inside = 0;
    runUntil(e, eta + HOUR_MS, (s) => {
      if (s.ts_ms < eta + 15 * 60_000) return; // the window opens on the first tick past the ETA
      inside += 1;
      expect(s.weather).toBe('storm');
      expect(s.env.snowOnPanels).toBe(true);
    });
    expect(inside).toBeGreaterThan(5);
  }, LONG);

  it('is false on a clear day and inside a storm without snow', () => {
    const e = createEngine({ city: 'tallinn', dayType: 'average', speed: 300, startLocalHour: 11 });
    expect(e.apply({ type: 'setWeather', weather: 'clear' }, 'console').ok).toBe(true);
    expect(e.snapshot().env.snowOnPanels).toBe(false);
    e.apply({ type: 'stormWarning', etaH: 0.25, outageH: null }, 'console');
    const eta = e.snapshot().grid.storm?.eta_ms ?? 0;
    runUntil(e, eta + 0.5 * HOUR_MS, (s) => {
      expect(s.env.snowOnPanels).toBe(false);
    });
    expect(e.snapshot().weather).toBe('storm');
  }, LONG);
});
