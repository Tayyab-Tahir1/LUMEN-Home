// The ONE dispatch function (SPEC §0.1, §3.4). Live ticks, the DP optimiser, island forward sims, the baseline and
// history all call `dispatch` — `resolveFlows` wraps it into objects, `transitionFast` is the allocation-free twin.
// All flows are AC-bus kW ≥ 0; efficiencies live only inside the state-of-charge update.
import { FLOW_KEYS, type BattMode, type EvMode, type Flows } from '../shared/contract';

export const BM = { self: 0, hold: 1, charge: 2, discharge: 3, island: 4 } as const;
export const EM = { away: 0, off: 1, solar: 2, charge: 3, v2h: 4 } as const;
export const BATT_MODES: readonly BattMode[] = ['self', 'hold', 'charge', 'discharge', 'island'];
export const EV_MODES: readonly EvMode[] = ['away', 'off', 'solar', 'charge', 'v2h'];
export const EV_SOLAR_MIN_KW = 1.4;

// Output slots: 0..10 follow FLOW_KEYS order.
export const O_CURT = 11;
export const O_UNSERVED = 12;
export const O_BATT_E = 13;
export const O_EV_E = 14;
export const O_IMPORT = 15;
export const O_EXPORT = 16;
export const O_BATT_IN = 17;
export const O_BATT_OUT = 18;
export const O_EV_IN = 19;
export const O_EV_OUT = 20;
export const O_SERVED = 21;
export const O_LEN = 22;

/** Mutable, flat dispatch input (reused without allocation in hot loops). */
export interface FlowInput {
  dt_h: number;
  pv_kW: number;
  demand_kW: number; // after shedding
  gridUp: boolean;
  importLimit_kW: number;
  exportLimit_kW: number;
  exportPrice: number;
  alwaysExport: boolean; // baseline exports even at negative prices
  inverter_kW: number;
  backup_kW: number;
  battE: number;
  battCap: number;
  battCharge_kW: number;
  battDischarge_kW: number;
  etaB: number; // one-way efficiency √RTE
  battFloorE: number; // reserve floor while grid-connected
  battIslandFloorE: number;
  battMode: number; // BM code
  battCmd_kW: number; // requested charge (charge) or discharge (discharge) power
  evPlugged: boolean;
  evE: number;
  evCap: number;
  evMaxE: number; // charge limit (user target), ≤ evCap
  evCharger_kW: number;
  evChargeCap_kW: number; // optional cap on EV charging (plan tracking), Infinity = none
  evV2h_kW: number;
  etaEv: number;
  evV2hFloorE: number;
  v2hEnabled: boolean;
  evMode: number; // EM code
}

export function newFlowInput(): FlowInput {
  return {
    dt_h: 1 / 60, pv_kW: 0, demand_kW: 0, gridUp: true, importLimit_kW: 17, exportLimit_kW: 17, exportPrice: 0,
    alwaysExport: false, inverter_kW: 10, backup_kW: 10, battE: 0, battCap: 10, battCharge_kW: 5, battDischarge_kW: 5,
    etaB: 0.95, battFloorE: 0, battIslandFloorE: 0, battMode: BM.self, battCmd_kW: 0, evPlugged: false, evE: 0,
    evCap: 60, evMaxE: Infinity, evCharger_kW: 11, evChargeCap_kW: Infinity, evV2h_kW: 0, etaEv: 0.92, evV2hFloorE: 0,
    v2hEnabled: false, evMode: EM.off,
  };
}

const min = Math.min;
const max = Math.max;

