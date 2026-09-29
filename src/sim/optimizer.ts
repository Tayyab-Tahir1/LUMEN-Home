// 2-D dynamic programme over battery × EV energy (SPEC §3.5). Transitions call the one dispatch function
// (allocation-free); the value function is bilinearly interpolated on a Float64Array grid.
import type { BattMode, EvMode } from '../shared/contract';
import {
  BATT_MODES, BM, dispatch, EM, EV_MODES, newFlowInput, O_BATT_E, O_BATT_IN, O_BATT_OUT, O_EV_E, O_EV_IN, O_EV_OUT,
  O_EXPORT, O_IMPORT, O_LEN, O_UNSERVED, type FlowInput,
} from './flows';

export interface DpProblem {
  t0: number;
  K: number;
  dt_h: number;
  pv: Float64Array;
  load: Float64Array;
  pImp: Float64Array;
  pExp: Float64Array;
  limit: Float64Array;
  up: Uint8Array;
  plugged: Uint8Array;
  trip: Float64Array; // kWh leaving with the car at the start of the stage (departure)
  battCap: number;
  battCharge_kW: number;
  battDischarge_kW: number;
  etaB: number;
  reserveE: number;
  islandFloorE: number;
  inverter_kW: number;
  backup_kW: number;
  exportLimit_kW: number;
  evCap: number;
  evMaxE: number; // charge limit (target, raised by Storm Guard)
  evCharger_kW: number;
  evV2h_kW: number;
  etaEv: number;
  v2hFloorE: number;
  /** Per-stage V2H floor (commute guard); absent = `v2hFloorE` throughout. */
  v2hFloorAt?: Float64Array;
  v2hEnabled: boolean;
  evTargetE: number;
  cDegB: number;
  cDegEV: number;
  lambda: number;
  M: number;
  stormStage: number; // first stage Storm Guard constrains (the ETA stage, 0 once the storm is here), −1 = none
  stormEnd?: number; // end of the storm window (exclusive stage); defaults to stormStage + 1 (ETA only)
  refillStage?: number; // battery must be back at `refillE` at the start of this stage (reserve refill), −1/absent = none
  refillE?: number;
  Ms: number;
  stormEvE: number;
  termB: number; // value per kWh stored above the floor
  termE: number; // value per kWh in the car
  b0: number;
  e0: number;
  Nb: number;
  Ne: number;
}

export interface Step {
  bm: number;
  cmd_kW: number;
  em: number;
  evCap_kW: number; // Infinity = full charger power
}

/** EV action codes: off, solar, charge (stops at the charge limit), V2H. */
const EV_OFF = 0;
const EV_SOLAR = 1;
const EV_FULL = 2;
const EV_V2H = 3;
const EV_ACTION_MODE = [EM.off, EM.solar, EM.charge, EM.v2h] as const;


export interface Rollout {
  steps: Step[];
  batt_kW: number[];
  ev_kW: number[];
  grid_kW: number[];
  soc_pct: number[];
  evSoc_pct: number[];
  battMode: BattMode[];
  evMode: EvMode[];
  socEndE: number[];
  evEndE: number[];
  gridIn_kWh: number[]; // grid→battery energy per step (for decisions)
  cost: number;
  totalCost: number; // incl. wear and penalties
}

const BATT_ACTIONS: ReadonlyArray<readonly [number, number]> = [[BM.self, 0], [BM.hold, 0], [BM.charge, 0.5], [BM.charge, 1], [BM.discharge, 1]];
const O = new Float64Array(O_LEN);
let VBUF = new Float64Array(0);

function setStatic(x: FlowInput, p: DpProblem): void {
  x.dt_h = p.dt_h;
  x.exportLimit_kW = p.exportLimit_kW;
  x.alwaysExport = false;
  x.inverter_kW = p.inverter_kW;
  x.backup_kW = p.backup_kW;
  x.battCap = p.battCap;
  x.battCharge_kW = p.battCharge_kW;
  x.battDischarge_kW = p.battDischarge_kW;
  x.etaB = p.etaB;
  x.battFloorE = p.reserveE;
  x.battIslandFloorE = p.islandFloorE;
  x.evCap = p.evCap;
  x.evMaxE = p.evMaxE;
  x.evCharger_kW = p.evCharger_kW;
  x.evChargeCap_kW = Infinity;
  x.evV2h_kW = p.evV2h_kW;
  x.etaEv = p.etaEv;
  x.evV2hFloorE = p.v2hFloorE;
  x.v2hEnabled = p.v2hEnabled;
}

