// Formula-built reference state (Tallinn, average day, Wed 23 Sep 2026 18:30 EEST) for UI work and tests.
// Deliberately independent of the engine: simple closed-form curves, every contract field populated.
import {
  FLOW_KEYS,
  type ApplianceState,
  type Autonomy,
  type DayTotals,
  type Flows,
  type Household,
  type Settings,
  type SimSlowState,
  type SimSnapshot,
  type Source,
  type Tier,
} from './contract';
import { fixtureBill, fixtureChat, fixtureDays, fixtureDecisions, fixtureEvents, fixtureMonths } from './fixtureHistory';
import { buildForecast, buildPlan, fixtureExportPrice, fixtureImportPrice, TALLINN_OFFSET_MIN } from './fixtureCurves';

export const FIXTURE_TS = Date.UTC(2026, 8, 23, 15, 30); // 18:30 local (UTC+3)
export { TALLINN_OFFSET_MIN };
const MIN = 60_000;
const HOUR = 3_600_000;

/** Epoch ms for a Tallinn local wall time on 23 Sep 2026 + dayOffset. */
export const tallinnAt = (dayOffset: number, hour: number, minute = 0): number =>
  Date.UTC(2026, 8, 23 + dayOffset, hour, minute) - TALLINN_OFFSET_MIN * MIN;

export function emptyFlows(): Flows {
  const f = {} as Flows;
  for (const k of FLOW_KEYS) f[k] = 0;
  return f;
}

export function fixtureHousehold(): Household {
  return {
    city: 'tallinn', currency: 'EUR', tz: 'Europe/Tallinn', lat: 59.39, lon: 24.68,
    family: 'Tamm family', suburb: 'Nõmme, Tallinn', house: '165 m² detached house, built 2009',
    heating: 'Air-to-water heat pump with underfloor heating',
    pv_kWp: 10, inverter_kW: 10, backup_kW: 10, importLimit_kW: 17,
    battery: { cap_kWh: 15, charge_kW: 8, discharge_kW: 8, rte_pct: 90, chem: 'LFP' },
    ev: { model: 'VW ID.4 Pro', cap_kWh: 77, charger_kW: 11, v2h_kW: 7, kWhPerKm: 0.17 },
    tariff: { name: 'Nord Pool spot + Elektrilevi network', exportScheme: 'Spot price minus 0.3 c/kWh', fixed_perMonth: 12 },
  };
}

export function fixtureSettings(): Settings {
  return {
    strategy: 'smart', reserve_pct: 20, evTarget_pct: 80, evDeparture_hhmm: '07:45',
    v2hEnabled: true, v2hFloor_pct: 30, stormGuard: true, stormEvTarget_pct: 90, shedGoal: 'sunrise', evStayHomeInOutage: false,
    overrides: {},
  };
}

type ApplianceRow = [id: string, name: string, icon: string, tier: Tier, deferrable: boolean,
  kW: number, status: ApplianceState['status'], today_kWh: number];

const APPLIANCES: ApplianceRow[] = [
  ['fridge', 'Fridge', 'refrigerator', 'critical', false, 0.12, 'on', 1.1],
  ['network', 'Router & alarm', 'router', 'critical', false, 0.04, 'on', 0.7],
  ['lights', 'Lights', 'lamp', 'essential', false, 0.18, 'on', 0.9],
  ['cooking', 'Cooking', 'cooking-pot', 'essential', false, 2.2, 'on', 1.6],
  ['office', 'Home office', 'laptop', 'essential', false, 0, 'idle', 1.2],
  ['space_heat', 'Heat pump', 'heater', 'essential', false, 0.84, 'on', 3.0],
  ['dhw', 'Hot water', 'shower-head', 'essential', true, 0.52, 'on', 1.6],
  ['tv', 'TV & media', 'tv', 'comfort', false, 0, 'idle', 0.2],
  ['dishwasher', 'Dishwasher', 'utensils', 'comfort', true, 0, 'deferred', 0],
  ['washer', 'Washing machine', 'washing-machine', 'comfort', true, 0, 'idle', 0.9],
  ['dryer', 'Heat-pump dryer', 'wind', 'comfort', true, 0, 'idle', 1.4],
  ['sauna', 'Sauna', 'flame', 'comfort', false, 0, 'idle', 0],
];

/** Pro-rata split of each appliance's draw by the home supply mix (sums exactly to kW). */
export function splitBySource(kW: number, flows: Flows): Record<Source, number> {
  const supply = { pv: flows['pv>home'], grid: flows['grid>home'], battery: flows['battery>home'], ev: flows['ev>home'] };
  const total = supply.pv + supply.grid + supply.battery + supply.ev;
  if (total <= 0 || kW <= 0) return { pv: 0, grid: 0, battery: 0, ev: 0 };
  const pv = (kW * supply.pv) / total;
  const grid = (kW * supply.grid) / total;
  const ev = (kW * supply.ev) / total;
  return { pv, grid, ev, battery: kW - pv - grid - ev };
}

