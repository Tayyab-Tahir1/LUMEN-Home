// Closed-form Tallinn curves behind the reference state: PV bell, household load, Nord Pool-shaped prices,
// and a rule-based 36 h plan. Simple on purpose; the engine (src/sim) replaces all of this with real models.
import type { BattMode, EvMode, Forecast, Plan, Series, Settings } from './contract';

export const TALLINN_OFFSET_MIN = 180; // EEST
const MIN = 60_000;
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const OFFSET_MS = TALLINN_OFFSET_MIN * MIN;
const FIXTURE_DAY = Math.floor((Date.UTC(2026, 8, 23, 15, 30) + OFFSET_MS) / DAY);

const bump = (h: number, mu: number, sigma: number): number => Math.exp(-((h - mu) ** 2) / (2 * sigma * sigma));
const localHour = (t: number): number => (((t + OFFSET_MS) / HOUR) % 24 + 24) % 24;
const dayIndex = (t: number): number => Math.floor((t + OFFSET_MS) / DAY) - FIXTURE_DAY;
const isWeekday = (t: number): boolean => {
  const wd = new Date(t + OFFSET_MS).getUTCDay();
  return wd >= 1 && wd <= 5;
};
const round = (v: number, d = 3): number => Math.round(v * 10 ** d) / 10 ** d;

// sunrise, sunset (local hours) and clear-ish peak kW for 23, 24, 25 Sep
const SUN: Array<[rise: number, set: number, peak: number]> = [
  [7.08, 19.23, 3.8],
  [7.12, 19.18, 3.6],
  [7.15, 19.13, 3.4],
];

export function fixturePv(t: number): number {
  const day = SUN[Math.min(SUN.length - 1, Math.max(0, dayIndex(t)))] ?? SUN[0]!;
  const [rise, set, peak] = day;
  const h = localHour(t);
  if (h <= rise || h >= set) return 0;
  return round(peak * Math.sin((Math.PI * (h - rise)) / (set - rise)) ** 1.1);
}

export function fixtureLoad(t: number): number {
  const h = localHour(t);
  const office = h >= 9 && h < 17 && isWeekday(t) ? 0.2 : 0;
  return round(0.75 + 1.5 * bump(h, 7.3, 0.5) + 2.4 * bump(h, 18.4, 0.6) + 0.9 * bump(h, 20.5, 1.5) + office);
}

/** Equinox-shaped Estonian day-ahead spot (€/kWh). */
function spot(t: number): number {
  const h = localHour(t);
  const shape = 1 + 0.35 * bump(h, 8, 1.3) + 0.55 * bump(h, 18.5, 1.8) - 0.25 * bump(h, 13, 2.5) - 0.25 * bump(h, 3.5, 2.5);
  return 0.085 * shape * (isWeekday(t) ? 1 : 0.88);
}

/** Tallinn import price incl. network, excise and 24 % VAT (SPEC §3.3). */
export function fixtureImportPrice(t: number): number {
  const h = localHour(t);
  const network = isWeekday(t) && h >= 7 && h < 22 ? 0.06 : 0.035;
  return round((spot(t) + 0.004 + network + 0.016) * 1.24, 4);
}

export function fixtureExportPrice(t: number): number {
  return round(spot(t) - 0.003, 4);
}

function fixtureTemp(t: number): number {
  return round(11 + 4 * Math.cos((2 * Math.PI * (localHour(t) - 15)) / 24), 1);
}

function series(t0: number, stepMin: number, n: number, fn: (t: number, i: number) => [number, number, number]): Series {
  const s: Series = { t0_ms: t0, step_min: stepMin, p10: [], p50: [], p90: [] };
  for (let i = 0; i < n; i++) {
    const [p10, p50, p90] = fn(t0 + i * stepMin * MIN, i);
    s.p10.push(p10);
    s.p50.push(p50);
    s.p90.push(p90);
  }
  return s;
}

export function buildForecast(t0: number): Forecast {
  const n = 144;
  const priceKnownUntil = Date.UTC(2026, 8, 24, 21, 0); // end of Thu 24 Sep local
  const times = Array.from({ length: n }, (_, i) => t0 + i * 15 * MIN);
  return {
    issued_ms: t0,
    pv_kW: series(t0, 15, n, (t) => {
      const p = fixturePv(t);
      return [round(p * 0.45), p, round(Math.min(9.6, p * 1.35))];
    }),
    load_kW: series(t0, 15, n, (t) => {
      const l = fixtureLoad(t);
      return [round(l * 0.8), l, round(l * 1.25)];
    }),
    price: series(t0, 15, n, (t) => {
      const p = fixtureImportPrice(t);
      return t < priceKnownUntil ? [p, p, p] : [round(p * 0.8, 4), p, round(p * 1.25, 4)];
    }),
    exportPrice: times.map(fixtureExportPrice),
    temp_C: times.map(fixtureTemp),
    priceKnownUntil_ms: priceKnownUntil,
  };
}