function setStage(x: FlowInput, p: DpProblem, k: number): void {
  x.pv_kW = p.pv[k] ?? 0;
  x.demand_kW = p.load[k] ?? 0;
  x.gridUp = (p.up[k] ?? 1) === 1;
  x.importLimit_kW = p.limit[k] ?? 17;
  x.exportPrice = p.pExp[k] ?? 0;
  x.evPlugged = (p.plugged[k] ?? 0) === 1;
  x.evV2hFloorE = p.v2hFloorAt?.[k] ?? p.v2hFloorE;
}

/** Battery and EV action sets for a stage (SPEC: discharge only if export price > 0; EV only `off` while away). */
function actionSets(x: FlowInput, p: DpProblem, k: number, bOut: number[], eOut: number[]): void {
  bOut.length = 0;
  eOut.length = 0;
  if (!x.gridUp) {
    bOut.push(0);
  } else {
    for (let a = 0; a < 4; a++) bOut.push(a);
    if ((p.pExp[k] ?? 0) > 0) bOut.push(4);
  }
  eOut.push(EV_OFF);
  if (!x.evPlugged) return;
  if (x.pv_kW >= 1.4) eOut.push(EV_SOLAR);
  if (x.gridUp) {
    if (x.evE < p.evMaxE - 1e-6) eOut.push(EV_FULL);
    if (p.v2hEnabled) eOut.push(EV_V2H);
  }
}

interface Grid {
  bLo: number;
  db: number;
  de: number;
  Nb: number;
  Ne: number;
  eFixed: number;
}

function interp(V: Float64Array, off: number, g: Grid, b: number, e: number): number {
  let fi = g.db > 0 ? (b - g.bLo) / g.db : 0;
  if (fi < 0) fi = 0;
  if (fi > g.Nb - 1) fi = g.Nb - 1;
  let i0 = fi | 0;
  if (i0 >= g.Nb - 1) i0 = Math.max(0, g.Nb - 2);
  const fb = g.Nb > 1 ? fi - i0 : 0;
  if (g.Ne === 1) {
    const a = V[off + i0] ?? 0;
    const c = g.Nb > 1 ? V[off + i0 + 1] ?? 0 : a;
    return a + (c - a) * fb;
  }
  let fj = e / g.de;
  if (fj < 0) fj = 0;
  if (fj > g.Ne - 1) fj = g.Ne - 1;
  let j0 = fj | 0;
  if (j0 >= g.Ne - 1) j0 = g.Ne - 2;
  const fe = fj - j0;
  const r0 = off + i0 * g.Ne + j0;
  const r1 = r0 + g.Ne;
  const v00 = V[r0] ?? 0;
  const v01 = V[r0 + 1] ?? 0;
  const v10 = V[r1] ?? 0;
  const v11 = V[r1 + 1] ?? 0;
  return (1 - fb) * ((1 - fe) * v00 + fe * v01) + fb * ((1 - fe) * v10 + fe * v11);
}

/**
 * Energy cost + wear + unserved penalty. Wear is charged per full cycle (c_deg per direction) on battery energy
 * that involves the grid (grid→battery, battery→grid) and on V2H; plain PV self-consumption cycles happen with or
 * without Lumen, so they are wear-neutral in the comparison.
 */
function stageCost(p: DpProblem, k: number): number {
  const rte = p.etaB * p.etaB;
  return ((p.pImp[k] ?? 0) * (O[O_IMPORT] ?? 0) - (p.pExp[k] ?? 0) * (O[O_EXPORT] ?? 0)
    + p.cDegB * (1 + rte) * ((O[5] ?? 0) + (O[9] ?? 0)) + p.cDegEV * (O[O_EV_OUT] ?? 0)
    + p.lambda * (O[O_UNSERVED] ?? 0)) * p.dt_h;
}

export function stormEndOf(p: DpProblem): number {
  return p.stormStage < 0 ? -1 : Math.max(p.stormStage + 1, p.stormEnd ?? p.stormStage + 1);
}

/** Storm Guard wants the state at the start of stage k full: at the ETA, and at every grid-up stage of the window. */
function stormGuarded(p: DpProblem, k: number): boolean {
  if (p.stormStage < 0 || k < p.stormStage || k >= stormEndOf(p)) return false;
  return k === p.stormStage || (p.up[k] ?? 1) === 1;
}

