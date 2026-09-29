// Energy/money accounting: per-substep accumulation (kWh, cost) and the monthly bill projection (SPEC §3.7).
import type { Bill, DayTotals, EnergyRecord } from '../shared/contract';
import {
  O_BATT_IN, O_BATT_OUT, O_CURT, O_EV_IN, O_EV_OUT, O_EXPORT, O_IMPORT, O_SERVED, O_UNSERVED,
} from './flows';

export interface Acc {
  pv: number;
  pvExport: number;
  curtailed: number;
  home: number;
  ev: number;
  import: number;
  export: number;
  battIn: number;
  battOut: number;
  v2h: number;
  unserved: number;
  importCost: number;
  exportCredit: number;
  fromPv: number;
  fromBatt: number;
  fromGrid: number;
  fromEv: number;
  outage_h: number;
}

export function newAcc(): Acc {
  return { pv: 0, pvExport: 0, curtailed: 0, home: 0, ev: 0, import: 0, export: 0, battIn: 0, battOut: 0, v2h: 0, unserved: 0,
    importCost: 0, exportCredit: 0, fromPv: 0, fromBatt: 0, fromGrid: 0, fromEv: 0, outage_h: 0 };
}

export function addAcc(a: Acc, b: Acc, w = 1): void {
  for (const k of Object.keys(a) as Array<keyof Acc>) a[k] += b[k] * w;
}

/** Integrate one dispatch result over dt (energy = kW × h, cost = price × kWh). */
export function accumulate(a: Acc, o: Float64Array, imp: number, exp: number, dt_h: number, gridUp: boolean): void {
  const f = (i: number): number => o[i] ?? 0;
  a.pv += (f(0) + f(1) + f(2) + f(3)) * dt_h;
  a.pvExport += f(3) * dt_h;
  a.curtailed += f(O_CURT) * dt_h;
  a.home += f(O_SERVED) * dt_h;
  a.ev += f(O_EV_IN) * dt_h;
  a.import += f(O_IMPORT) * dt_h;
  a.export += f(O_EXPORT) * dt_h;
  a.battIn += f(O_BATT_IN) * dt_h;
  a.battOut += f(O_BATT_OUT) * dt_h;
  a.v2h += f(O_EV_OUT) * dt_h;
  a.unserved += f(O_UNSERVED) * dt_h;
  a.importCost += imp * f(O_IMPORT) * dt_h;
  a.exportCredit += exp * f(O_EXPORT) * dt_h;
  a.fromPv += (f(0) + f(2)) * dt_h;
  a.fromBatt += (f(7) + f(8)) * dt_h;
  a.fromGrid += (f(4) + f(6)) * dt_h;
  a.fromEv += f(10) * dt_h;
  if (!gridUp) a.outage_h += dt_h;
}

/** Energy cost; with a capped scheme (Valencia) the export credit never exceeds the import energy term. */
export function energyCost(importCost: number, exportCredit: number, capCredit: boolean): number {
  return importCost - (capCredit ? Math.min(Math.max(0, exportCredit), importCost) : exportCredit);
}

const pct = (x: number): number => Math.max(0, Math.min(100, x));

export function selfSufficiency(a: Acc): number {
  const use = a.home + a.ev;
  return use > 1e-9 ? pct(100 * (1 - a.import / use)) : 100;
}

export function selfConsumption(a: Acc): number {
  return a.pv > 1e-9 ? pct((100 * (a.pv - a.pvExport)) / a.pv) : 0;
}

export function toDayTotals(a: Acc, capCredit: boolean): DayTotals {
  return {
    pv_kWh: a.pv, curtailed_kWh: a.curtailed, home_kWh: a.home, ev_kWh: a.ev, import_kWh: a.import, export_kWh: a.export,
    battIn_kWh: a.battIn, battOut_kWh: a.battOut, v2h_kWh: a.v2h, unserved_kWh: a.unserved,
    cost: energyCost(a.importCost, a.exportCredit, capCredit), selfSufficiency_pct: selfSufficiency(a),
    selfConsumption_pct: selfConsumption(a),
  };
}

