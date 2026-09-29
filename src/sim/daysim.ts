// One past day, simulated for Lumen (hourly 24-step DP, then 15-min substeps) and the baseline (rules), on the
// same truth and the same dispatch function as the live engine. Used by the 12-month / 30-day history.
// Disclosure (review M9): history = a replay with the REALISED weather, i.e. the hourly DP plans with perfect
// foresight of that day's sun, load and prices; the live engine plans on forecasts (P50) instead.
import type { Settings } from '../shared/contract';
import { cloneLoadState, commitThermal, createLoadOut, evalLoads, type LoadState } from './load';
import { BM, EM, O_SERVED } from './flows';
import { defaultControl, EV_ETA, etaBatt, ISLAND_FLOOR, stepSide, type Control, type Side } from './house';
import { accumulate, newAcc, type Acc } from './ledger';
import { solvePlan, type DpProblem } from './optimizer';
import { departureHour, tripKWh, v2hFloorE } from './evsched';
import { HOUR_MS, localToUtc } from './time';
import type { World } from './world';

export interface DayRun {
  lumen: Acc;
  base: Acc;
  applianceKWh: Float64Array; // Lumen side, per appliance
  endLumen: { battE: number; evE: number; load: LoadState };
  endBase: { battE: number; evE: number; load: LoadState };
}

const SUB_MS = 15 * 60_000;
const SUBS = 96;

function presence(dow: number, avgWeek: boolean): boolean {
  return avgWeek || (dow >= 1 && dow <= 5);
}

