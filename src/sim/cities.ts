// Household presets per city (SPEC §4), PVGIS v5.3 monthly yields, climate and tariff parameters (SPEC §3.3).
import type { CityId, DayType, Household } from '../shared/contract';

export type Season = 'winter' | 'equinox' | 'summer';

export interface SpotParams {
  kind: 'spot';
  base: Record<Season, number>; // €/kWh
  margin: number; // seller margin €/kWh
  network: (weekday: boolean, hour: number) => number; // €/kWh
  fees: number; // excise / tax €/kWh
  vat: number; // multiplier
  exportMargin: number; // export = spot − margin
}
export interface PvpcParams {
  kind: 'pvpc';
  p1: number;
  p2: number;
  p3: number;
  shapeAmp: number;
  export: number;
  limitPeak_kW: number; // P1/P2
  limitValley_kW: number; // P3
}
export interface TwoZoneParams {
  kind: 'twozone';
  day: number;
  night: number;
  nightFrom: number;
  nightTo: number;
  export: number;
}
export type TariffParams = SpotParams | PvpcParams | TwoZoneParams;

export interface HeatSpec {
  kind: 'air' | 'ground' | 'split' | 'gas';
  UA: number; // kW/K
  Qmax_kW: number; // thermal
  resistive_kW: number; // backup heater beyond Qmax
  cools: boolean;
  /** Share of solar gain let in once the house is warm (exterior roller shutters down); absent = no shading. */
  shade?: number;
}
export interface DhwSpec {
  el_kW: number;
  cop: number;
  kWhThPerDay: number;
}
export interface CityConfig {
  id: CityId;
  household: Household;
  tilt_deg: number;
  pvgis: readonly number[]; // kWh/kWp, Jan→Dec
  tempMonthly: readonly number[]; // °C, Jan→Dec
  tempAmp: number; // typical diurnal half-range for history months
  dayTemp: Record<DayType, { mean: number; amp: number }>;
  homeRef_kWhPerDay: Record<Season, number>; // SPEC §4 reference (no EV)
  reserve_pct: number;
  tariff: TariffParams;
  heat: HeatSpec;
  dhw: DhwSpec;
  ev: { kmPerWeekday: number; departure: string; returnHour: number };
  degCost: { battery: number; ev: number }; // per kWh per direction, local currency
  /** Local hours of known scheduled outages in the winter scenario (Lviv queues), [start, end) pairs. */
  winterQueue: ReadonlyArray<readonly [number, number]>;
}

const eeNetwork = (weekday: boolean, h: number): number => (weekday && h >= 7 && h < 22 ? 0.06 : 0.035);
const fiTransfer = (): number => 0.047;