function statePenalty(p: DpProblem, k: number, b: number, e: number): number {
  let pen = 0;
  if ((p.trip[k] ?? 0) > 0) pen += p.M * Math.max(0, p.evTargetE - e);
  if (k === p.refillStage) pen += p.M * Math.max(0, (p.refillE ?? 0) - b);
  if (stormGuarded(p, k)) {
    const car = (p.plugged[k] ?? 0) === 1 ? Math.max(0, p.stormEvE - e) : 0;
    pen += p.Ms * (Math.max(0, p.battCap - b) + car);
  }
  return pen;
}

function makeGrid(p: DpProblem): Grid {
  const bLo = Math.min(p.b0, p.up.includes(0) ? p.islandFloorE : p.reserveE);
  const Nb = Math.max(2, p.Nb);
  const awayAll = !p.plugged.includes(1);
  const Ne = awayAll ? 1 : Math.max(2, p.Ne);
  return { bLo, db: (p.battCap - bLo) / (Nb - 1), de: Ne > 1 ? p.evCap / (Ne - 1) : 0, Nb, Ne, eFixed: p.e0 };
}

/** Backward induction; returns the value tables V[k] (k = 0..K) flattened. */
function backward(p: DpProblem, g: Grid): Float64Array {
  const S = g.Nb * g.Ne;
  const need = (p.K + 1) * S;
  if (VBUF.length < need) VBUF = new Float64Array(need);
  const V = VBUF;
  const offK = p.K * S;
  for (let i = 0; i < g.Nb; i++) {
    const b = g.bLo + i * g.db;
    for (let j = 0; j < g.Ne; j++) {
      const e = g.Ne === 1 ? g.eFixed : j * g.de;
      V[offK + i * g.Ne + j] = -p.termB * Math.max(0, b - p.reserveE) - p.termE * e;
    }
  }
  const x = newFlowInput();
  setStatic(x, p);
  const bSet: number[] = [];
  const eSet: number[] = [];
  for (let k = p.K - 1; k >= 0; k--) {
    setStage(x, p, k);
    const trip = p.trip[k] ?? 0;
    const offN = (k + 1) * S;
    const off = k * S;
    for (let i = 0; i < g.Nb; i++) {
      const b = g.bLo + i * g.db;
      for (let j = 0; j < g.Ne; j++) {
        const e = g.Ne === 1 ? g.eFixed : j * g.de;
        x.battE = b;
        x.evE = e;
        actionSets(x, p, k, bSet, eSet);
        let best = Infinity;
        for (const ba of bSet) {
          const act = BATT_ACTIONS[ba] as readonly [number, number];
          x.battMode = x.gridUp ? act[0] : BM.island;
          x.battCmd_kW = act[1] * (act[0] === BM.discharge ? p.battDischarge_kW : p.battCharge_kW);
          for (const code of eSet) {
            x.evMode = EV_ACTION_MODE[code] ?? EM.off;
            x.evChargeCap_kW = Infinity;
            dispatch(x, O);
            const e2 = trip > 0 ? Math.max(0, e - trip) : O[O_EV_E] ?? e;
            const v = stageCost(p, k) + interp(V, offN, g, O[O_BATT_E] ?? b, e2);
            if (v < best) best = v;
          }
        }
        V[off + i * g.Ne + j] = best + statePenalty(p, k, b, e);
      }
    }
  }
  return V;
}

function emptyRollout(): Rollout {
  return { steps: [], batt_kW: [], ev_kW: [], grid_kW: [], soc_pct: [], evSoc_pct: [], battMode: [], evMode: [], socEndE: [],
    evEndE: [], gridIn_kWh: [], cost: 0, totalCost: 0 };
}

