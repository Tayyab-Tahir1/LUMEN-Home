import { describe, expect, it } from 'vitest';
import type { CityId } from '../../src/shared/contract';
import { CITIES, CITY_IDS } from '../../src/sim/cities';
import { monthCalibration, pvPower } from '../../src/sim/pv';
import { calibratedDayClearness, makeTruth, at5, STEP_MS } from '../../src/sim/weather';
import { ANCHOR, daysInMonth, dateStr, HOUR_MS } from '../../src/sim/time';
import { poaClear } from '../../src/sim/solar';

function dayEnergy(city: CityId, date: string, truth: ReturnType<typeof makeTruth>): number {
  const cfg = CITIES[city];
  let e = 0;
  const step = STEP_MS;
  for (let t = truth.midnight_ms; t < truth.midnight_ms + 24 * HOUR_MS; t += step) {
    const mid = t + step / 2;
    const poa = poaClear(mid, cfg.household.lat, cfg.household.lon, cfg.tilt_deg) * at5(truth.k, truth.midnight_ms, mid);
    e += pvPower(cfg, poa, at5(truth.temp, truth.midnight_ms, mid), truth.snow) * (step / HOUR_MS);
  }
  expect(date).toBe(truth.date);
  return e;
}

describe('PV calibration (SPEC §5 #7)', () => {
  it('annual clear-sky potential exceeds PVGIS in every month for Nordic sites', () => {
    for (const id of ['tallinn', 'helsinki', 'lviv'] as const) {
      for (const c of monthCalibration(CITIES[id])) expect(c.raw).toBeLessThan(0.97);
    }
  });

  it('never exceeds kWp or inverter rating', () => {
    for (const id of CITY_IDS) {
      const cfg = CITIES[id];
      const p = pvPower(cfg, 1.1, -20, false);
      expect(p).toBeLessThanOrEqual(Math.min(cfg.household.inverter_kW, cfg.household.pv_kWp * 1.1));
    }
  });

  it('average day reproduces the PVGIS daily mean ± 3 %', () => {
    for (const id of CITY_IDS) {
      const cfg = CITIES[id];
      const { mean, amp } = cfg.dayTemp.average;
      const date = ANCHOR.average;
      const c = calibratedDayClearness(cfg, date, mean, amp);
      const truth = makeTruth(cfg, date, { sky: 'auto', snow: false, tMean: mean, tAmp: amp, cDay: c, seed: 1 });
      const target = ((cfg.pvgis[8] ?? 0) * cfg.household.pv_kWp) / 30;
      expect(Math.abs(dayEnergy(id, date, truth) / target - 1)).toBeLessThan(0.03);
    }
  });

  it('monthly PV over 20 seeded years is within ± 5 % of PVGIS × kWp', { timeout: 60_000 }, () => {
    for (const id of CITY_IDS) {
      const cfg = CITIES[id];
      const sums = new Float64Array(12);
      for (let seed = 1; seed <= 20; seed++) {
        const y = 2025;
        for (let m = 1; m <= 12; m++) {
          for (let d = 1; d <= daysInMonth(y, m); d++) {
            const date = dateStr(y, m, d);
            const t = cfg.tempMonthly[m - 1] ?? 0;
            const truth = makeTruth(cfg, date, { sky: 'auto', snow: false, tMean: t, tAmp: cfg.tempAmp, seed });
            sums[m - 1] = (sums[m - 1] ?? 0) + dayEnergy(id, date, truth) / 20;
          }
        }
      }
      for (let m = 0; m < 12; m++) {
        const target = (cfg.pvgis[m] ?? 0) * cfg.household.pv_kWp;
        expect(Math.abs((sums[m] ?? 0) / target - 1), `${id} month ${m + 1}`).toBeLessThan(0.05);
      }
    }
  });
});