export const CITIES: Record<CityId, CityConfig> = {
  tallinn: {
    id: 'tallinn',
    household: {
      city: 'tallinn', currency: 'EUR', tz: 'Europe/Tallinn', lat: 59.39, lon: 24.68,
      family: 'Tamm family (4)', suburb: 'Nõmme, Tallinn', house: '165 m² detached house, built 2009',
      heating: 'Air-to-water heat pump, underfloor heating',
      pv_kWp: 10, inverter_kW: 10, backup_kW: 10, importLimit_kW: 17,
      battery: { cap_kWh: 15, charge_kW: 8, discharge_kW: 8, rte_pct: 90, chem: 'LFP' },
      ev: { model: 'VW ID.4 Pro', cap_kWh: 77, charger_kW: 11, v2h_kW: 7, kWhPerKm: 0.17 },
      tariff: { name: 'Nord Pool spot + Elektrilevi network', exportScheme: 'Nord Pool spot − €0.003/kWh', fixed_perMonth: 12 },
    },
    tilt_deg: 35,
    pvgis: [16, 40, 93, 123, 144, 139, 134, 114, 81, 46, 15, 10],
    tempMonthly: [-3.5, -4, -1, 5, 11, 15, 18, 16.5, 12, 6.5, 1.5, -1.5],
    tempAmp: 4,
    dayTemp: { average: { mean: 11, amp: 4 }, summer: { mean: 19, amp: 5 }, winter: { mean: -8, amp: 2 } },
    homeRef_kWhPerDay: { winter: 44, equinox: 17, summer: 11 },
    reserve_pct: 20,
    tariff: {
      kind: 'spot', base: { winter: 0.12, equinox: 0.085, summer: 0.07 }, margin: 0.004,
      network: eeNetwork, fees: 0.016, vat: 1.24, exportMargin: 0.003,
    },
    heat: { kind: 'air', UA: 0.17, Qmax_kW: 7, resistive_kW: 6, cools: false },
    dhw: { el_kW: 1.2, cop: 2.5, kWhThPerDay: 6 },
    ev: { kmPerWeekday: 45, departure: '07:45', returnHour: 17.75 },
    degCost: { battery: 0.025, ev: 0.04 },
    winterQueue: [],
  },
  helsinki: {
    id: 'helsinki',
    household: {
      city: 'helsinki', currency: 'EUR', tz: 'Europe/Helsinki', lat: 60.24, lon: 24.95,
      family: 'Virtanen family (4)', suburb: 'Pakila, Helsinki', house: '150 m² detached house, built 1998',
      heating: 'Ground-source heat pump',
      pv_kWp: 9, inverter_kW: 11.5, backup_kW: 11.5, importLimit_kW: 17,
      battery: { cap_kWh: 13.5, charge_kW: 11.5, discharge_kW: 11.5, rte_pct: 89, chem: 'LFP' },
      ev: { model: 'Kia EV9', cap_kWh: 96, charger_kW: 11, v2h_kW: 9, kWhPerKm: 0.21 },
      tariff: { name: 'Nord Pool spot + Helen network', exportScheme: 'Nord Pool spot − €0.003/kWh', fixed_perMonth: 15 },
    },
    tilt_deg: 40,
    pvgis: [16, 35, 89, 119, 147, 143, 145, 121, 84, 48, 16, 11],
    tempMonthly: [-4, -4.5, -1.5, 4, 10.5, 15, 18, 16.5, 11.5, 6, 1.5, -2],
    tempAmp: 4,
    dayTemp: { average: { mean: 11, amp: 4 }, summer: { mean: 19, amp: 5 }, winter: { mean: -10, amp: 2 } },
    homeRef_kWhPerDay: { winter: 38, equinox: 16, summer: 11 },
    reserve_pct: 20,
    tariff: {
      kind: 'spot', base: { winter: 0.09, equinox: 0.05, summer: 0.035 }, margin: 0.005,
      network: fiTransfer, fees: 0.0225, vat: 1.255, exportMargin: 0.003,
    },
    heat: { kind: 'ground', UA: 0.15, Qmax_kW: 8, resistive_kW: 6, cools: false },
    dhw: { el_kW: 1.0, cop: 3.0, kWhThPerDay: 6 },
    ev: { kmPerWeekday: 40, departure: '07:45', returnHour: 17.75 },
    degCost: { battery: 0.025, ev: 0.04 },
    winterQueue: [],
  },
  valencia: {
    id: 'valencia',
    household: {
      city: 'valencia', currency: 'EUR', tz: 'Europe/Madrid', lat: 39.57, lon: -0.53,
      family: 'García Ribera family (4)', suburb: 'La Eliana, Valencia', house: '140 m² terraced chalet',
      heating: 'Split heat pump (heating and cooling)',
      pv_kWp: 5.5, inverter_kW: 6, backup_kW: 5, importLimit_kW: 5.75,
      battery: { cap_kWh: 10, charge_kW: 5, discharge_kW: 5, rte_pct: 92, chem: 'LFP' },
      ev: { model: 'Renault 5 E-Tech', cap_kWh: 52, charger_kW: 7.4, v2h_kW: 5, kWhPerKm: 0.15 },
      tariff: { name: 'PVPC 2.0TD', exportScheme: 'Simplified compensation €0.05/kWh, capped at the energy term', fixed_perMonth: 22 },
    },
    tilt_deg: 30,
    pvgis: [117, 116, 140, 145, 157, 155, 162, 157, 138, 127, 109, 108],
    tempMonthly: [11.5, 12.5, 14.5, 16.5, 19.5, 23.5, 26, 26.5, 24, 20, 15.5, 12.5],
    tempAmp: 5,
    dayTemp: { average: { mean: 21, amp: 5 }, summer: { mean: 27, amp: 5 }, winter: { mean: 10, amp: 5 } },
    homeRef_kWhPerDay: { winter: 12, equinox: 9, summer: 16 },
    reserve_pct: 10,
    tariff: { kind: 'pvpc', p1: 0.24, p2: 0.16, p3: 0.1, shapeAmp: 0.12, export: 0.05, limitPeak_kW: 5.75, limitValley_kW: 9.2 },
    heat: { kind: 'split', UA: 0.14, Qmax_kW: 5, resistive_kW: 0, cools: true, shade: 0.3 },
    // Warmer mains water (~17 °C vs ~8 °C up north) and an aerotermia tank with SCOP 3.5.
    dhw: { el_kW: 0.5, cop: 3.5, kWhThPerDay: 5 },
    ev: { kmPerWeekday: 30, departure: '07:45', returnHour: 17.75 },
    degCost: { battery: 0.025, ev: 0.04 },
    winterQueue: [],
  },
  lviv: {
    id: 'lviv',
    household: {
      city: 'lviv', currency: 'UAH', tz: 'Europe/Kyiv', lat: 49.9, lon: 23.96,
      family: 'Melnyk family (4)', suburb: 'Briukhovychi, Lviv', house: '170 m² detached house',
      heating: 'Gas boiler, electric water heater',
      pv_kWp: 6, inverter_kW: 8, backup_kW: 8, importLimit_kW: 11,
      battery: { cap_kWh: 16, charge_kW: 8, discharge_kW: 8, rte_pct: 91, chem: 'LFP' },
      ev: { model: 'Nissan Leaf e+', cap_kWh: 59, charger_kW: 6.6, v2h_kW: 6, kWhPerKm: 0.16 },
      tariff: { name: 'Two-zone household tariff', exportScheme: 'No export compensation', fixed_perMonth: 0 },
    },
    tilt_deg: 35,
    pvgis: [40, 57, 94, 114, 124, 125, 132, 130, 107, 84, 44, 33],
    tempMonthly: [-3.5, -2.5, 2, 8.5, 14, 17, 19, 18.5, 13.5, 8.5, 3, -1.5],
    tempAmp: 6,
    dayTemp: { average: { mean: 13, amp: 6 }, summer: { mean: 22, amp: 6 }, winter: { mean: -4, amp: 3 } },
    homeRef_kWhPerDay: { winter: 13, equinox: 9, summer: 8 },
    reserve_pct: 40,
    tariff: { kind: 'twozone', day: 4.32, night: 2.16, nightFrom: 23, nightTo: 7, export: 0 },
    heat: { kind: 'gas', UA: 0.16, Qmax_kW: 15, resistive_kW: 0, cools: false },
    dhw: { el_kW: 1.5, cop: 1.0, kWhThPerDay: 3 }, // 80 L e-boiler
    ev: { kmPerWeekday: 35, departure: '07:45', returnHour: 17.75 },
    degCost: { battery: 0.025 * 48, ev: 0.04 * 48 },
    winterQueue: [[9, 13], [19, 23]],
  },
};

export const CITY_IDS: readonly CityId[] = ['tallinn', 'helsinki', 'valencia', 'lviv'];

/** Nord Pool / climate season of a month (1..12). */
export function seasonOf(month: number): Season {
  if (month <= 2 || month >= 11) return 'winter';
  if (month >= 5 && month <= 8) return 'summer';
  return 'equinox';
}

/** Monthly mean temperature interpolated to a day of year (smooth year cycle). */
export function climateTemp(cfg: CityConfig, month: number, day: number, daysInMonth: number): number {
  const pos = month - 1 + (day - 0.5) / daysInMonth - 0.5; // months, 0 = mid-January
  const i0 = Math.floor(pos);
  const f = pos - i0;
  const a = cfg.tempMonthly[(i0 + 12) % 12] ?? 0;
  const b = cfg.tempMonthly[(i0 + 13) % 12] ?? 0;
  return a + (b - a) * f;
}
