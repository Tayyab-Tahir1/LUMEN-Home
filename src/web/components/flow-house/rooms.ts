// Rooms of the illustrated house and the appliances whose state lights their windows.
import type { ApplianceState } from '../../../shared/contract';

export type RoomId = 'kitchen' | 'living' | 'office' | 'bath' | 'bedroom' | 'utility';

export interface RoomDef {
  id: RoomId;
  label: string;
  /** Appliance ids in this room, most representative first. */
  appliances: readonly string[];
}

export const ROOMS: readonly RoomDef[] = [
  { id: 'kitchen', label: 'Kitchen', appliances: ['cooking', 'fridge', 'dishwasher'] },
  { id: 'living', label: 'Living room', appliances: ['tv', 'lights'] },
  { id: 'office', label: 'Home office', appliances: ['office', 'network'] },
  { id: 'bath', label: 'Bathroom & sauna', appliances: ['sauna', 'dhw'] },
  { id: 'bedroom', label: 'Bedrooms', appliances: ['lights'] },
  { id: 'utility', label: 'Utility room', appliances: ['washer_dryer', 'washer', 'dryer', 'dhw', 'boiler_ctrl', 'well_pump', 'pool_pump'] },
];

export type WindowState = 'active' | 'lit' | 'idle' | 'shed';

export interface RoomStatus {
  state: WindowState;
  kW: number;
  /** Appliance a click on this room opens (first present one). */
  focusId: string | null;
  present: ApplianceState[];
}

const ACTIVE_KW = 0.03;

/**
 * Window state: `active` when an appliance in the room draws power, `shed` when Lumen switched one off and nothing
 * else runs, `lit` when the house lights are on after dark, otherwise `idle` (daylight glass).
 */
export function roomStatus(room: RoomDef, appliances: readonly ApplianceState[], dark: boolean): RoomStatus {
  const byId = new Map(appliances.map((a) => [a.id, a]));
  const present = room.appliances.map((id) => byId.get(id)).filter((a): a is ApplianceState => a !== undefined);
  const own = present.filter((a) => a.id !== 'lights');
  const kW = present.reduce((s, a) => s + a.kW, 0);
  const lights = byId.get('lights');
  const lightsOn = lights !== undefined && lights.kW > ACTIVE_KW && lights.status !== 'shed';
  let state: WindowState;
  if (own.some((a) => a.kW > ACTIVE_KW)) state = 'active';
  else if (present.some((a) => a.status === 'shed')) state = 'shed';
  else if (dark && lightsOn) state = 'lit';
  else state = 'idle';
  return { state, kW, focusId: present[0]?.id ?? null, present };
}

/** Outdoor heat pump / AC unit appliance, when the household has one. */
export function outdoorUnit(appliances: readonly ApplianceState[]): ApplianceState | null {
  return appliances.find((a) => a.id === 'space_heat') ?? null;
}
