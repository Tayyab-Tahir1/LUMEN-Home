// Wire views of the engine state: the 4 Hz snapshot, the slow sections and the assistant context.
import {
  FLOW_KEYS, type ApplianceState, type BattMode, type EvMode, type Flows, type SimSlowState, type SimSnapshot, type SlowKey,
} from '../shared/contract';
import type { ApplianceSpec } from './appliances';
import { nextDeparture, v2hFloorE } from './evsched';
import { BATT_MODES, EV_MODES, O_CURT, O_SERVED, O_UNSERVED } from './flows';
import { stepSide, type Side } from './house';
import { toDayTotals } from './ledger';
import { cloneLoadState, createLoadOut, effectiveTier, STATUS_NAMES } from './load';
import { baselineControl, lumenControl } from './control';
import { last24, storesOf } from './rolling';
import type { EngineState } from './state';
import { hhmm, HOUR_MS, local } from './time';

const DAYS_SHOWN = 30; // SimSlowState.days: the last 30 (the engine keeps 62 to close months)

function flowsOf(o: Float64Array): Flows {
  const f = {} as Flows;
  FLOW_KEYS.forEach((k, i) => {
    f[k] = o[i] ?? 0;
  });
  return f;
}

/** Evaluate current flows without advancing state (used before the first tick and after commands). */
export function peek(s: EngineState): void {
  const exo = s.world.exo(s.ts);
  for (const [side, ctl] of [[s.lumen, lumenControl(s)], [s.base, baselineControl(s)]] as const) {
    const ghost: Side = { ...side, load: cloneLoadState(side.load), out: createLoadOut(s.world.specs.length), flow: side.flow, x: side.x };
    stepSide(s.world.cfg, s.world.specs, ghost, exo, ctl, 1 / 3600, 0);
    side.out = ghost.out;
  }
  s.lastExo = exo;
}

function appliances(s: EngineState): ApplianceState[] {
  const side = s.lumen;
  const f = side.flow;
  const served = f[O_SERVED] ?? 0;
  const frac = side.out.total > 1e-9 ? Math.min(1, served / side.out.total) : 1;
  const mix = served > 1e-9
    ? { pv: (f[0] ?? 0) / served, grid: (f[4] ?? 0) / served, battery: (f[7] ?? 0) / served, ev: (f[10] ?? 0) / served }
    : { pv: 0, grid: 0, battery: 0, ev: 0 };
  return s.world.specs.map((spec: ApplianceSpec, i) => {
    const kW = (side.out.kW[i] ?? 0) * frac;
    const status = STATUS_NAMES[side.out.status[i] ?? 0] ?? 'idle';
    return {
      id: spec.id, name: spec.name, icon: spec.icon, tier: effectiveTier(spec, spec.model.kind === 'heat' && side.out.heat.cooling),
      deferrable: spec.deferrable, demand_kW: side.out.want[i] ?? 0, kW, status,
      src_kW: { pv: kW * mix.pv, grid: kW * mix.grid, battery: kW * mix.battery, ev: kW * mix.ev },
      today_kWh: s.applianceKWh[i] ?? 0,
    };
  });
}

function battMode(s: EngineState): BattMode {
  if (!s.gridUp) return 'island';
  const f = s.lumen.flow;
  const m = BATT_MODES[s.lumenCtl.battMode] ?? 'self';
  return m === 'discharge' && (f[9] ?? 0) < 0.01 ? 'hold' : m;
}

function evMode(s: EngineState): EvMode {
  if (!s.ev.plugged) return 'away';
  const f = s.lumen.flow;
  if ((f[10] ?? 0) > 1e-6) return 'v2h';
  const m = EV_MODES[s.lumenCtl.evMode] ?? 'off';
  if (m === 'charge') return (f[2] ?? 0) + (f[6] ?? 0) + (f[8] ?? 0) > 1e-6 ? 'charge' : 'off';
  return m === 'away' ? 'off' : m;
}

