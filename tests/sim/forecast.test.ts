import { describe, expect, it } from 'vitest';
import type { CityId } from '../../src/shared/contract';
import { buildForecast, F_POINTS } from '../../src/sim/forecast';
import { buildHorizon } from '../../src/sim/horizon';
import { createLoadState } from '../../src/sim/load';
import { addDays, localToUtc } from '../../src/sim/time';
import { World } from '../../src/sim/world';

const LONG = 60_000;

function issue(city: CityId, date: string, hour: number, knownUntil: number | null = null) {
  const w = new World(city, 'average', 11);
  const t0 = localToUtc(date, hour, city);
  const st = createLoadState(w.cfg, w.specs, w.cfg.dayTemp.average.mean, date);
  const h = buildHorizon(w, st, {}, t0, 36);
  const vat = w.cfg.tariff.kind === 'spot' ? w.cfg.tariff.vat : 1;
  return buildForecast(w.cfg, 11, h, knownUntil ?? t0, vat);
}

describe('forecasts (P10/P50/P90)', () => {
  it('P10 ≤ P50 ≤ P90, 144 × 15-min points, prices exact until publication', () => {
    const t0 = localToUtc('2026-09-23', 14, 'tallinn');
    const known = localToUtc('2026-09-25', 0, 'tallinn');
    const f = issue('tallinn', '2026-09-23', 14, known);
    for (const s of [f.forecast.pv_kW, f.forecast.load_kW, f.forecast.price]) {
      expect(s.p50).toHaveLength(F_POINTS);
      expect(s.step_min).toBe(15);
      expect(s.t0_ms).toBe(t0);
      s.p50.forEach((m, i) => {
        expect(s.p10[i] ?? 0).toBeLessThanOrEqual(m + 1e-12);
        expect(s.p90[i] ?? 0).toBeGreaterThanOrEqual(m - 1e-12);
      });
    }
    const knownPts = (known - t0) / 900_000;
    for (let j = 0; j < knownPts; j++) {
      expect(f.forecast.price.p50[j]).toBe(f.impTruth15[j]);
      expect(f.forecast.price.p90[j]).toBe(f.forecast.price.p10[j]);
    }
    expect((f.forecast.price.p90[knownPts + 4] ?? 0) - (f.forecast.price.p10[knownPts + 4] ?? 0)).toBeGreaterThan(0);
    const night = f.forecast.pv_kW.p90.slice(4 * 8, 4 * 12);
    expect(Math.max(...night)).toBe(0);
  });

  it('P10–P90 covers the truth 65–95 % of the time over many issues (PV daylight, load)', () => {
    let pvIn = 0;
    let pvN = 0;
    let ldIn = 0;
    let ldN = 0;
    for (const city of ['tallinn', 'valencia', 'lviv'] as const) {
      for (let d = 0; d < 8; d++) {
        const date = addDays('2026-04-02', d * 23);
        for (const hour of [0, 9, 15]) {
          const f = issue(city, date, hour);
          const pv = f.forecast.pv_kW;
          const ld = f.forecast.load_kW;
          for (let j = 0; j < F_POINTS; j++) {
            const tr = f.pvTruth15[j] ?? 0;
            if (tr > 0.1) {
              pvN++;
              if (tr >= (pv.p10[j] ?? 0) - 1e-9 && tr <= (pv.p90[j] ?? 0) + 1e-9) pvIn++;
            }
            const tl = f.loadTruth15[j] ?? 0;
            ldN++;
            if (tl >= (ld.p10[j] ?? 0) - 1e-9 && tl <= (ld.p90[j] ?? 0) + 1e-9) ldIn++;
          }
        }
      }
    }
    expect(pvN).toBeGreaterThan(1000);
    expect(pvIn / pvN).toBeGreaterThan(0.65);
    expect(pvIn / pvN).toBeLessThan(0.95);
    expect(ldIn / ldN).toBeGreaterThan(0.65);
    expect(ldIn / ldN).toBeLessThan(0.95);
  }, LONG);

  it('the band widens with lead time and successive issues converge on the same target', () => {
    const early = issue('valencia', '2026-06-16', 12);
    const late = issue('valencia', '2026-06-17', 6);
    const width = (f: typeof early, j: number): number => (f.forecast.pv_kW.p90[j] ?? 0) - (f.forecast.pv_kW.p10[j] ?? 0);
    // Target 2026-06-17 12:00 local: lead 24 h in the early issue, 6 h in the late one.
    expect(width(early, 96)).toBeGreaterThan(width(late, 24));
    expect(early.pvTruth15[96]).toBeCloseTo(late.pvTruth15[24] ?? 0, 9);
  });
});
