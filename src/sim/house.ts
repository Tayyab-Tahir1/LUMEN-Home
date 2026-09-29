// One controlled household ("side"): Lumen or the "without Lumen" baseline. A step = loads → dispatch → state.
import type { ShedLevel } from '../shared/contract';
import type { ApplianceSpec } from './appliances';
import type { CityConfig } from './cities';
import { BM, dispatch, EM, islandSupply_kW, newFlowInput, O_BATT_E, O_EV_E, O_LEN, O_SERVED, type FlowInput } from './flows';
import {
  commitThermal, createLoadOut, createLoadState, evalLoads, specIndex, type LoadEnv, type LoadOut, type LoadState, type Override,
} from './load';
import type { Exo } from './world';

export interface Side {
  battE: number;
  evE: number;
  load: LoadState;
  out: LoadOut;
  flow: Float64Array;
  x: FlowInput;
  dhwIdx: number;
  boilerIdx: number;
}

export interface Control {
  battMode: number;
  battCmd_kW: number;
  evMode: number;
  evChargeCap_kW: number;
  evMaxE: number; // car charge limit (kWh)
  level: ShedLevel;
  overrides: Readonly<Record<string, Override>>;
  smart: boolean;
  alwaysExport: boolean;
  v2hEnabled: boolean;
  v2hFloorE: number;
  reserveE: number;
  gridUp: boolean;
  plugged: boolean;
  avgWeek: boolean;
  capToBackup: boolean;
}

export const EV_ETA = 0.92;
export const ISLAND_FLOOR = 0.05;

export function etaBatt(cfg: CityConfig): number {
  return Math.sqrt(cfg.household.battery.rte_pct / 100);
}

export function createSide(cfg: CityConfig, specs: readonly ApplianceSpec[], battE: number, evE: number, tOutMean: number, date: string): Side {
  return {
    battE, evE, load: createLoadState(cfg, specs, tOutMean, date), out: createLoadOut(specs.length),
    flow: new Float64Array(O_LEN), x: newFlowInput(), dhwIdx: specIndex(specs, 'dhw'), boilerIdx: specIndex(specs, 'boiler'),
  };
}

export function defaultControl(): Control {
  return {
    battMode: BM.self, battCmd_kW: 0, evMode: EM.off, evChargeCap_kW: Infinity, evMaxE: Infinity, level: 0, overrides: {}, smart: false,
    alwaysExport: false, v2hEnabled: false, v2hFloorE: 0, reserveE: 0, gridUp: true, plugged: false, avgWeek: false,
    capToBackup: false,
  };
}

/** Fill the dispatch input from hardware, exogenous state and the control decision. */
export function fillInput(x: FlowInput, cfg: CityConfig, side: Side, exo: Exo, c: Control, demand: number, dt_h: number): void {
  const h = cfg.household;
  x.dt_h = dt_h;
  x.pv_kW = exo.pv_kW;
  x.demand_kW = demand;
  x.gridUp = c.gridUp;
  x.importLimit_kW = exo.price.importLimit_kW;
  x.exportLimit_kW = h.importLimit_kW;
  x.exportPrice = exo.price.exp;
  x.alwaysExport = c.alwaysExport;
  x.inverter_kW = h.inverter_kW;
  x.backup_kW = h.backup_kW;
  x.battE = side.battE;
  x.battCap = h.battery.cap_kWh;
  x.battCharge_kW = h.battery.charge_kW;
  x.battDischarge_kW = h.battery.discharge_kW;
  x.etaB = etaBatt(cfg);
  x.battFloorE = c.reserveE;
  x.battIslandFloorE = ISLAND_FLOOR * h.battery.cap_kWh;
  x.battMode = c.gridUp ? c.battMode : BM.island;
  x.battCmd_kW = c.battCmd_kW;
  x.evPlugged = c.plugged;
  x.evE = side.evE;
  x.evCap = h.ev.cap_kWh;
  x.evMaxE = c.evMaxE;
  x.evCharger_kW = h.ev.charger_kW;
  x.evChargeCap_kW = c.evChargeCap_kW;
  x.evV2h_kW = h.ev.v2h_kW;
  x.etaEv = EV_ETA;
  x.evV2hFloorE = c.v2hFloorE;
  x.v2hEnabled = c.v2hEnabled;
  x.evMode = c.plugged ? c.evMode : EM.away;
}

export function loadEnv(exo: Exo): LoadEnv {
  return { ts: exo.ts, lt: exo.lt, truth: exo.truth, prevTruth: exo.prevTruth, tOut: exo.tOut, poa: exo.poa, sunElev: exo.sunElev };
}

/** Advance one side by dt: loads (with shedding), the one dispatch function, then battery/EV/thermal state. */
export function stepSide(cfg: CityConfig, specs: readonly ApplianceSpec[], side: Side, exo: Exo, c: Control, dt_h: number, pvSurplusHint: number): void {
  const env = loadEnv(exo);
  fillInput(side.x, cfg, side, exo, c, 0, dt_h);
  evalLoads(cfg, specs, env, side.load, {
    level: c.level, overrides: c.overrides, avgWeek: c.avgWeek, pvSurplus_kW: pvSurplusHint, smart: c.smart,
    cap_kW: c.capToBackup && !c.gridUp ? islandSupply_kW(side.x) : null,
  }, side.out);
  side.x.demand_kW = side.out.total;
  dispatch(side.x, side.flow);
  const cap = cfg.household.battery.cap_kWh;
  side.battE = Math.min(cap, Math.max(0, side.flow[O_BATT_E] ?? side.battE));
  side.evE = Math.min(cfg.household.ev.cap_kWh, Math.max(0, side.flow[O_EV_E] ?? side.evE));
  const served = side.flow[O_SERVED] ?? 0;
  const frac = side.out.total > 1e-9 ? Math.min(1, served / side.out.total) : 1;
  commitThermal(cfg, specs, { tOut: exo.tOut, poa: exo.poa, hour: exo.lt.hour, date: exo.lt.date }, side.load, side.out, frac, dt_h, side.dhwIdx, side.boilerIdx);
}