export function buildSnapshot(s: EngineState): SimSnapshot {
  if (!s.lastExo) peek(s);
  const exo = s.lastExo ?? s.world.exo(s.ts);
  const cfg = s.world.cfg;
  const hh = cfg.household;
  const f = s.lumen.flow;
  const fb = s.base.flow;
  const lt = local(s.ts, s.city);
  const flows = flowsOf(f);
  const pvUsed = (f[0] ?? 0) + (f[1] ?? 0) + (f[2] ?? 0) + (f[3] ?? 0);
  const imp = (f[4] ?? 0) + (f[5] ?? 0) + (f[6] ?? 0);
  const exp = (f[3] ?? 0) + (f[9] ?? 0);
  const bIn = (f[1] ?? 0) + (f[5] ?? 0);
  const bOut = (f[7] ?? 0) + (f[8] ?? 0) + (f[9] ?? 0);
  const eIn = (f[2] ?? 0) + (f[6] ?? 0) + (f[8] ?? 0);
  const o = s.outage;
  const spike = s.world.spike;
  const cap = hh.battery.cap_kWh;
  const evCap = hh.ev.cap_kWh;
  const nextTripDep = nextDeparture(cfg, s.settings.evDeparture_hhmm, s.ts);
  return {
    seq: s.seq, slowRev: s.slowRev, ts_ms: s.ts, utcOffset_min: lt.offsetMin, localHour: lt.hour, speed: s.speed, paused: s.paused,
    city: s.city, currency: hh.currency, dayType: s.dayType, weather: s.world.weatherAt(s.ts), weatherOverride: s.world.override,
    env: { sunElev_deg: exo.sunElev, ambient_C: exo.tOut, indoor_C: s.lumen.load.tIn, clearness: exo.k,
      sunrise_ms: exo.truth.sunrise_ms, sunset_ms: exo.truth.sunset_ms, snowOnPanels: exo.truth.snow },
    grid: {
      up: s.gridUp, net_kW: imp - exp, importLimit_kW: exo.price.importLimit_kW,
      outage: o ? { id: o.id, start_ms: o.start_ms, restoreEta_ms: o.restoreEta_ms, cause: o.cause } : null,
      storm: s.storm ? { eta_ms: s.storm.eta_ms, guard: s.storm.guard } : null,
      spike: spike ? { start_ms: spike.start_ms, end_ms: spike.end_ms, mult: spike.mult } : null,
    },
    price: { import_perKWh: exo.price.imp, export_perKWh: exo.price.exp, period: exo.price.period, nextChange_ms: exo.price.nextChange_ms },
    pv: { kW: pvUsed, avail_kW: exo.pv_kW, curtailed_kW: f[O_CURT] ?? 0, kWp: hh.pv_kWp },
    battery: { soc_pct: (100 * s.lumen.battE) / cap, kWh: s.lumen.battE, cap_kWh: cap, kW: bIn - bOut, max_kW: hh.battery.discharge_kW,
      reserve_pct: s.settings.reserve_pct, mode: battMode(s) },
    ev: {
      plugged: s.ev.plugged, soc_pct: (100 * s.lumen.evE) / evCap, kWh: s.lumen.evE, cap_kWh: evCap, kW: eIn - (f[10] ?? 0),
      mode: evMode(s), target_pct: s.settings.evTarget_pct, departure_ms: s.ev.plugged ? s.ev.departAt : null,
      v2hEnabled: s.settings.v2hEnabled, v2hFloor_pct: s.settings.v2hFloor_pct, model: hh.ev.model,
      v2hFloorEffective_pct: (100 * v2hFloorE(s.settings, cfg, s.ts)) / evCap,
      nextTrip_km: nextTripDep - s.ts <= 24 * HOUR_MS ? cfg.ev.kmPerWeekday : null,
    },
    home: { demand_kW: s.lumen.out.wantTotal, served_kW: f[O_SERVED] ?? 0, shed_kW: Math.max(0, s.lumen.out.wantTotal - s.lumen.out.total),
      unserved_kW: f[O_UNSERVED] ?? 0, backupLimit_kW: hh.backup_kW },
    flows_kW: flows, appliances: appliances(s),
    today: toDayTotals(s.today, cfg.tariff.kind === 'pvpc'), todayBaseline: toDayTotals(s.todayBase, cfg.tariff.kind === 'pvpc'),
    baselineLive: { soc_pct: (100 * s.base.battE) / cap, evSoc_pct: (100 * s.base.evE) / evCap,
      grid_kW: (fb[4] ?? 0) + (fb[5] ?? 0) + (fb[6] ?? 0) - (fb[3] ?? 0) - (fb[9] ?? 0), unserved_kW: fb[O_UNSERVED] ?? 0 },
    autonomy: { ...s.autonomy, level: [...s.autonomy.level], reaches: [...s.autonomy.reaches], shedIds: [...s.autonomy.shedIds] },
    headline: { ...s.headline },
    last24: last24(s.rolling, cfg.tariff.kind === 'pvpc', storesOf(s)),
  };
}