/** Simulate one local day. `avgWeek` blends weekday/weekend appliance schedules and scales the commute to 5/7. */
export function simulateDay(world: World, date: string, settings: Settings, lumen: Side, base: Side, avgWeek: boolean, untilHour = 24): DayRun {
  const cfg = world.cfg;
  const hh = cfg.household;
  const t0 = localToUtc(date, 0, cfg.id);
  const e0 = world.exo(t0);
  const commute = presence(e0.lt.dow, avgWeek);
  const depH = departureHour(settings.evDeparture_hhmm);
  const depTs = localToUtc(date, depH, cfg.id);
  const retTs = localToUtc(date, cfg.ev.returnHour, cfg.id);
  const trip = commute ? tripKWh(cfg, t0) * (avgWeek ? 5 / 7 : 1) : 0;
  // Hourly truth for the DP (perfect foresight at hourly resolution; loads projected with the thermal model).
  const K = 24;
  const pv = new Float64Array(K);
  const load = new Float64Array(K);
  const pImp = new Float64Array(K);
  const pExp = new Float64Array(K);
  const limit = new Float64Array(K).fill(Infinity);
  const plugged = new Uint8Array(K);
  const tripArr = new Float64Array(K);
  const st: LoadState = cloneLoadState(lumen.load);
  const out = createLoadOut(world.specs.length);
  for (let i = 0; i < SUBS; i++) {
    const t = t0 + i * SUB_MS + SUB_MS / 2;
    const e = world.exo(t);
    const k = Math.floor(i / 4);
    const env = { ts: t, lt: e.lt, truth: e.truth, prevTruth: e.prevTruth, tOut: e.tOut, poa: e.poa, sunElev: e.sunElev };
    evalLoads(cfg, world.specs, env, st, { level: 0, overrides: {}, avgWeek, pvSurplus_kW: 0, smart: false, cap_kW: null }, out);
    pv[k] = (pv[k] ?? 0) + e.pv_kW / 4;
    load[k] = (load[k] ?? 0) + out.total / 4;
    pImp[k] = (pImp[k] ?? 0) + e.price.imp / 4;
    pExp[k] = (pExp[k] ?? 0) + e.price.exp / 4;
    limit[k] = Math.min(limit[k] ?? Infinity, e.price.importLimit_kW);
    commitThermal(cfg, world.specs, { tOut: e.tOut, poa: e.poa, hour: e.lt.hour, date: e.lt.date }, st, out, 1, SUB_MS / HOUR_MS, lumen.dhwIdx, lumen.boilerIdx);
  }
  const depStage = Math.floor(depH);
  const retStage = Math.ceil(cfg.ev.returnHour);
  for (let k = 0; k < K; k++) plugged[k] = !commute || k < depStage || k >= retStage ? 1 : 0;
  if (commute) tripArr[depStage] = trip;
  const maxP = Math.max(...pImp);
  const etaB = etaBatt(cfg);
  const sorted = [...pImp].sort((a, b) => a - b);
  // Energy left at midnight is valued at the day's cheapest import price: a 24 h horizon valued at the median would
  // hoard (buy at night to end the day fuller) on days whose sun refills the battery anyway.
  const pTilde = sorted[0] ?? 0;
  const p: DpProblem = {
    t0, K, dt_h: 1, pv, load, pImp, pExp, limit, up: new Uint8Array(K).fill(1), plugged, trip: tripArr,
    battCap: hh.battery.cap_kWh, battCharge_kW: hh.battery.charge_kW, battDischarge_kW: hh.battery.discharge_kW, etaB,
    reserveE: (settings.reserve_pct / 100) * hh.battery.cap_kWh, islandFloorE: ISLAND_FLOOR * hh.battery.cap_kWh,
    inverter_kW: hh.inverter_kW, backup_kW: hh.backup_kW, exportLimit_kW: hh.importLimit_kW, evCap: hh.ev.cap_kWh,
    evMaxE: (settings.evTarget_pct / 100) * hh.ev.cap_kWh, evCharger_kW: hh.ev.charger_kW, evV2h_kW: hh.ev.v2h_kW, etaEv: EV_ETA, v2hFloorE: v2hFloorE(settings, cfg, t0),
    v2hEnabled: settings.v2hEnabled, evTargetE: (settings.evTarget_pct / 100) * hh.ev.cap_kWh, cDegB: cfg.degCost.battery,
    cDegEV: cfg.degCost.ev, lambda: 5 * maxP, M: 3 * maxP, stormStage: -1, Ms: 0, stormEvE: 0,
    termB: Math.max(0, (pTilde - cfg.degCost.battery) * etaB), termE: (0.95 * Math.max(0, sorted[0] ?? 0)) / EV_ETA,
    b0: lumen.battE, e0: lumen.evE, Nb: 11, Ne: 11,
  };
  const sol = solvePlan(p);
  const accL = newAcc();
  const accB = newAcc();
  const cL: Control = { ...defaultControl(), smart: true, capToBackup: true, avgWeek, v2hEnabled: settings.v2hEnabled,
    v2hFloorE: p.v2hFloorE, reserveE: p.reserveE, evMaxE: p.evMaxE };
  const cB: Control = { ...defaultControl(), alwaysExport: true, avgWeek, reserveE: p.reserveE, evMaxE: p.evMaxE };
  let away = false;
  const applianceKWh = new Float64Array(world.specs.length);
  const last = Math.min(SUBS, Math.round(untilHour * 4));
  for (let i = 0; i < last; i++) {
    const t = t0 + i * SUB_MS;
    if (commute && !away && t >= depTs && t < retTs) away = true;
    if (away && t >= retTs) {
      away = false;
      lumen.evE = Math.max(0, lumen.evE - trip);
      base.evE = Math.max(0, base.evE - trip);
    }
    const e = world.exo(t + SUB_MS / 2);
    const k = Math.floor(i / 4);
    const step = sol.steps[k];
    cL.plugged = !away;
    cB.plugged = !away;
    cL.battMode = step?.bm ?? BM.self;
    cL.battCmd_kW = step?.cmd_kW ?? 0;
    cL.evMode = step?.em ?? EM.off;
    cL.evChargeCap_kW = step?.evCap_kW ?? Infinity;
    if (cL.battMode === BM.charge && lumen.battE >= (sol.socEndE[k] ?? hh.battery.cap_kWh) + 0.01 * hh.battery.cap_kWh) cL.battMode = BM.hold;
    if (cL.evMode === EM.charge && lumen.evE >= (sol.evEndE[k] ?? 0) + 0.005 * hh.ev.cap_kWh) cL.evMode = EM.solar;
    stepSide(cfg, world.specs, lumen, e, cL, SUB_MS / HOUR_MS, Math.max(0, e.pv_kW - lumen.out.total));
    accumulate(accL, lumen.flow, e.price.imp, e.price.exp, SUB_MS / HOUR_MS, true);
    const frac = lumen.out.total > 1e-9 ? Math.min(1, (lumen.flow[O_SERVED] ?? 0) / lumen.out.total) : 1;
    for (let a = 0; a < applianceKWh.length; a++) applianceKWh[a] = (applianceKWh[a] ?? 0) + (lumen.out.kW[a] ?? 0) * frac * (SUB_MS / HOUR_MS);
    cB.evMode = base.evE < p.evTargetE - 0.01 ? EM.charge : EM.off;
    stepSide(cfg, world.specs, base, e, cB, SUB_MS / HOUR_MS, 0);
    accumulate(accB, base.flow, e.price.imp, e.price.exp, SUB_MS / HOUR_MS, true);
  }
  return {
    lumen: accL, base: accB, applianceKWh,
    endLumen: { battE: lumen.battE, evE: lumen.evE, load: lumen.load },
    endBase: { battE: base.battE, evE: base.evE, load: base.load },
  };
}
