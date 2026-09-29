// Single-zone RC house and heat-pump electrical demand (SPEC §3.2). COP/EER apply ONLY here.
import type { HeatSpec } from './cities';

export const C_KWH_PER_K = 12;
export const T_HEAT = 21;
export const T_COOL = 25;
const GROUND_BRINE_C = 4.2;
const EER = 3.2;

/** Above this indoor temperature a house with exterior shutters closes them against the sun. */
export const T_SHADE = 23;

export function solarGain_kW(poa_kWm2: number, spec?: HeatSpec, tIn = 0): number {
  const shade = spec?.shade !== undefined && tIn > T_SHADE ? spec.shade : 1;
  return 0.35 + 1.5 * shade * poa_kWm2;
}

export function cop(spec: HeatSpec, ambient_C: number): number {
  if (spec.kind === 'ground') return (0.45 * 308) / (35 - GROUND_BRINE_C);
  return Math.min(5.5, Math.max(1.5, (0.45 * 308) / Math.max(1e-6, 35 - ambient_C)));
}

export interface HeatDemand {
  q_kW: number; // thermal, + heating / − cooling
  el_kW: number; // electrical draw (0 for gas)
  cooling: boolean;
}

/** Controller Q = clamp(UA(Tset − Tout) − Qgain + 2(Tset − Tin), 0, Qmax) plus resistive top-up; cooling mirrored. */
export function heatDemand(spec: HeatSpec, tIn: number, tOut: number, poa: number, heatSet: number | null): HeatDemand {
  const gain = solarGain_kW(poa, spec, tIn);
  if (heatSet !== null) {
    const need = spec.UA * (heatSet - tOut) - gain + 2 * (heatSet - tIn);
    if (need > 0) {
      const hp = Math.min(need, spec.Qmax_kW);
      const res = Math.min(Math.max(0, need - spec.Qmax_kW), spec.resistive_kW);
      const el = spec.kind === 'gas' ? 0 : hp / cop(spec, tOut) + res;
      return { q_kW: hp + res, el_kW: el, cooling: false };
    }
  }
  if (spec.cools) {
    const need = spec.UA * (tOut - T_COOL) + gain + 2 * (tIn - T_COOL);
    if (need > 0) {
      const q = Math.min(need, spec.Qmax_kW);
      return { q_kW: -q, el_kW: q / EER, cooling: true };
    }
  }
  return { q_kW: 0, el_kW: 0, cooling: false };
}

/** Explicit Euler step of C·dTin/dt = Q + Qgain − UA(Tin − Tout); dt ≤ 1 h keeps it stable (τ ≈ 70 h). */
export function stepThermal(spec: HeatSpec, tIn: number, tOut: number, poa: number, qDelivered: number, dt_h: number): number {
  const dT = (qDelivered + solarGain_kW(poa, spec, tIn) - spec.UA * (tIn - tOut)) / C_KWH_PER_K;
  return tIn + dT * dt_h;
}

/** Initial indoor temperature: heating setpoint if the house needs heat, else free-floating up to the cooling setpoint. */
export function initialIndoor(spec: HeatSpec, tOutMean: number): number {
  const free = tOutMean + 0.6 / spec.UA;
  if (free < T_HEAT) return T_HEAT;
  return spec.cools ? Math.min(T_COOL, free) : Math.min(26, free);
}
