// Build a fresh engine state for a city × day type: history (cached), then a WARM START — the household's preceding
// 24 h simulated with the real controller (5-min substeps, hourly re-plans) for Lumen and the baseline, so SoCs,
// indoor temperature, the car's routine, today's ledger (since local midnight) and the rolling last-24 h comparison
// are all continuous and closed. The warm-up starts 24 h earlier from battery 55 % and the car in its routine's steady
// state (home at the charge target minus one commute), so both sides owe the car the same energy.
import type { CityId, DayType, Speed } from '../shared/contract';
import { doReplan } from './engine-plan';
import { schedAt, tripKWh } from './evsched';
import { createSide, defaultControl } from './house';
import { buildHistory, defaultSettings } from './history';
import { newAcc } from './ledger';
import { newRolling } from './rolling';
import { fastForward, refreshQueue } from './step';
import type { EngineState } from './state';
import { HOUR_MS, local, localToUtc } from './time';
import { World } from './world';

export interface BuildOptions {
  city: CityId;
  dayType: DayType;
  seed: number;
  startLocalHour: number;
  speed: Speed;
  assert: boolean;
}

export const INITIAL_SOC = 0.55;
export const PLAN_INTERVAL_MS = 15 * 60_000;
export const WARM_H = 24;

export function createState(o: BuildOptions): EngineState {
  const world = new World(o.city, o.dayType, o.seed);
  const cfg = world.cfg;
  const hh = cfg.household;
  const now = localToUtc(world.anchor, o.startLocalHour, o.city);
  const t0 = now - WARM_H * HOUR_MS;
  const date0 = local(t0, o.city).date;
  const settings = defaultSettings(o.city);
  const hist = buildHistory(o.city, o.dayType, o.seed);
  const tMean = cfg.dayTemp[o.dayType].mean;
  const battE0 = INITIAL_SOC * hh.battery.cap_kWh;
  const evE0 = Math.max(0, (settings.evTarget_pct / 100) * hh.ev.cap_kWh - tripKWh(cfg, t0));
  const lumen = createSide(cfg, world.specs, battE0, evE0, tMean, date0);
  const base = createSide(cfg, world.specs, battE0, evE0, tMean, date0);
  const s: EngineState = {
    city: o.city, dayType: o.dayType, seed: o.seed, assert: o.assert, world, ts: t0, speed: o.speed, paused: false, seq: 0,
    slowRev: 1, settings, lumen, base, ev: schedAt(cfg, settings.evDeparture_hhmm, t0), evPluggedAt: t0, pendingTrip: 0, gridUp: true,
    outage: null, storm: null, queue: [], queueDone: new Set(), refillBy: null, level: 0,
    autonomy: { computed_ms: t0, goal: 'sunrise', goal_ms: null, asIs_h: 0, shed_h: 0, shedEv_h: 0, level: [0, 0, 0],
      reaches: [false, false, false], shedIds: [] },
    lastAutonomy_ms: t0, plan: null, lastPlan_ms: t0, replanDue: true, planInterval_ms: PLAN_INTERVAL_MS, forecast: null,
    // Past events end before the warm-up; the warm-up itself logs what happened in the last 24 h.
    decisions: [], announced: new Map(), events: hist.events.filter((e) => (e.end_ms ?? e.start_ms) <= t0).map((e) => ({ ...e, shed: [...e.shed] })),
    months: hist.months.map((m) => ({ ...m })), days: hist.days.map((d) => ({ ...d })), dayMoney: hist.dayMoney.map((d) => ({ ...d })),
    seasonal: hist.seasonal, todayDate: date0, today: newAcc(), todayBase: newAcc(), life: newAcc(), lifeBase: newAcc(),
    applianceKWh: new Float64Array(world.specs.length), bill: null, lumenCtl: defaultControl(), baseCtl: defaultControl(),
    lastExo: null, changed: new Set(), headline: { text: '', decisionId: null }, violations: [], minSocUp_pct: 100 * INITIAL_SOC,
    counter: 0, boostEv: false, noArbDate: '', rolling: newRolling(), warming: true, warm: { t0, battE0, evE0 },
  };
  refreshQueue(s);
  doReplan(s);
  fastForward(s, now);
  s.warming = false;
  s.minSocUp_pct = (100 * s.lumen.battE) / hh.battery.cap_kWh;
  doReplan(s);
  return s;
}
