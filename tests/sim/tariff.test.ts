import { describe, expect, it } from 'vitest';
import { CITIES } from '../../src/sim/cities';
import { knownUntil, prices } from '../../src/sim/tariff';
import { local, localToUtc } from '../../src/sim/time';
import { makeTruth } from '../../src/sim/weather';

const truthOf = (city: keyof typeof CITIES, date: string) =>
  makeTruth(CITIES[city], date, { sky: 'auto', snow: false, tMean: 10, tAmp: 4, seed: 5 });

function at(city: keyof typeof CITIES, date: string, hour: number, spike = null as null | { start_ms: number; end_ms: number; mult: number }) {
  const ts = localToUtc(date, hour, city);
  return prices(CITIES[city], local(ts, city), truthOf(city, date), ts, spike);
}

describe('tariffs (SPEC §3.3)', () => {
  it('Tallinn: VAT and network on import only; export = spot − 0.003', () => {
    const p = at('tallinn', '2026-09-23', 12);
    expect(p.imp).toBeCloseTo((p.energy + 0.004 + 0.06 + 0.016) * 1.24, 9);
    expect(p.exp).toBeCloseTo(p.energy - 0.003, 9);
    const night = at('tallinn', '2026-09-23', 23);
    expect(night.imp).toBeCloseTo((night.energy + 0.004 + 0.035 + 0.016) * 1.24, 9);
    expect(p.period).toBe('spot');
  });

  it('Helsinki summer midday spot can go negative → export price < 0', () => {
    let negatives = 0;
    for (let d = 1; d <= 30; d++) {
      const date = `2026-06-${String(d).padStart(2, '0')}`;
      for (let h = 11; h < 15; h += 0.25) if (at('helsinki', date, h).exp < 0) negatives++;
    }
    expect(negatives).toBeGreaterThan(0);
  });

  it('Valencia PVPC periods and fuse limits', () => {
    expect(at('valencia', '2026-09-23', 11).period).toBe('P1');
    expect(at('valencia', '2026-09-23', 9).period).toBe('P2');
    expect(at('valencia', '2026-09-23', 3).period).toBe('P3');
    expect(at('valencia', '2026-09-26', 19).period).toBe('P3'); // Saturday
    expect(at('valencia', '2026-09-23', 3).importLimit_kW).toBe(9.2);
    expect(at('valencia', '2026-09-23', 19).importLimit_kW).toBe(5.75);
    expect(at('valencia', '2026-09-23', 19).exp).toBe(0.05);
  });

  it('Lviv two-zone tariff in UAH, no export compensation', () => {
    expect(at('lviv', '2026-09-23', 12).imp).toBe(4.32);
    expect(at('lviv', '2026-09-23', 23.5).imp).toBe(2.16);
    expect(at('lviv', '2026-09-23', 6.5).imp).toBe(2.16);
    expect(at('lviv', '2026-09-23', 12).exp).toBe(0);
  });

  it('a spike multiplies the energy component only', () => {
    const ts = localToUtc('2026-09-23', 18, 'tallinn');
    const spike = { start_ms: ts - 1, end_ms: ts + 3_600_000, mult: 3 };
    const base = at('tallinn', '2026-09-23', 18);
    const hot = at('tallinn', '2026-09-23', 18, spike);
    expect(hot.energy).toBeCloseTo(base.energy * 3, 9);
    expect(hot.imp - base.imp).toBeCloseTo(base.energy * 2 * 1.24, 9);
  });

  it('price publication horizon: Nord Pool 13:45, PVPC 20:15, fixed tariffs always', () => {
    const before = localToUtc('2026-09-23', 12, 'tallinn');
    const after = localToUtc('2026-09-23', 14, 'tallinn');
    expect(knownUntil(CITIES.tallinn, local(before, 'tallinn'), before)).toBe(localToUtc('2026-09-24', 0, 'tallinn'));
    expect(knownUntil(CITIES.tallinn, local(after, 'tallinn'), after)).toBe(localToUtc('2026-09-25', 0, 'tallinn'));
    const v = localToUtc('2026-09-23', 21, 'valencia');
    expect(knownUntil(CITIES.valencia, local(v, 'valencia'), v)).toBe(localToUtc('2026-09-25', 0, 'valencia'));
  });
});
