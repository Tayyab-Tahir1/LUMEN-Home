import { describe, expect, it } from 'vitest';
import { dniClear, poaClear, sunElev, sunTimes } from '../../src/sim/solar';
import { localToUtc } from '../../src/sim/time';

function maxElevation(date: string, lat: number, lon: number): { elev: number; ts: number } {
  const start = Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10)));
  let best = { elev: -90, ts: start };
  for (let t = start; t < start + 86_400_000; t += 30_000) {
    const e = sunElev(t, lat, lon);
    if (e > best.elev) best = { elev: e, ts: t };
  }
  return best;
}

describe('solar geometry (SPEC §5 #7)', () => {
  it('Helsinki 15 Dec noon elevation ≈ 6.4° ± 0.3', () => {
    expect(Math.abs(maxElevation('2025-12-15', 60.24, 24.95).elev - 6.4)).toBeLessThanOrEqual(0.3);
  });

  it('Tallinn 17 Jun sunrise is 04:0x EEST ± 10 min', () => {
    const { sunrise_ms } = sunTimes(localToUtc('2026-06-17', 0, 'tallinn'), 59.39, 24.68);
    const target = localToUtc('2026-06-17', 4 + 5 / 60, 'tallinn');
    expect(Math.abs(sunrise_ms - target)).toBeLessThanOrEqual(10 * 60_000);
  });

  it('Valencia solar noon ≈ 14:0x CEST', () => {
    const { ts } = maxElevation('2026-06-17', 39.57, -0.53);
    const lo = localToUtc('2026-06-17', 14, 'valencia');
    expect(ts).toBeGreaterThanOrEqual(lo - 5 * 60_000);
    expect(ts).toBeLessThanOrEqual(lo + 12 * 60_000);
  });

  it('clear-sky irradiance is physical', () => {
    expect(dniClear(-1)).toBe(0);
    expect(dniClear(90)).toBeGreaterThan(0.9);
    expect(dniClear(90)).toBeLessThan(1.0);
    const noon = localToUtc('2026-06-17', 13.3, 'tallinn');
    const poa = poaClear(noon, 59.39, 24.68, 35);
    expect(poa).toBeGreaterThan(0.85);
    expect(poa).toBeLessThan(1.1);
    expect(poaClear(localToUtc('2026-06-17', 1, 'tallinn'), 59.39, 24.68, 35)).toBe(0);
  });
});
