// Today's energy per source→sink edge, estimated from the day totals in merit order
// (export from solar first, battery charged from solar first, solar serves the home before the car).
import { FLOW_KEYS, type DayTotals, type FlowKey } from '../../../shared/contract';

const pos = (v: number): number => (Number.isFinite(v) && v > 0 ? v : 0);

export type EdgeEnergy = Record<FlowKey, number>;

export function todayEdges(t: DayTotals): EdgeEnergy {
  const e = {} as EdgeEnergy;
  for (const k of FLOW_KEYS) e[k] = 0;
  const pv = pos(t.pv_kWh);
  const home = pos(t.home_kWh);
  const car = pos(t.ev_kWh);
  const battIn = pos(t.battIn_kWh);
  let battOut = pos(t.battOut_kWh);
  const v2h = pos(t.v2h_kWh);

  e['pv>grid'] = Math.min(pos(t.export_kWh), pv);
  e['battery>grid'] = Math.min(battOut, pos(t.export_kWh) - e['pv>grid']);
  battOut -= e['battery>grid'];

  let pvLeft = pv - e['pv>grid'];
  e['pv>battery'] = Math.min(battIn, pvLeft);
  pvLeft -= e['pv>battery'];
  e['grid>battery'] = battIn - e['pv>battery'];

  e['pv>home'] = Math.min(pvLeft, home);
  pvLeft -= e['pv>home'];
  e['pv>ev'] = Math.min(pvLeft, car);

  let homeNeed = home - e['pv>home'];
  e['ev>home'] = Math.min(v2h, homeNeed);
  homeNeed -= e['ev>home'];
  e['battery>home'] = Math.min(battOut, homeNeed);
  homeNeed -= e['battery>home'];
  battOut -= e['battery>home'];

  let carNeed = car - e['pv>ev'];
  e['battery>ev'] = Math.min(battOut, carNeed);
  carNeed -= e['battery>ev'];

  e['grid>home'] = pos(homeNeed);
  e['grid>ev'] = pos(carNeed);
  for (const k of FLOW_KEYS) e[k] = pos(e[k]);
  return e;
}