function appliances(flows: Flows): ApplianceState[] {
  return APPLIANCES.map(([id, name, icon, tier, deferrable, kW, status, today_kWh]) => ({
    id, name, icon, tier, deferrable, demand_kW: kW, kW, status, src_kW: splitBySource(kW, flows), today_kWh,
  }));
}

function totals(t: Omit<DayTotals, 'selfSufficiency_pct' | 'selfConsumption_pct'>): DayTotals {
  const used = t.home_kWh + t.ev_kWh;
  return {
    ...t,
    selfSufficiency_pct: Math.round(((used - t.import_kWh) / used) * 1000) / 10,
    selfConsumption_pct: Math.round(((t.pv_kWh - t.export_kWh) / t.pv_kWh) * 1000) / 10,
  };
}

function autonomy(): Autonomy {
  return {
    computed_ms: FIXTURE_TS, goal: 'sunrise', goal_ms: tallinnAt(1, 8, 6),
    asIs_h: 7.4, shed_h: 14.2, shedEv_h: 51.5,
    level: [0, 3, 2], reaches: [false, true, true],
    shedIds: ['dishwasher', 'washer', 'dryer', 'tv', 'sauna'],
  };
}

export function mockSnapshot(): SimSnapshot {
  const flows = emptyFlows();
  flows['pv>home'] = 0.9;
  flows['battery>home'] = 2.6;
  flows['grid>home'] = 0.4;
  const demand = 3.9;
  return {
    seq: 1, slowRev: 1, ts_ms: FIXTURE_TS, utcOffset_min: TALLINN_OFFSET_MIN, localHour: 18.5,
    speed: 60, paused: false, city: 'tallinn', currency: 'EUR', dayType: 'average',
    weather: 'partly', weatherOverride: null,
    env: {
      sunElev_deg: 4.1, ambient_C: 10.4, indoor_C: 21.2, clearness: 0.55,
      sunrise_ms: tallinnAt(0, 7, 5), sunset_ms: tallinnAt(0, 19, 14), snowOnPanels: false,
    },
    grid: { up: true, net_kW: 0.4, importLimit_kW: 17, outage: null, storm: null, spike: null },
    price: {
      import_perKWh: fixtureImportPrice(FIXTURE_TS), export_perKWh: fixtureExportPrice(FIXTURE_TS),
      period: 'spot', nextChange_ms: FIXTURE_TS + 15 * MIN,
    },
    pv: { kW: 0.9, avail_kW: 0.9, curtailed_kW: 0, kWp: 10 },
    battery: { soc_pct: 55, kWh: 8.25, cap_kWh: 15, kW: -2.6, max_kW: 8, reserve_pct: 20, mode: 'self' },
    ev: {
      plugged: true, soc_pct: 62, kWh: 47.74, cap_kWh: 77, kW: 0, mode: 'off', target_pct: 80,
      departure_ms: tallinnAt(1, 7, 45), v2hEnabled: true, v2hFloor_pct: 30, model: 'VW ID.4 Pro',
      // Tomorrow's 45 km commute × 0.17 kWh/km × 1.3 ≈ 9.9 kWh is well under the 30 % owner floor (23.1 kWh), so
      // the commute guard does not lift it here; the departure is inside the next 24 h.
      v2hFloorEffective_pct: 30, nextTrip_km: 45,
    },
    home: { demand_kW: demand, served_kW: demand, shed_kW: 0, unserved_kW: 0, backupLimit_kW: 10 },
    flows_kW: flows,
    appliances: appliances(flows),
    today: totals({
      pv_kWh: 26.4, curtailed_kWh: 0, home_kWh: 12.6, ev_kWh: 9.6, import_kWh: 13.1, export_kWh: 14.7,
      battIn_kWh: 9.8, battOut_kWh: 7.2, v2h_kWh: 0, unserved_kWh: 0, cost: 1.09,
    }),
    todayBaseline: totals({
      pv_kWh: 26.4, curtailed_kWh: 0, home_kWh: 12.6, ev_kWh: 9.6, import_kWh: 14.2, export_kWh: 13.2,
      battIn_kWh: 11.1, battOut_kWh: 5.9, v2h_kWh: 0, unserved_kWh: 0, cost: 2.46,
    }),
    baselineLive: { soc_pct: 38, evSoc_pct: 71, grid_kW: 1.1, unserved_kW: 0 },
    autonomy: autonomy(),
    headline: { text: 'Car charging moved to 01:00. Saves €1.54 tonight.', decisionId: 'd-0923-1830-ev' },
  };
}

export function mockSlow(): SimSlowState {
  const settings = fixtureSettings();
  const forecast = buildForecast(FIXTURE_TS);
  return {
    rev: 1,
    household: fixtureHousehold(),
    settings,
    forecast,
    plan: buildPlan(FIXTURE_TS, forecast, settings),
    decisions: fixtureDecisions(),
    bill: fixtureBill(),
    months: fixtureMonths(),
    days: fixtureDays(),
    events: fixtureEvents(),
    chat: fixtureChat(FIXTURE_TS - 2 * HOUR),
  };
}
