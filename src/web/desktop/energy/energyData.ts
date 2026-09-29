// Pure helpers for the Energy page: range sums, chart rows and the stacked-supply geometry inputs.
import type { DayRecord, EnergyRecord, MonthRecord, Source } from '../../../shared/contract';
import { dayLabel, monthLabel } from '../lib/time';

export type EnergyRange = '30d' | '12m';

export interface RangeSummary {
  pv_kWh: number;
  import_kWh: number;
  export_kWh: number;
  savings: number;
  /** Home + car consumption over the range. */
  use_kWh: number;
  /** Energy-weighted self-sufficiency: Σ(pct × use) / Σ use. */
  selfSufficiency_pct: number;
  outage_h: number;
  count: number;
}

const fin = (v: number): number => (Number.isFinite(v) ? v : 0);
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

export function summarizeRange(records: readonly EnergyRecord[]): RangeSummary {
  let pv = 0;
  let imp = 0;
  let exp = 0;
  let savings = 0;
  let use = 0;
  let covered = 0;
  let outage = 0;
  for (const r of records) {
    const need = Math.max(0, fin(r.home_kWh) + fin(r.ev_kWh));
    pv += fin(r.pv_kWh);
    imp += fin(r.import_kWh);
    exp += fin(r.export_kWh);
    savings += fin(r.savings);
    use += need;
    covered += (need * clamp(fin(r.selfSufficiency_pct), 0, 100)) / 100;
    outage += Math.max(0, fin(r.outage_h));
  }
  return {
    pv_kWh: pv,
    import_kWh: imp,
    export_kWh: exp,
    savings,
    use_kWh: use,
    selfSufficiency_pct: use > 0 ? (covered / use) * 100 : 0,
    outage_h: outage,
    count: records.length,
  };
}

/** One column of the supply chart (a day or a month). */
export interface SupplyRow {
  key: string;
  /** Short x-axis label ("24 Aug", "Sep"). */
  label: string;
  /** Whether the label is printed on the axis. */
  tick: boolean;
  /** Second axis line (the year under Sep and Jan), or ''. */
  sub: string;
  /** Tooltip heading ("Mon 24 Aug", "September 2025"). */
  title: string;
  supply: Record<Source, number>;
  export_kWh: number;
  use_kWh: number;
  ss_pct: number;
  outage_h: number;
  savings: number;
}

/** Stack order bottom → top. */
export const STACK_ORDER: readonly Source[] = ['pv', 'battery', 'ev', 'grid'];

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const MONTHS_FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October',
  'November', 'December'] as const;

function baseRow(r: EnergyRecord): Omit<SupplyRow, 'key' | 'label' | 'tick' | 'sub' | 'title'> {
  const pos = (v: number): number => Math.max(0, fin(v));
  return {
    supply: { pv: pos(r.fromPv_kWh), battery: pos(r.fromBattery_kWh), ev: pos(r.fromEv_kWh), grid: pos(r.fromGrid_kWh) },
    export_kWh: pos(r.export_kWh),
    use_kWh: pos(r.home_kWh) + pos(r.ev_kWh),
    ss_pct: clamp(fin(r.selfSufficiency_pct), 0, 100),
    outage_h: pos(r.outage_h),
    savings: fin(r.savings),
  };
}

function weekdayOf(date: string): number {
  return new Date(`${date}T12:00:00Z`).getUTCDay();
}

/** Days: axis labels on Mondays (weekly rhythm), tooltip titles with the weekday. */
export function dayRows(days: readonly DayRecord[]): SupplyRow[] {
  return days.map((d) => {
    const wd = weekdayOf(d.date);
    const label = dayLabel(d.date);
    return { ...baseRow(d), key: d.date, label, tick: wd === 1, sub: '', title: `${WEEKDAYS[wd] ?? ''} ${label}` };
  });
}

/** "September 2025" for "2025-09". */
export function monthTitle(month: string): string {
  const [y, m] = month.split('-');
  return `${MONTHS_FULL[Number(m) - 1] ?? month} ${y ?? ''}`.trim();
}

/** Months: every month labelled; the year sits under the first month and under January. */
export function monthRows(months: readonly MonthRecord[]): SupplyRow[] {
  return months.map((m, i) => {
    const [y, mm] = m.month.split('-');
    const sub = i === 0 || mm === '01' ? (y ?? '') : '';
    return { ...baseRow(m), key: m.month, label: monthLabel(m.month), tick: true, sub, title: monthTitle(m.month) };
  });
}

/** "24 Aug – 22 Sep" or "Sep 2025 – Aug 2026". */
export function rangeCaption(range: EnergyRange, rows: readonly SupplyRow[]): string {
  const first = rows[0];
  const last = rows[rows.length - 1];
  if (!first || !last) return '';
  if (range === '30d') return `${first.label} – ${last.label}`;
  const year = (k: string): string => k.slice(0, 4);
  return `${first.label} ${year(first.key)} – ${last.label} ${year(last.key)}`;
}

export interface StackSegment {
  source: Source;
  from: number;
  to: number;
}

/** Non-zero supply segments of a column, bottom → top, as cumulative kWh. */
export function stackSegments(row: SupplyRow): StackSegment[] {
  const out: StackSegment[] = [];
  let at = 0;
  for (const s of STACK_ORDER) {
    const v = row.supply[s];
    if (v <= 0) continue;
    out.push({ source: s, from: at, to: at + v });
    at += v;
  }
  return out;
}

/** y extent in kWh: supply above zero, export below; never collapses to an empty range. */
export function supplyExtent(rows: readonly SupplyRow[]): [number, number] {
  let top = 0;
  let bottom = 0;
  for (const r of rows) {
    top = Math.max(top, STACK_ORDER.reduce((a, s) => a + r.supply[s], 0));
    bottom = Math.max(bottom, r.export_kWh);
  }
  return [bottom > 0 ? -bottom : 0, Math.max(top, 1)];
}
