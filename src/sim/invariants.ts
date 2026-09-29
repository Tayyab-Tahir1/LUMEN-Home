// Shared physical asserts on one dispatch result (SPEC §5 #2, #3, #5, #6). Returns human-readable violations.
import { FLOW_KEYS } from '../shared/contract';
import { EM, type FlowInput, type FlowResult } from './flows';

const TOL = 1e-9;

export function checkFlows(r: FlowResult, x: FlowInput): string[] {
  const v: string[] = [];
  const f = r.flows;
  for (const k of FLOW_KEYS) if (!(f[k] >= -TOL) || !Number.isFinite(f[k])) v.push(`flow ${k} = ${f[k]}`);
  const pvUsed = f['pv>home'] + f['pv>battery'] + f['pv>ev'] + f['pv>grid'];
  const pvAvail = Math.max(0, x.pv_kW);
  if (Math.abs(pvUsed + r.curtailed - pvAvail) > 1e-9) v.push(`pv split ${pvUsed}+${r.curtailed} ≠ ${pvAvail}`);
  const lhs = pvUsed + r.import + r.battOut + r.evOut;
  const rhs = r.served + r.battIn + r.evIn + r.export;
  if (Math.abs(lhs - rhs) > 1e-9) v.push(`node balance ${lhs} ≠ ${rhs}`);
  const intoHome = f['pv>home'] + f['grid>home'] + f['battery>home'] + f['ev>home'];
  if (Math.abs(intoHome - (Math.max(0, x.demand_kW) - r.unserved)) > 1e-9) v.push(`home ${intoHome} ≠ demand − unserved`);
  if (Math.min(r.import, r.export) > TOL) v.push(`simultaneous import ${r.import} & export ${r.export}`);
  if (Math.min(r.battIn, r.battOut) > TOL) v.push(`battery charges and discharges`);
  if (Math.min(r.evIn, r.evOut) > TOL) v.push(`EV charges and discharges`);
  if ((!x.evPlugged || x.evMode === EM.away) && r.evIn + r.evOut > TOL) v.push('unplugged EV has flows');
  if (!x.gridUp) {
    const gridEdges = f['grid>home'] + f['grid>battery'] + f['grid>ev'] + f['pv>grid'] + f['battery>grid'];
    if (gridEdges > TOL) v.push(`island with grid flows ${gridEdges}`);
    if (r.served > x.backup_kW + TOL) v.push(`served ${r.served} > backup ${x.backup_kW}`);
  }
  if (r.import > x.importLimit_kW + TOL) v.push(`import ${r.import} > limit`);
  if (r.battIn > x.battCharge_kW + TOL || r.battOut > x.battDischarge_kW + TOL) v.push('battery power limit');
  if (r.evIn > x.evCharger_kW + TOL || r.evOut > x.evV2h_kW + TOL) v.push('EV power limit');
  const acOut = f['pv>home'] + f['pv>ev'] + f['pv>grid'] + r.battOut;
  if (acOut > Math.max(x.inverter_kW, pvAvail - f['pv>battery']) + TOL) v.push(`inverter AC ${acOut} > ${x.inverter_kW}`);
  const floor = x.gridUp ? x.battFloorE : x.battIslandFloorE;
  if (r.battOut > TOL && r.battE < floor - 1e-6) v.push(`battery below floor ${r.battE} < ${floor}`);
  if (r.battE > x.battCap + 1e-6 || r.battE < -1e-6) v.push(`battery energy out of range ${r.battE}`);
  if (r.evE > x.evCap + 1e-6 || r.evE < -1e-6) v.push(`EV energy out of range ${r.evE}`);
  if (r.evOut > TOL && r.evE < x.evV2hFloorE - 1e-6) v.push(`V2H below floor ${r.evE}`);
  return v;
}
