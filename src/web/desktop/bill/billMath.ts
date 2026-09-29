// Pure bill arithmetic for the Bill page: month-to-date breakdown, the bullet-chart axis and 12-month totals.
import type { Bill, MonthRecord } from '../../../shared/contract';

const fin = (v: number): number => (Number.isFinite(v) ? v : 0);

const MONTHS_FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October',
  'November', 'December'] as const;

/** "September" for "2026-09". */
export function monthName(month: string): string {
  const m = Number(month.split('-')[1]);
  return MONTHS_FULL[m - 1] ?? month;
}

export interface BillBreakdown {
  /** What the imported energy cost so far (energy + network charges). */
  energy: number;
  /** Fixed monthly fees prorated to today. */
  fixed: number;
  /** Credit for exported energy, as a positive amount (shown negative). */
  exportCredit: number;
  /** energy + fixed − exportCredit. */
  mtd: number;
  /** Average price paid per imported kWh, or null when almost nothing was imported. */
  avgImportPrice: number | null;
  /** Month to date without Lumen, and the difference. */
  baselineMtd: number;
  savedSoFar: number;
}

/** Energy bought = mtd − fixed·dayOfMonth/days + exportCredit, so the three lines add up to the month to date. */
export function billBreakdown(b: Bill): BillBreakdown {
  const days = fin(b.days) > 0 ? b.days : 30;
  const fixed = (fin(b.fixed) * Math.max(0, fin(b.dayOfMonth))) / days;
  const exportCredit = fin(b.exportCredit);
  const mtd = fin(b.mtd);
  const energy = mtd - fixed + exportCredit;
  const imported = fin(b.import_kWh);
  return {
    energy,
    fixed,
    exportCredit,
    mtd,
    avgImportPrice: imported >= 1 ? energy / imported : null,
    baselineMtd: fin(b.baselineMtd),
    savedSoFar: fin(b.baselineMtd) - mtd,
  };
}

/** Value axis of the bullet chart: always includes zero, then 8 % headroom past the largest value. */
export function bulletDomain(b: Bill): [number, number] {
  const values = [b.mtd, b.projected, b.projectedLow, b.projectedHigh, b.baselineProjected].map(fin);
  const hi = Math.max(0, ...values);
  const lo = Math.min(0, ...values);
  const top = Math.max(fin(b.baselineProjected), fin(b.projectedHigh), hi) * 1.08;
  return [lo < 0 ? lo * 1.08 : 0, top > 0 ? top : 1];
}

export interface HistoryTotals {
  billed: number;
  baseline: number;
  saved: number;
  import_kWh: number;
  export_kWh: number;
}

export function historyTotals(months: readonly MonthRecord[]): HistoryTotals {
  return months.reduce<HistoryTotals>(
    (a, m) => ({
      billed: a.billed + fin(m.bill),
      baseline: a.baseline + fin(m.baselineBill),
      saved: a.saved + fin(m.savings),
      import_kWh: a.import_kWh + fin(m.import_kWh),
      export_kWh: a.export_kWh + fin(m.export_kWh),
    }),
    { billed: 0, baseline: 0, saved: 0, import_kWh: 0, export_kWh: 0 },
  );
}

/** Days of the month as done / today / ahead, for the "Day 23 of 30" strip. */
export function dayStrip(dayOfMonth: number, days: number): Array<'done' | 'today' | 'ahead'> {
  const n = Math.max(1, Math.round(fin(days)));
  const today = Math.min(n, Math.max(1, Math.round(fin(dayOfMonth))));
  return Array.from({ length: n }, (_, i) => (i + 1 < today ? 'done' : i + 1 === today ? 'today' : 'ahead'));
}