/** Simulate a policy forward from the continuous start state with the same dispatch. */
export function rollout(p: DpProblem, policy: (k: number, b: number, e: number, x: FlowInput) => Step, alwaysExport = false, v2h = p.v2hEnabled): Rollout {
  const r = emptyRollout();
  const x = newFlowInput();
  setStatic(x, p);
  x.alwaysExport = alwaysExport;
  x.v2hEnabled = v2h;
  let b = p.b0;
  let e = p.e0;
  for (let k = 0; k < p.K; k++) {
    setStage(x, p, k);
    x.battE = b;
    x.evE = e;
    const s = policy(k, b, e, x);
    x.battMode = x.gridUp ? s.bm : BM.island;
    x.battCmd_kW = s.cmd_kW;
    x.evMode = x.evPlugged ? s.em : EM.away;
    x.evChargeCap_kW = s.evCap_kW;
    dispatch(x, O);
    const trip = p.trip[k] ?? 0;
    const e2 = trip > 0 ? Math.max(0, e - trip) : O[O_EV_E] ?? e;
    const b2 = O[O_BATT_E] ?? b;
    // Charging the plan expects the sun to cover entirely runs as PV-only, so a cloud or a coarser plan step cannot
    // turn it into a grid import: car `charge` → `solar`, battery `charge` → `hold` (PV still charges it).
    const em = x.evMode === EM.charge && (O[6] ?? 0) < 1e-9 && (O[2] ?? 0) > 0 ? EM.solar : x.evMode;
    const bm = x.battMode === BM.charge && (O[5] ?? 0) < 1e-9 ? BM.hold : x.battMode;
    r.steps.push({ bm, cmd_kW: s.cmd_kW, em, evCap_kW: s.evCap_kW });
    r.batt_kW.push((O[O_BATT_IN] ?? 0) - (O[O_BATT_OUT] ?? 0));
    r.ev_kW.push((O[O_EV_IN] ?? 0) - (O[O_EV_OUT] ?? 0));
    r.grid_kW.push((O[O_IMPORT] ?? 0) - (O[O_EXPORT] ?? 0));
    r.soc_pct.push((100 * b) / p.battCap);
    r.evSoc_pct.push((100 * e) / p.evCap);
    const idle = bm === BM.discharge && (O[O_BATT_OUT] ?? 0) < 0.05;
    r.battMode.push(idle ? 'hold' : BATT_MODES[bm] ?? 'self');
    r.evMode.push(EV_MODES[em] ?? 'off');
    r.socEndE.push(b2);
    r.evEndE.push(e2);
    r.gridIn_kWh.push((O[5] ?? 0) * p.dt_h);
    r.cost += ((p.pImp[k] ?? 0) * (O[O_IMPORT] ?? 0) - (p.pExp[k] ?? 0) * (O[O_EXPORT] ?? 0)) * p.dt_h;
    r.totalCost += stageCost(p, k) + statePenalty(p, k, b, e);
    b = b2;
    e = e2;
  }
  return r;
}

export interface Solution extends Rollout {
  value0: number;
}

/** Solve the DP and roll the greedy-on-V policy forward from (b0, e0). */
export function solvePlan(p: DpProblem): Solution {
  const g = makeGrid(p);
  const V = backward(p, g);
  const S = g.Nb * g.Ne;
  const bSet: number[] = [];
  const eSet: number[] = [];
  const policy = (k: number, b: number, e: number, x: FlowInput): Step => {
    x.battE = b;
    x.evE = e;
    actionSets(x, p, k, bSet, eSet);
    const trip = p.trip[k] ?? 0;
    let best = Infinity;
    let bestStep: Step = { bm: x.gridUp ? BM.self : BM.island, cmd_kW: 0, em: EM.off, evCap_kW: Infinity };
    for (const ba of bSet) {
      const act = BATT_ACTIONS[ba] as readonly [number, number];
      const bm = x.gridUp ? act[0] : BM.island;
      const cmd = act[1] * (act[0] === BM.discharge ? p.battDischarge_kW : p.battCharge_kW);
      x.battMode = bm;
      x.battCmd_kW = cmd;
      for (const code of eSet) {
        const em = EV_ACTION_MODE[code] ?? EM.off;
        x.evMode = em;
        x.evChargeCap_kW = Infinity;
        x.battE = b;
        x.evE = e;
        dispatch(x, O);
        const e2 = trip > 0 ? Math.max(0, e - trip) : O[O_EV_E] ?? e;
        const v = stageCost(p, k) + interp(V, (k + 1) * S, g, O[O_BATT_E] ?? b, e2);
        if (v < best - 1e-12) {
          best = v;
          bestStep = { bm, cmd_kW: cmd, em, evCap_kW: Infinity };
        }
      }
    }
    return bestStep;
  };
  const r = rollout(p, policy);
  return { ...r, value0: interp(V, 0, g, p.b0, p.e0) };
}
