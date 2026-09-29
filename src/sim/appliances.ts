// Appliance catalogue per city (SPEC §3.2). Demand shapes are plain data; load.ts evaluates them.
// Calibrated (S2 fixes, A2) so daily household energy lands within ±25 % of SPEC §4 for every city × day type:
// a 2026 efficient base set (A+++ fridge-freezer, 30 W network, LED lighting, laptop office, eco dishwasher) and
// household habits per city (one sauna a week in Helsinki, line-dried laundry in Valencia and Lviv, a gas hob in Lviv,
// a summer-only pool pump in Valencia).
import type { CityId, Tier } from '../shared/contract';

export type Days = 'all' | 'weekday' | 'weekend' | readonly number[];
export type Profile = ReadonlyArray<readonly [minutes: number, kW: number]>;

export type ApplianceModel =
  | { kind: 'constant'; kW: number }
  | { kind: 'duty'; kW: number; onMin: number; periodMin: number }
  | { kind: 'lights' }
  | { kind: 'window'; kW: number; windows: ReadonlyArray<{ from: number; to: number; days: Days }>; months?: readonly number[] }
  | { kind: 'cycle'; profile: Profile; slots: ReadonlyArray<{ at: number; days: Days }> }
  | { kind: 'heat' }
  | { kind: 'dhw' }
  | { kind: 'bursts'; kW: number; minutes: number; from: number; to: number; everyH: number }
  | { kind: 'boiler'; kW: number };

export interface ApplianceSpec {
  id: string;
  name: string;
  icon: string; // lucide-react icon name
  tier: Tier;
  deferrable: boolean;
  jitter: boolean;
  model: ApplianceModel;
}

const COOKING_WINDOWS = [
  { from: 7.25, to: 7.5833, days: 'weekday' },
  { from: 8.5, to: 8.8333, days: 'weekend' },
  { from: 12.5, to: 13.0, days: 'weekend' },
  { from: 18.0, to: 18.75, days: 'all' },
] as const;

const COOKING: ApplianceSpec = {
  id: 'cooking', name: 'Kitchen (hob & oven)', icon: 'cooking-pot', tier: 'essential', deferrable: false, jitter: true,
  model: { kind: 'window', kW: 2.2, windows: COOKING_WINDOWS },
};

/** Lviv cooks on gas: the kitchen's electric load is the kettle, microwave and oven. */
const COOKING_GAS: ApplianceSpec = {
  ...COOKING, name: 'Kitchen (kettle, microwave & oven)', model: { kind: 'window', kW: 1.0, windows: COOKING_WINDOWS },
};

/** Washer with a heat-pump dryer (0.9 + 1.4 kWh); where laundry dries on the line, the washer alone (0.9 kWh). */
const WASHER_DRYER: ApplianceSpec = {
  id: 'washer_dryer', name: 'Washer & dryer', icon: 'washing-machine', tier: 'comfort', deferrable: true, jitter: true,
  model: { kind: 'cycle', profile: [[18, 2.0], [50, 0.3], [12, 0.4], [120, 0.7]], slots: [{ at: 10, days: [3, 6] }] },
};
const WASHER: ApplianceSpec = {
  ...WASHER_DRYER, name: 'Washing machine', model: { kind: 'cycle', profile: [[18, 2.0], [50, 0.3], [12, 0.4]], slots: [{ at: 10, days: [3, 6] }] },
};

const BASE: readonly ApplianceSpec[] = [
  { id: 'fridge', name: 'Fridge & freezer', icon: 'refrigerator', tier: 'critical', deferrable: false, jitter: false,
    model: { kind: 'duty', kW: 0.1, onMin: 10, periodMin: 30 } },
  { id: 'network', name: 'Router, ONT & alarm', icon: 'router', tier: 'critical', deferrable: false, jitter: false,
    model: { kind: 'constant', kW: 0.03 } },
  { id: 'lights', name: 'Lights', icon: 'lightbulb', tier: 'essential', deferrable: false, jitter: false,
    model: { kind: 'lights' } },
  COOKING,
  { id: 'office', name: 'Home office', icon: 'laptop', tier: 'essential', deferrable: false, jitter: false,
    model: { kind: 'window', kW: 0.12, windows: [{ from: 9, to: 17, days: 'weekday' }] } },
  { id: 'dhw', name: 'Hot water', icon: 'shower-head', tier: 'essential', deferrable: false, jitter: false,
    model: { kind: 'dhw' } },
  { id: 'tv', name: 'TV & media', icon: 'tv', tier: 'comfort', deferrable: false, jitter: true,
    model: { kind: 'window', kW: 0.12, windows: [{ from: 19, to: 23, days: 'all' }] } },
  { id: 'dishwasher', name: 'Dishwasher', icon: 'utensils', tier: 'comfort', deferrable: true, jitter: true,
    model: { kind: 'cycle', profile: [[5, 0.1], [14, 1.8], [40, 0.05], [10, 1.8], [21, 0.05]], slots: [{ at: 21, days: 'all' }] } },
  WASHER_DRYER,
];

