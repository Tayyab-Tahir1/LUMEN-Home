import { describe, expect, it } from 'vitest';
import type { CityId, EnergyRecord } from '../../src/shared/contract';
import { CITIES } from '../../src/sim/cities';
import { buildHistory } from '../../src/sim/history';
import { energyCost, projectBill } from '../../src/sim/ledger';
import { local, localToUtc } from '../../src/sim/time';

const LONG = 120_000;
const CITY_LIST: CityId[] = ['tallinn', 'helsinki', 'valencia', 'lviv'];
/** Lumen may lose a rounding amount on a day where there is nothing to optimise (e.g. Lviv weekends). */
const TOL: Record<CityId, number> = { tallinn: 0.02, helsinki: 0.02, valencia: 0.02, lviv: 0.6 };

function checkRecord(r: EnergyRecord, city: CityId): void {
  expect(r.savings).toBeCloseTo(r.baselineBill - r.bill, 9);
  expect(r.bill).toBeLessThanOrEqual(r.baselineBill + TOL[city]);
  expect(r.selfSufficiency_pct).toBeGreaterThanOrEqual(0);
  expect(r.selfSufficiency_pct).toBeLessThanOrEqual(100);
  for (const k of ['pv_kWh', 'home_kWh', 'ev_kWh', 'import_kWh', 'export_kWh', 'fromPv_kWh', 'fromBattery_kWh', 'fromGrid_kWh', 'fromEv_kWh'] as const) {
    expect(r[k]).toBeGreaterThanOrEqual(0);
  }
  // Supply of home + EV: PV, battery, grid, car — within battery losses of demand.
  const supply = r.fromPv_kWh + r.fromBattery_kWh + r.fromGrid_kWh + r.fromEv_kWh;
  expect(Math.abs(supply - (r.home_kWh + r.ev_kWh))).toBeLessThan(0.02 * (r.home_kWh + r.ev_kWh) + 1e-6);
}

describe('history: 12 months, 30 days, 24 months of events', () => {
  for (const city of CITY_LIST) {
    it(`${city}: shapes, Lumen ≤ baseline bill, shares in range`, () => {
      const h = buildHistory(city, 'average', 1);
      expect(h.months).toHaveLength(12);
      expect(h.days).toHaveLength(30);
      expect(h.months[11]?.month).toBe('2026-08');
      expect(h.days[29]?.date).toBe('2026-09-22');
      for (const m of h.months) checkRecord(m, city);
      for (const d of h.days) checkRecord(d, city);
      const fixed = CITIES[city].household.tariff.fixed_perMonth;
      if (city === 'valencia') for (const m of h.months) expect(m.bill).toBeGreaterThanOrEqual(fixed - 1e-9);
      const pv = h.months.reduce((a, m) => a + m.pv_kWh, 0);
      const pvgis = CITIES[city].pvgis.reduce((a, b) => a + b, 0) * CITIES[city].household.pv_kWp;
      expect(Math.abs(pv / pvgis - 1)).toBeLessThan(0.1);
      expect(buildHistory(city, 'average', 1)).toBe(h);
    }, LONG);
  }

  it('events: newest first, closed, Lumen never worse than without it', () => {
    for (const city of CITY_LIST) {
      const ev = buildHistory(city, 'average', 1).events;
      expect(ev.length).toBeGreaterThan(0);
      for (let i = 0; i < ev.length; i++) {
        const e = ev[i];
        if (!e) continue;
        if (i > 0) expect(e.start_ms).toBeLessThanOrEqual(ev[i - 1]?.start_ms ?? Infinity);
        expect(e.live).toBe(false);
        expect(e.end_ms).toBeCloseTo(e.start_ms + e.duration_h * 3_600_000, 0);
        expect(e.unserved_kWh).toBeLessThanOrEqual(e.baselineUnserved_kWh + 0.02);
        expect(e.minSoc_pct).toBeGreaterThanOrEqual(5 - 1e-6);
        expect(e.start_ms).toBeLessThan(localToUtc('2026-09-23', 0, city));
      }
    }
  }, LONG);

  it('Valencia includes the 28 April 2025 Iberian blackout; Lviv has dozens of scheduled outages', () => {
    const vlc = buildHistory('valencia', 'average', 1).events;
    const iberian = vlc.find((e) => local(e.start_ms, 'valencia').date === '2025-04-28');
    expect(iberian?.cause).toBe('system');
    expect(iberian?.duration_h).toBeGreaterThan(9);
    expect(local(iberian?.start_ms ?? 0, 'valencia').hour).toBeCloseTo(12.55, 1);
    const lviv = buildHistory('lviv', 'average', 1).events;
    expect(lviv.filter((e) => e.cause === 'scheduled').length).toBeGreaterThanOrEqual(40);
    expect(lviv.some((e) => e.cause === 'emergency')).toBe(true);
  }, LONG);
});

describe('bill projection', () => {
  it('Valencia caps the export credit at the energy term; spot markets allow a negative energy cost', () => {
    expect(energyCost(10, 14, true)).toBe(0);
    expect(energyCost(10, 4, true)).toBe(6);
    expect(energyCost(10, 14, false)).toBe(-4);
  });

  it('projection = MTD + expected remaining days, band contains it', () => {
    const day = { date: '2026-09-01', importCost: 2, exportCredit: 0.5, baseImportCost: 3, baseExportCredit: 0.2, import_kWh: 10, export_kWh: 3 };
    const b = projectBill({
      month: '2026-09', dayOfMonth: 11, days: 30, fixed: 12, dayFrac: 0.5, capCredit: false,
      monthDays: Array.from({ length: 10 }, (_, i) => ({ ...day, date: `2026-09-${String(i + 1).padStart(2, '0')}` })),
      today: { ...day, importCost: 1, exportCredit: 0.25 }, trailing: [1.5, 1.4, 1.6, 1.5, 1.5, 1.3, 1.7],
      trailingBase: [2.8, 2.8, 2.8, 2.8, 2.8, 2.8, 2.8], seasonalDaily: 1.5, seasonalBaseDaily: 2.8,
    });
    expect(b.mtd).toBeCloseTo(10 * 1.5 + 0.75 + (12 * 10.5) / 30, 9);
    expect(b.projected).toBeCloseTo(b.mtd + 19.5 * 1.5 + (12 * 19.5) / 30, 6);
    expect(b.projectedLow).toBeLessThanOrEqual(b.projected);
    expect(b.projectedHigh).toBeGreaterThanOrEqual(b.projected);
    expect(b.savingsProjected).toBeGreaterThan(0);
  });
});