/** Core dispatch: writes flows and next state into `o` (length ≥ O_LEN). No allocation. */
export function dispatch(x: FlowInput, o: Float64Array): void {
  const dt = x.dt_h;
  const up = x.gridUp;
  const bm = x.battMode;
  const em = x.evPlugged ? x.evMode : EM.away;
  // 1. headroom
  const bFloor = up ? x.battFloorE : x.battIslandFloorE;
  const bCh = min(x.battCharge_kW, max(0, (x.battCap - x.battE) / (x.etaB * dt)));
  let bOut = min(x.battDischarge_kW, max(0, ((x.battE - bFloor) * x.etaB) / dt));
  const eCh = x.evPlugged ? min(x.evCharger_kW, x.evChargeCap_kW, max(0, (min(x.evCap, x.evMaxE) - x.evE) / (x.etaEv * dt))) : 0;
  const eDis = x.evPlugged && x.v2hEnabled && x.evE > x.evV2hFloorE
    ? min(x.evV2h_kW, max(0, ((x.evE - x.evV2hFloorE) * x.etaEv) / dt)) : 0;
  // 2. PV to home (island: served ≤ backup limit)
  const demand = max(0, x.demand_kW);
  const servable = up ? demand : min(demand, x.backup_kW);
  const pvHome = min(max(0, x.pv_kW), servable);
  let need = servable - pvHome;
  let surplus = max(0, x.pv_kW) - pvHome;
  // 3. EV want, PV surplus → EV → battery
  let evWant = 0;
  if (em === EM.charge) evWant = eCh;
  else if (em === EM.solar) evWant = surplus >= EV_SOLAR_MIN_KW ? min(surplus, eCh) : 0;
  const pvEv = min(surplus, evWant);
  surplus -= pvEv;
  let pvBatt = 0;
  if (bm !== BM.discharge) {
    pvBatt = min(surplus, bCh);
    surplus -= pvBatt;
  }
  let pvGrid = 0;
  if (up && surplus > 0 && (x.exportPrice >= 0 || x.alwaysExport)) pvGrid = min(surplus, x.exportLimit_kW);
  const curtailed = surplus - pvGrid;
  // 5. AC limit: PV AC + battery out ≤ inverter (battery discharge is cut first)
  bOut = min(bOut, max(0, x.inverter_kW - pvHome - pvEv - pvGrid));
  // 4. battery, then EV (V2H) cover the remaining home need. Islanded, the car goes first: it may leave on its
  //    routine with whatever it holds, while the battery stays home.
  const v2h = pvEv <= 0 && (em === EM.v2h || (!up && x.v2hEnabled));
  let evHome = 0;
  if (v2h && !up) {
    evHome = min(need, eDis);
    need -= evHome;
  }
  let battHome = 0;
  if (bm === BM.self || bm === BM.discharge || bm === BM.island) {
    battHome = min(need, bOut);
    need -= battHome;
    bOut -= battHome;
  }
  if (v2h && up) {
    evHome = min(need, eDis);
    need -= evHome;
  }
  let battEv = 0;
  let gridHome = 0;
  let gridEv = 0;
  let gridBatt = 0;
  let battGrid = 0;
  let trimmedHome = 0;
  if (up) {
    // 6. grid-connected
    if (bm === BM.discharge) {
      battEv = min(max(0, evWant - pvEv), bOut);
      bOut -= battEv;
    }
    gridHome = need;
    need = 0;
    if (em === EM.charge) gridEv = max(0, evWant - pvEv - battEv);
    if (bm === BM.charge) gridBatt = max(0, min(x.battCmd_kW, bCh) - pvBatt);
    let excess = gridHome + gridEv + gridBatt - x.importLimit_kW;
    if (excess > 0) {
      const cb = min(gridBatt, excess);
      gridBatt -= cb;
      excess -= cb;
      const ce = min(gridEv, excess);
      gridEv -= ce;
      excess -= ce;
      trimmedHome = min(gridHome, excess);
      gridHome -= trimmedHome;
    }
    if (bm === BM.discharge) battGrid = min(max(0, x.battCmd_kW - battHome - battEv), bOut, max(0, x.exportLimit_kW - pvGrid));
  }
  // 7. island: grid edges stay 0, remaining need is unserved
  o[0] = pvHome;
  o[1] = pvBatt;
  o[2] = pvEv;
  o[3] = pvGrid;
  o[4] = gridHome;
  o[5] = gridBatt;
  o[6] = gridEv;
  o[7] = battHome;
  o[8] = battEv;
  o[9] = battGrid;
  o[10] = evHome;
  o[O_CURT] = curtailed;
  const served = pvHome + battHome + evHome + gridHome;
  o[O_SERVED] = served;
  o[O_UNSERVED] = max(0, demand - served);
  const battIn = pvBatt + gridBatt;
  const battOut = battHome + battEv + battGrid;
  const evIn = pvEv + gridEv + battEv;
  o[O_BATT_IN] = battIn;
  o[O_BATT_OUT] = battOut;
  o[O_EV_IN] = evIn;
  o[O_EV_OUT] = evHome;
  o[O_IMPORT] = gridHome + gridEv + gridBatt;
  o[O_EXPORT] = pvGrid + battGrid;
  // 8. state update — η only here
  o[O_BATT_E] = x.battE + (x.etaB * battIn - battOut / x.etaB) * dt;
  o[O_EV_E] = x.evE + (x.etaEv * evIn - evHome / x.etaEv) * dt;
}

/**
 * Power the island can deliver to the home by rating: PV plus battery through the inverter, plus V2H while the car is
 * above its floor, within the backup limit. Ratings, not stored energy: an emptying battery still shows up as unserved
 * load; a car held at its floor (commute) is simply not available.
 */
export function islandSupply_kW(x: FlowInput): number {
  const pv = max(0, x.pv_kW);
  const inverter = max(pv, min(x.inverter_kW, pv + x.battDischarge_kW));
  const v2h = x.evPlugged && x.v2hEnabled && x.evE > x.evV2hFloorE ? x.evV2h_kW : 0;
  return min(x.backup_kW, inverter + v2h);
}

export interface FlowResult {
  flows: Flows;
  curtailed: number;
  served: number;
  unserved: number;
  import: number;
  export: number;
  battIn: number;
  battOut: number;
  evIn: number;
  evOut: number;
  battE: number;
  evE: number;
}

export function toResult(o: Float64Array): FlowResult {
  const flows = {} as Flows;
  FLOW_KEYS.forEach((k, i) => {
    flows[k] = o[i] ?? 0;
  });
  return {
    flows, curtailed: o[O_CURT] ?? 0, served: o[O_SERVED] ?? 0, unserved: o[O_UNSERVED] ?? 0,
    import: o[O_IMPORT] ?? 0, export: o[O_EXPORT] ?? 0, battIn: o[O_BATT_IN] ?? 0, battOut: o[O_BATT_OUT] ?? 0,
    evIn: o[O_EV_IN] ?? 0, evOut: o[O_EV_OUT] ?? 0, battE: o[O_BATT_E] ?? 0, evE: o[O_EV_E] ?? 0,
  };
}

/** Full dispatch with object output (live tick, tests). */
export function resolveFlows(x: FlowInput): FlowResult {
  const o = new Float64Array(O_LEN);
  dispatch(x, o);
  return toResult(o);
}

const FAST_OUT = new Float64Array(O_LEN);

/** Scalar twin for the DP: same physics, shared scratch output, returns the scratch buffer. */
export function transitionFast(x: FlowInput): Float64Array {
  dispatch(x, FAST_OUT);
  return FAST_OUT;
}

export function emptyFlows(): Flows {
  const f = {} as Flows;
  for (const k of FLOW_KEYS) f[k] = 0;
  return f;
}
