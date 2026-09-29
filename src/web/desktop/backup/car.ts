// Car-as-backup arithmetic: range left at the floor, energy the house may draw, and whether the car can help now.
import type { SimSnapshot } from '../../../shared/contract';
import { formatPercent, localParts } from '../../../shared/format';

/** The engine only counts the car when more than this much energy sits above the floor. */
const MIN_USABLE_KWH = 0.5;

/** Driving range a state of charge leaves, rounded to 5 km ("leaves about 135 km of range"). */
export function kmOfRange(pct: number, cap_kWh: number, kWhPerKm: number): number {
  if (!(kWhPerKm > 0) || !(cap_kWh > 0)) return 0;
  const km = ((Math.max(0, pct) / 100) * cap_kWh) / kWhPerKm;
  return Math.round(km / 5) * 5;
}

/** Energy the house may take from the car before it reaches the floor. */
export function carAvailableKwh(soc_pct: number, floor_pct: number, cap_kWh: number): number {
  return Math.max(0, ((soc_pct - floor_pct) / 100) * cap_kWh);
}

export type CarBackupState = 'ready' | 'off' | 'away' | 'atFloor';

/** Mirrors the engine's rule for counting the car in the autonomy numbers. */
export function carBackupState(ev: SimSnapshot['ev']): CarBackupState {
  if (!ev.v2hEnabled) return 'off';
  if (!ev.plugged) return 'away';
  if (carAvailableKwh(ev.soc_pct, ev.v2hFloor_pct, ev.cap_kWh) <= MIN_USABLE_KWH) return 'atFloor';
  return 'ready';
}

/** Why the "With the car" number equals the shedding number, or null when the car is counted. */
export function carNote(state: CarBackupState, floor_pct: number): string | null {
  switch (state) {
    case 'ready':
      return null;
    case 'off':
      return 'Car backup is switched off.';
    case 'away':
      return 'The car is away. It joins when plugged in.';
    case 'atFloor':
      return `The car is at its ${formatPercent(floor_pct)} floor.`;
  }
}

/** Winter derates real-world km/kWh by the same margin the engine's commute guard applies to trip energy
 *  (`evsched.ts` `WINTER_TRIP_FACTOR`). Read from the snapshot's own clock — no sim import from web code. */
const WINTER_RANGE_FACTOR = 1.3;
function isWinterMonth(month: number): boolean {
  return month <= 2 || month >= 11;
}

export interface CommuteFloor {
  /** Km the effective floor itself represents (energy above zero, at the season's real-world km/kWh). */
  km: number;
  /** Tomorrow's weekday commute distance, or null when no trip starts within 24 h. */
  tripKm: number | null;
  /** The commute guard lifted the floor above the owner's slider setting. */
  guarded: boolean;
  effectivePct: number;
}

/** What the "Never below" floor keeps for tomorrow's drive (INT-C item 3). */
export function commuteFloor(snap: SimSnapshot, cap_kWh: number, kWhPerKm: number): CommuteFloor {
  const { ev } = snap;
  const winter = isWinterMonth(localParts(snap.ts_ms, snap.utcOffset_min).month);
  const rangeKWhPerKm = kWhPerKm * (winter ? WINTER_RANGE_FACTOR : 1);
  return {
    km: kmOfRange(ev.v2hFloorEffective_pct, cap_kWh, rangeKWhPerKm),
    tripKm: ev.nextTrip_km,
    guarded: ev.v2hFloorEffective_pct > ev.v2hFloor_pct + 0.05,
    effectivePct: ev.v2hFloorEffective_pct,
  };
}