interface PlanState {
  E: number;
  evE: number;
}

const BATT = { cap: 15, maxKw: 8, eta: Math.sqrt(0.9) };
const EV = { cap: 77, eta: 0.92, chargeKw: 10, tripKWh: 45 * 0.17 };
const STEP_H = 0.5;
const PEAK_PRICE = 0.2;

function evStep(t: number, st: PlanState): { kW: number; mode: EvMode } {
  const h = localHour(t);
  const day = dayIndex(t);
  const away = day === 1 && h >= 8 && h < 18;
  if (away) {
    st.evE -= EV.tripKWh / 20; // 20 half-hour steps away
    return { kW: 0, mode: 'away' };
  }
  const chargeWindow = day === 1 && h >= 1 && h < 2.5;
  if (chargeWindow) {
    st.evE = Math.min(EV.cap, st.evE + EV.chargeKw * STEP_H * EV.eta);
    return { kW: EV.chargeKw, mode: 'charge' };
  }
  return { kW: 0, mode: 'off' };
}

function batteryStep(net: number, price: number, h: number, floor: number, st: PlanState): { kW: number; mode: BattMode } {
  const room = (BATT.cap - st.E) / (BATT.eta * STEP_H);
  const avail = Math.max(0, st.E - floor) * BATT.eta / STEP_H;
  if (h >= 3 && h < 5 && st.E < BATT.cap * 0.7) {
    const kW = Math.min(4, room);
    st.E += kW * BATT.eta * STEP_H;
    return { kW, mode: 'charge' };
  }
  if (net > 0 && price >= PEAK_PRICE) {
    const kW = Math.min(net, BATT.maxKw, avail);
    st.E -= (kW / BATT.eta) * STEP_H;
    return { kW: -kW, mode: 'self' };
  }
  if (net > 0) return { kW: 0, mode: 'hold' };
  const kW = Math.min(-net, BATT.maxKw, room);
  st.E += kW * BATT.eta * STEP_H;
  return { kW, mode: 'self' };
}

export function buildPlan(t0: number, fc: Forecast, settings: Settings): Plan {
  const K = 72;
  const floor = (BATT.cap * settings.reserve_pct) / 100;
  const st: PlanState = { E: 8.25, evE: 0.62 * EV.cap };
  const plan: Plan = {
    computed_ms: t0, solve_ms: 18.4, t0_ms: t0, step_min: 30,
    batt_kW: [], ev_kW: [], grid_kW: [], soc_pct: [], evSoc_pct: [], battMode: [], evMode: [], cost: 0, baselineCost: 0,
  };
  let cost = 0;
  for (let k = 0; k < K; k++) {
    const t = t0 + k * 30 * MIN;
    const pv = ((fc.pv_kW.p50[2 * k] ?? 0) + (fc.pv_kW.p50[2 * k + 1] ?? 0)) / 2;
    const load = ((fc.load_kW.p50[2 * k] ?? 0) + (fc.load_kW.p50[2 * k + 1] ?? 0)) / 2;
    const price = fc.price.p50[2 * k] ?? fixtureImportPrice(t);
    plan.soc_pct.push(round((st.E / BATT.cap) * 100, 1));
    plan.evSoc_pct.push(round((st.evE / EV.cap) * 100, 1));
    const ev = evStep(t, st);
    const batt = batteryStep(load - pv, price, localHour(t), floor, st);
    const grid = load + batt.kW + ev.kW - pv;
    cost += grid > 0 ? grid * price * STEP_H : grid * fixtureExportPrice(t) * STEP_H;
    plan.batt_kW.push(round(batt.kW, 2));
    plan.ev_kW.push(ev.kW);
    plan.grid_kW.push(round(grid, 2));
    plan.battMode.push(batt.mode);
    plan.evMode.push(ev.mode);
  }
  plan.cost = round(cost, 2);
  plan.baselineCost = round(cost * 1.18 + 0.9, 2);
  return plan;
}