const SPACE_HEAT: Record<'tallinn' | 'helsinki' | 'valencia', ApplianceSpec> = {
  tallinn: { id: 'space_heat', name: 'Heat pump (floor heating)', icon: 'heater', tier: 'essential', deferrable: false,
    jitter: false, model: { kind: 'heat' } },
  helsinki: { id: 'space_heat', name: 'Ground-source heat pump', icon: 'heater', tier: 'essential', deferrable: false,
    jitter: false, model: { kind: 'heat' } },
  valencia: { id: 'space_heat', name: 'Heat pump / air conditioning', icon: 'air-vent', tier: 'essential', deferrable: false,
    jitter: false, model: { kind: 'heat' } },
};

const SAUNA_PROFILE: Profile = [[60, 7], [60, 3]];

export function appliancesFor(city: CityId): ApplianceSpec[] {
  const list = [...BASE];
  const swap = (id: string, spec: ApplianceSpec): void => {
    const i = list.findIndex((a) => a.id === id);
    if (i >= 0) list[i] = spec;
  };
  if (city === 'valencia' || city === 'lviv') swap('washer_dryer', WASHER);
  if (city === 'lviv') swap('cooking', COOKING_GAS);
  if (city === 'tallinn' || city === 'helsinki' || city === 'valencia') list.splice(4, 0, SPACE_HEAT[city]);
  if (city === 'tallinn') {
    list.push({ id: 'sauna', name: 'Sauna', icon: 'flame', tier: 'comfort', deferrable: false, jitter: true,
      model: { kind: 'cycle', profile: SAUNA_PROFILE, slots: [{ at: 18, days: [6] }] } });
  }
  if (city === 'helsinki') {
    list.push({ id: 'sauna', name: 'Sauna', icon: 'flame', tier: 'comfort', deferrable: false, jitter: true,
      model: { kind: 'cycle', profile: SAUNA_PROFILE, slots: [{ at: 19, days: [6] }] } });
  }
  if (city === 'valencia') {
    list.push({ id: 'pool_pump', name: 'Pool pump', icon: 'waves', tier: 'comfort', deferrable: false, jitter: false,
      model: { kind: 'window', kW: 0.75, windows: [{ from: 11, to: 15, days: 'all' }], months: [6, 7, 8] } });
  }
  if (city === 'lviv') {
    list.splice(2, 0, { id: 'boiler_ctrl', name: 'Gas boiler pump & controls', icon: 'flame', tier: 'critical',
      deferrable: false, jitter: false, model: { kind: 'boiler', kW: 0.12 } });
    list.push({ id: 'well_pump', name: 'Well pump', icon: 'droplets', tier: 'essential', deferrable: false, jitter: false,
      model: { kind: 'bursts', kW: 0.9, minutes: 5, from: 6, to: 23, everyH: 2 } });
  }
  return list;
}

export function daysMatch(days: Days, dow: number): boolean {
  if (days === 'all') return true;
  if (days === 'weekday') return dow >= 1 && dow <= 5;
  if (days === 'weekend') return dow === 0 || dow === 6;
  return days.includes(dow);
}

/** Share of the week on which a day selector is active (used for the "average weekday" history days). */
export function daysShare(days: Days): number {
  if (days === 'all') return 1;
  if (days === 'weekday') return 5 / 7;
  if (days === 'weekend') return 2 / 7;
  return days.length / 7;
}

export function profileKW(profile: Profile, minutesSinceStart: number): number {
  if (minutesSinceStart < 0) return 0;
  let t = 0;
  for (const [mins, kW] of profile) {
    t += mins;
    if (minutesSinceStart < t) return kW;
  }
  return 0;
}

export function profileMinutes(profile: Profile): number {
  return profile.reduce((a, [m]) => a + m, 0);
}
