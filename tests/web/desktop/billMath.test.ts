import { describe, expect, it } from 'vitest';
import type { Bill } from '../../../src/shared/contract';
import { fixtureBill, fixtureMonths } from '../../../src/shared/fixtureHistory';
import { billBreakdown, bulletDomain, dayStrip, historyTotals, monthName } from '../../../src/web/desktop/bill/billMath';
import { historyLayout } from '../../../src/web/desktop/bill/historyLayout';

describe('bill breakdown', () => {
  it('splits the month to date into energy bought, prorated fixed fees and export credit', () => {
    const bill = fixtureBill(); // mtd 31.6, fixed 12, day 23 of 30, export credit 26.1, 262 kWh imported
    const b = billBreakdown(bill);
    expect(b.fixed).toBeCloseTo(9.2, 9);
    expect(b.energy).toBeCloseTo(31.6 - 9.2 + 26.1, 9);
    expect(b.energy + b.fixed - b.exportCredit).toBeCloseTo(bill.mtd, 9);
    expect(b.avgImportPrice).toBeCloseTo(48.5 / 262, 9);
    expect(b.savedSoFar).toBeCloseTo(49.8 - 31.6, 9);
  });

  it('has no average price when almost nothing was imported, and survives a zero-day month', () => {
    const bill: Bill = { ...fixtureBill(), import_kWh: 0.2, days: 0 };
    const b = billBreakdown(bill);
    expect(b.avgImportPrice).toBeNull();
    expect(Number.isFinite(b.fixed)).toBe(true);
  });

  it('names the month', () => {
    expect(monthName('2026-09')).toBe('September');
    expect(monthName('2026-01')).toBe('January');
  });
});

describe('bullet axis', () => {
  it('runs from zero to the larger of the baseline and the high projection, plus 8 %', () => {
    const [lo, hi] = bulletDomain(fixtureBill()); // baseline 65.3 > high 45.4
    expect(lo).toBe(0);
    expect(hi).toBeCloseTo(65.3 * 1.08, 9);
    const [, hi2] = bulletDomain({ ...fixtureBill(), baselineProjected: 30, projectedHigh: 50 });
    expect(hi2).toBeCloseTo(54, 9);
  });

  it('extends below zero when the month is a net credit', () => {
    const [lo] = bulletDomain({ ...fixtureBill(), mtd: -10, projected: -12, projectedLow: -15, projectedHigh: -8 });
    expect(lo).toBeCloseTo(-15 * 1.08, 9);
  });
});

describe('12-month history', () => {
  it('totals bills, baselines and savings', () => {
    const months = fixtureMonths();
    const t = historyTotals(months);
    expect(t.saved).toBeCloseTo(months.reduce((a, m) => a + m.savings, 0), 9);
    expect(t.baseline - t.billed).toBeCloseTo(t.saved, 6);
  });

  it('rounds negative bills at the bottom and keeps one column per month', () => {
    const months = fixtureMonths().map((m, i) => (i === 10 ? { ...m, bill: -20, baselineBill: 5 } : m));
    const g = historyLayout(months, 900);
    expect(g.columns).toHaveLength(12);
    expect(g.columns[0]!.sub).toBe('2025');
    expect(g.columns.filter((c) => c.sub).map((c) => c.sub)).toEqual(['2025', '2026']);
    expect(g.yTicks.some((t) => t.value < 0)).toBe(true);
    expect(g.columns[10]!.baseY).toBeLessThan(g.zeroY); // baseline above zero, bill below
    expect(g.indexAt(g.columns[4]!.cx)).toBe(4);
  });
});

describe('day strip', () => {
  it('marks finished days, today and the days ahead', () => {
    const s = dayStrip(23, 30);
    expect(s).toHaveLength(30);
    expect(s.filter((d) => d === 'done')).toHaveLength(22);
    expect(s[22]).toBe('today');
    expect(s.filter((d) => d === 'ahead')).toHaveLength(7);
  });
});