export function slowState(s: EngineState): SimSlowState {
  const plan = s.plan?.plan;
  const forecast = s.forecast;
  const bill = s.bill;
  if (!plan || !forecast || !bill) throw new Error('engine not initialised');
  return {
    rev: s.slowRev, household: s.world.cfg.household, settings: s.settings, forecast, plan, decisions: s.decisions, bill,
    months: s.months, days: s.days.slice(-DAYS_SHOWN), events: s.events, chat: [],
  };
}

export function slowParts(s: EngineState, keys: readonly SlowKey[]): Partial<SimSlowState> {
  const full = slowState(s);
  const out: Partial<SimSlowState> = {};
  for (const k of keys) (out as Record<SlowKey, unknown>)[k] = full[k];
  return out;
}

const r1 = (x: number): number => Math.round(x * 10) / 10;
const r3 = (x: number): number => Math.round(x * 1000) / 1000;

/** ≤ 1.5 KB JSON for the assistant: time, prices, SoCs, plan summary, autonomy, bill, last 5 decisions. */
export function chatContext(s: EngineState): string {
  const snap = buildSnapshot(s);
  const f = s.forecast;
  const next12 = f ? f.price.p50.slice(0, 48) : [];
  const plan = s.plan?.roll;
  const upcoming: string[] = [];
  if (plan && s.plan) {
    for (let k = 0; k < 24 && upcoming.length < 4; k++) {
      const m = `${plan.battMode[k]}/${plan.evMode[k]}`;
      const prev = k > 0 ? `${plan.battMode[k - 1]}/${plan.evMode[k - 1]}` : '';
      if (m !== prev) upcoming.push(`${hhmm(s.plan.plan.t0_ms + k * 1_800_000, s.city)} ${m}`);
    }
  }
  const ctx = {
    time: `${local(s.ts, s.city).date} ${hhmm(s.ts, s.city)}`, city: s.city, cur: snap.currency, weather: snap.weather,
    grid: s.gridUp ? 'up' : `down (${s.outage?.cause ?? ''})`,
    price: { now: r3(snap.price.import_perKWh), min12h: r3(Math.min(...next12)), max12h: r3(Math.max(...next12)), export: r3(snap.price.export_perKWh) },
    pv_kW: r1(snap.pv.kW), home_kW: r1(snap.home.served_kW), batt: { soc: Math.round(snap.battery.soc_pct), mode: snap.battery.mode },
    ev: { plugged: snap.ev.plugged, soc: Math.round(snap.ev.soc_pct), target: snap.ev.target_pct, mode: snap.ev.mode },
    plan: upcoming, strategy: s.settings.strategy,
    autonomy_h: { asIs: r1(s.autonomy.asIs_h), shed: r1(s.autonomy.shed_h), withEv: r1(s.autonomy.shedEv_h), goal: s.autonomy.goal },
    bill: s.bill ? { mtd: r1(s.bill.mtd), projected: r1(s.bill.projected), savings: r1(s.bill.savingsProjected) } : null,
    decisions: s.decisions.slice(0, 5).map((d) => d.title),
  };
  let json = JSON.stringify(ctx);
  while (json.length > 1500 && ctx.decisions.length > 0) {
    ctx.decisions.pop();
    json = JSON.stringify(ctx);
  }
  return json;
}
