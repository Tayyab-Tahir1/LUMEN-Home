// Plain-language labels for modes and states used in the drawers.
import type { BattMode, EvMode, Plan } from '../../../shared/contract';
import { localParts } from '../../../shared/format';

export const BATT_MODE: Record<BattMode, string> = {
  self: 'Covering the house',
  hold: 'Holding charge for later',
  charge: 'Charging from the grid while it is cheap',
  discharge: 'Selling to the grid at a good price',
  island: 'Powering the home during the outage',
};

const FULL_SOC_PCT = 99;
const IDLE_KW = 0.05;

/**
 * The battery drawer's mode line. `BATT_MODE.self` ("Covering the house") is misleading once the battery is full
 * and drawing nothing — there is nothing left to cover with, it is just topped up and waiting (M1).
 */
export function batteryModeText(mode: BattMode, kW: number, soc_pct: number, gridUp: boolean): string {
  const full = mode === 'self' && Math.abs(kW) < IDLE_KW && soc_pct >= FULL_SOC_PCT;
  if (!full) return BATT_MODE[mode];
  return gridUp ? 'Full · ready for the evening' : 'Full';
}

export const EV_MODE: Record<EvMode, string> = {
  away: 'On the road',
  off: 'Plugged in, waiting for a cheaper hour',
  solar: 'Charging from surplus solar',
  charge: 'Charging',
  v2h: 'Powering the house',
};

/** "charging +2.4 kW" / "discharging −1.8 kW" / "idle" (brand sign convention). */
export function powerVerb(kW: number, positive: string, negative: string): string {
  if (Math.abs(kW) < 0.05) return 'idle';
  return kW > 0 ? positive : negative;
}

export interface Window {
  t0: number;
  t1: number;
  kW: number;
}

/** Upcoming car charging windows from the plan (consecutive charge / solar steps merged). */
export function chargeWindows(plan: Plan, from_ms: number, limit = 3): Window[] {
  const step = plan.step_min * 60_000;
  const out: Window[] = [];
  plan.evMode.forEach((m, k) => {
    const t0 = plan.t0_ms + k * step;
    if (t0 + step <= from_ms) return;
    const charging = m === 'charge' || m === 'solar';
    if (!charging) return;
    const kW = plan.ev_kW[k] ?? 0;
    const last = out[out.length - 1];
    if (last && last.t1 === t0) {
      last.t1 = t0 + step;
      last.kW = Math.max(last.kW, kW);
    } else out.push({ t0, t1: t0 + step, kW });
  });
  return out.slice(0, limit);
}

/** Departure choices every 15 min from 05:00 to 11:00 (24-hour), always including the current value. */
export function departureOptions(current: string): string[] {
  const out: string[] = [];
  for (let m = 5 * 60; m <= 11 * 60; m += 15) out.push(`${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`);
  if (!out.includes(current)) out.push(current);
  return out.sort();
}

/** "Today" / "Tomorrow" / weekday for a timestamp relative to now, in the household's time. */
export function dayTag(ts_ms: number, now_ms: number, utcOffset_min: number): string {
  const a = localParts(ts_ms, utcOffset_min);
  const b = localParts(now_ms, utcOffset_min);
  const days = Math.round((Date.UTC(a.year, a.month - 1, a.day) - Date.UTC(b.year, b.month - 1, b.day)) / 86_400_000);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][a.weekday] ?? '';
}
