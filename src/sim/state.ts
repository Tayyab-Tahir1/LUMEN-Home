// Mutable engine state shared by the engine modules (step, planning, commands, snapshot).
import type {
  Autonomy, Bill, CityId, DayRecord, DayType, Decision, Forecast, MonthRecord, OutageCause, OutageEvent, Settings, ShedLevel,
  SlowKey, Speed,
} from '../shared/contract';
import type { EvSched } from './evsched';
import type { Control, Side } from './house';
import type { Acc, DayMoney } from './ledger';
import type { PlanOutput } from './planning';
import type { Rolling } from './rolling';
import type { Window, World, Exo } from './world';

export interface LiveOutage {
  id: string;
  start_ms: number;
  restoreEta_ms: number | null;
  cause: OutageCause;
  label: string;
  acc: { fromBattery: number; fromEv: number; fromPv: number; unserved: number; baseUnserved: number; minSoc: number };
  shed: Set<string>;
}

export interface StormState {
  eta_ms: number;
  /** End of the storm window: ETA + announced outage, or ETA + 3 h without one. Storm Guard holds until then. */
  end_ms: number;
  outageH: number | null;
  started: boolean; // the ETA has passed (the storm is here)
  guard: 'idle' | 'precharging' | 'ready';
}

export interface EngineState {
  city: CityId;
  dayType: DayType;
  seed: number;
  assert: boolean;
  world: World;
  ts: number;
  speed: Speed;
  paused: boolean;
  seq: number;
  slowRev: number;
  settings: Settings;
  lumen: Side;
  base: Side;
  ev: EvSched;
  evPluggedAt: number;
  pendingTrip: number;
  gridUp: boolean;
  outage: LiveOutage | null;
  storm: StormState | null;
  queue: Window[]; // announced scheduled outages (known windows)
  queueDone: Set<number>; // start_ms of windows already served or cancelled by a restore (never re-armed)
  refillBy: number | null; // battery below the reserve with the grid up: refill due by then (anchored, not rolling)
  level: ShedLevel;
  autonomy: Autonomy;
  lastAutonomy_ms: number;
  plan: PlanOutput | null;
  lastPlan_ms: number;
  replanDue: boolean;
  planInterval_ms: number;
  forecast: Forecast | null;
  decisions: Decision[];
  announced: Map<string, Array<{ start: number; end: number }>>; // plan segments already explained, per kind
  events: OutageEvent[];
  months: MonthRecord[];
  days: DayRecord[]; // up to 62 (closing a month needs all its days); the wire gets the last 30
  dayMoney: DayMoney[];
  seasonal: Map<string, { lumen: number; base: number }>;
  todayDate: string;
  today: Acc;
  todayBase: Acc;
  life: Acc; // since creation (ledger-closure diagnostics)
  lifeBase: Acc;
  applianceKWh: Float64Array;
  bill: Bill | null;
  lumenCtl: Control;
  baseCtl: Control;
  lastExo: Exo | null;
  changed: Set<SlowKey>;
  headline: { text: string; decisionId: string | null };
  violations: string[];
  minSocUp_pct: number; // lowest battery SoC seen while grid-connected (reserve check)
  counter: number;
  boostEv: boolean;
  noArbDate: string;
  rolling: Rolling; // trailing 24 h money/unserved of both sides (last24)
  warming: boolean; // simulating the preceding 24 h at creation (history already holds those days)
  warm: { t0: number; battE0: number; evE0: number }; // warm-start origin (ledger closure diagnostics)
}

export function markChanged(s: EngineState, ...keys: SlowKey[]): void {
  for (const k of keys) s.changed.add(k);
}

export function nextId(s: EngineState, prefix: string): string {
  s.counter += 1;
  return `${prefix}-${s.counter}`;
}