export function toRecord(a: Acc, base: Acc, fixed: number, capCredit: boolean): EnergyRecord {
  const bill = energyCost(a.importCost, a.exportCredit, capCredit) + fixed;
  const baselineBill = energyCost(base.importCost, base.exportCredit, capCredit) + fixed;
  return {
    pv_kWh: a.pv, home_kWh: a.home, ev_kWh: a.ev, import_kWh: a.import, export_kWh: a.export, fromPv_kWh: a.fromPv,
    fromBattery_kWh: a.fromBatt, fromGrid_kWh: a.fromGrid, fromEv_kWh: a.fromEv, bill, baselineBill,
    savings: baselineBill - bill, selfSufficiency_pct: selfSufficiency(a), outage_h: a.outage_h,
  };
}

/** Internal per-day money ledger kept next to DayRecord (needed for the monthly credit cap). */
export interface DayMoney {
  date: string;
  importCost: number;
  exportCredit: number;
  baseImportCost: number;
  baseExportCredit: number;
  import_kWh: number;
  export_kWh: number;
}

export interface BillInput {
  month: string;
  dayOfMonth: number;
  days: number;
  fixed: number;
  dayFrac: number; // elapsed fraction of today
  capCredit: boolean;
  monthDays: DayMoney[]; // completed days of this month
  today: DayMoney;
  trailing: number[]; // last 7 completed daily energy costs (Lumen)
  trailingBase: number[];
  seasonalDaily: number; // same month last year, daily mean energy cost (Lumen)
  seasonalBaseDaily: number;
}

const mean = (xs: number[]): number => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const std = (xs: number[]): number => {
  const m = mean(xs);
  return xs.length > 1 ? Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1)) : 0;
};

/** proj = MTD + Σ remaining ĉ + prorated fixed; ĉ = ½ trailing-7-day mean + ½ seasonal; band ±1.28σ₇√n. */
export function projectBill(b: BillInput): Bill {
  const all = [...b.monthDays, b.today];
  const sum = (f: (d: DayMoney) => number): number => all.reduce((a, d) => a + f(d), 0);
  const imp = sum((d) => d.importCost);
  const cred = sum((d) => d.exportCredit);
  const bImp = sum((d) => d.baseImportCost);
  const bCred = sum((d) => d.baseExportCredit);
  const elapsedDays = b.dayOfMonth - 1 + b.dayFrac;
  const fixedMtd = (b.fixed * elapsedDays) / b.days;
  const mtd = energyCost(imp, cred, b.capCredit) + fixedMtd;
  const baselineMtd = energyCost(bImp, bCred, b.capCredit) + fixedMtd;
  const remaining = b.days - elapsedDays;
  const cHat = 0.5 * mean(b.trailing) + 0.5 * b.seasonalDaily;
  const cHatBase = 0.5 * mean(b.trailingBase) + 0.5 * b.seasonalBaseDaily;
  const fixedRest = (b.fixed * remaining) / b.days;
  const projected = mtd + cHat * remaining + fixedRest;
  const baselineProjected = baselineMtd + cHatBase * remaining + fixedRest;
  const band = 1.28 * std(b.trailing) * Math.sqrt(Math.max(0, remaining));
  return {
    month: b.month, dayOfMonth: b.dayOfMonth, days: b.days, fixed: b.fixed, mtd, projected,
    projectedLow: projected - band, projectedHigh: projected + band, baselineMtd,
    baselineProjected, savingsProjected: baselineProjected - projected, import_kWh: sum((d) => d.import_kWh),
    export_kWh: sum((d) => d.export_kWh), exportCredit: b.capCredit ? Math.min(Math.max(0, cred), imp) : cred,
  };
}
