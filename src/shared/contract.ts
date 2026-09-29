// Lumen Home wire contract — copied verbatim from docs/SPEC.md §1. FROZEN: changes go through the supervisor.
export const PROTOCOL = 1 as const;
export type CityId = 'tallinn' | 'helsinki' | 'valencia' | 'lviv';
export type Currency = 'EUR' | 'UAH';
export type Role = 'desktop' | 'mobile' | 'console';
export type DayType = 'average' | 'summer' | 'winter';
export type Weather = 'clear' | 'partly' | 'overcast' | 'rain' | 'snow' | 'storm';
export type Speed = 1 | 60 | 300 | 1800 | 3600;
export type Tier = 'critical' | 'essential' | 'comfort';
export type Source = 'pv' | 'grid' | 'battery' | 'ev';
export type Sink = 'home' | 'battery' | 'ev' | 'grid';
export const FLOW_KEYS = ['pv>home','pv>battery','pv>ev','pv>grid','grid>home','grid>battery','grid>ev',
  'battery>home','battery>ev','battery>grid','ev>home'] as const;   // only physically allowed edges
export type FlowKey = (typeof FLOW_KEYS)[number];
export type Flows = Record<FlowKey, number>;          // kW, all >= 0, all 11 keys always present
export type BattMode = 'self' | 'hold' | 'charge' | 'discharge' | 'island';
export type EvMode = 'away' | 'off' | 'solar' | 'charge' | 'v2h';
export type Strategy = 'smart' | 'self' | 'backup';
export type ShedGoal = 'sunrise' | 'restore' | 'max';
export type ShedLevel = 0 | 1 | 2 | 3 | 4 | 5;        // 0 none … 5 critical-only
export type OutageCause = 'storm' | 'scheduled' | 'emergency' | 'fault' | 'maintenance' | 'system' | 'manual';
export type StoryId = 'tallinn_winter_blackout' | 'valencia_summer_arbitrage' | 'lviv_scheduled_outages';

export interface ApplianceState {
  id: string; name: string; icon: string; tier: Tier; deferrable: boolean;
  demand_kW: number; kW: number;                      // wanted vs actually drawn
  status: 'on' | 'idle' | 'eco' | 'deferred' | 'shed';
  src_kW: Record<Source, number>;                     // pro-rata of home supply mix; sums to kW
  today_kWh: number;
}
export interface DayTotals {
  pv_kWh: number; curtailed_kWh: number; home_kWh: number; ev_kWh: number;
  import_kWh: number; export_kWh: number; battIn_kWh: number; battOut_kWh: number; v2h_kWh: number;
  unserved_kWh: number; cost: number; selfSufficiency_pct: number; selfConsumption_pct: number;
}
export interface Autonomy {                            // always present ("if grid fails now" when grid up)
  computed_ms: number; goal: ShedGoal; goal_ms: number | null;
  asIs_h: number; shed_h: number; shedEv_h: number;   // capped at 72
  level: [ShedLevel, ShedLevel, ShedLevel]; reaches: [boolean, boolean, boolean];
  shedIds: string[];
}
export interface SimSnapshot {
  seq: number; slowRev: number; ts_ms: number; utcOffset_min: number; localHour: number;
  speed: Speed; paused: boolean; city: CityId; currency: Currency; dayType: DayType;
  weather: Weather; weatherOverride: Weather | null;
  env: { sunElev_deg: number; ambient_C: number; indoor_C: number; clearness: number; sunrise_ms: number; sunset_ms: number;
    /** S9: the sim truth has snow on the PV panels — stays true inside a storm window, where `weather` reads 'storm'. */
    snowOnPanels: boolean };
  grid: { up: boolean; net_kW: number /* +import −export */; importLimit_kW: number;
    outage: { id: string; start_ms: number; restoreEta_ms: number | null; cause: OutageCause } | null;
    storm: { eta_ms: number; guard: 'idle' | 'precharging' | 'ready' } | null;
    spike: { start_ms: number; end_ms: number; mult: number } | null };
  price: { import_perKWh: number; export_perKWh: number; period: string /* 'P1'|'day'|'spot' */; nextChange_ms: number };
  pv: { kW: number; avail_kW: number; curtailed_kW: number; kWp: number };
  battery: { soc_pct: number; kWh: number; cap_kWh: number; kW: number /* +charge */; max_kW: number; reserve_pct: number; mode: BattMode };
  ev: { plugged: boolean; soc_pct: number; kWh: number; cap_kWh: number; kW: number /* +charge −V2H */; mode: EvMode;
        target_pct: number; departure_ms: number | null; v2hEnabled: boolean; v2hFloor_pct: number; model: string;
        /** INT-C: the floor the engine enforces right now, the commute guard included (`v2hFloorE` as a % of cap). */
        v2hFloorEffective_pct: number;
        /** INT-C: the next weekday trip's distance, or null when none starts within 24 h (weekend, day off). */
        nextTrip_km: number | null };
  home: { demand_kW: number; served_kW: number; shed_kW: number; unserved_kW: number; backupLimit_kW: number };
  flows_kW: Flows; appliances: ApplianceState[];
  today: DayTotals; todayBaseline: DayTotals;
  baselineLive: { soc_pct: number; evSoc_pct: number; grid_kW: number; unserved_kW: number };
  autonomy: Autonomy;
  headline: { text: string; decisionId: string | null };   // one-liner for /m
  /** Rolling 24 h comparison vs the without-Lumen baseline (calendar days are unfair when Lumen moves charging past
   *  midnight). Seeded at creation by simulating the preceding 24 h. Optional until the engine populates it.
   *  cost/baselineCost are cash over the window; savings = baselineCost − cost + the difference in energy the two
   *  sides added to battery and car over the window, valued at the window's cheapest import price. */
  last24?: { from_ms: number; cost: number; baselineCost: number; savings: number;
    unserved_kWh: number; baselineUnserved_kWh: number };
}

export interface Series { t0_ms: number; step_min: number; p10: number[]; p50: number[]; p90: number[] }
export interface Household {
  city: CityId; currency: Currency; tz: string; lat: number; lon: number;
  family: string; suburb: string; house: string; heating: string;
  pv_kWp: number; inverter_kW: number; backup_kW: number; importLimit_kW: number;
  battery: { cap_kWh: number; charge_kW: number; discharge_kW: number; rte_pct: number; chem: string };
  ev: { model: string; cap_kWh: number; charger_kW: number; v2h_kW: number; kWhPerKm: number };
  tariff: { name: string; exportScheme: string; fixed_perMonth: number };
}
export interface Settings {
  strategy: Strategy; reserve_pct: number; evTarget_pct: number; evDeparture_hhmm: string;
  v2hEnabled: boolean; v2hFloor_pct: number; stormGuard: boolean; stormEvTarget_pct: number; shedGoal: ShedGoal;
  overrides: Record<string, 'auto' | 'on' | 'off' | 'protect'>;
  evStayHomeInOutage: boolean;   // S2c amendment: while the grid is down the car skips its departures (default false)
}
export interface Forecast { issued_ms: number; pv_kW: Series; load_kW: Series; price: Series;
  exportPrice: number[]; temp_C: number[]; priceKnownUntil_ms: number }            // 15-min, 36 h
export interface Plan { computed_ms: number; solve_ms: number; t0_ms: number; step_min: number;   // 30-min, 72 steps
  batt_kW: number[]; ev_kW: number[]; grid_kW: number[]; soc_pct: number[]; evSoc_pct: number[];
  battMode: BattMode[]; evMode: EvMode[]; cost: number; baselineCost: number }
export type DecisionKind = 'grid_charge' | 'hold' | 'export' | 'ev_schedule' | 'ev_v2h' | 'curtail' | 'no_arbitrage'
  | 'storm_guard' | 'spike' | 'outage' | 'shed' | 'restore_loads' | 'grid_restored' | 'user';
export interface Decision { id: string; ts_ms: number; kind: DecisionKind; severity: 'info' | 'action' | 'alert';
  title: string; text: string; impact: number | null; data: Record<string, number | string> }
export interface Bill { month: string; dayOfMonth: number; days: number; fixed: number;
  mtd: number; projected: number; projectedLow: number; projectedHigh: number;
  baselineMtd: number; baselineProjected: number; savingsProjected: number;
  import_kWh: number; export_kWh: number; exportCredit: number }
export interface EnergyRecord { pv_kWh: number; home_kWh: number; ev_kWh: number; import_kWh: number; export_kWh: number;
  fromPv_kWh: number; fromBattery_kWh: number; fromGrid_kWh: number; fromEv_kWh: number;   // supply of home+EV
  bill: number; baselineBill: number; savings: number; selfSufficiency_pct: number; outage_h: number }
export interface MonthRecord extends EnergyRecord { month: string }   // 'YYYY-MM'
export interface DayRecord extends EnergyRecord { date: string }      // 'YYYY-MM-DD'
export interface OutageEvent { id: string; start_ms: number; end_ms: number | null; duration_h: number;
  cause: OutageCause; label: string; fromBattery_kWh: number; fromEv_kWh: number; fromPv_kWh: number;
  shed: string[]; unserved_kWh: number; minSoc_pct: number; baselineUnserved_kWh: number; live: boolean }
export interface ActionProposal { id: string; cmd: UserCommand; summary: string; status: 'pending' | 'accepted' | 'rejected' }
export interface ChatMessage { id: string; ts_ms: number; from: 'user' | 'lumen'; text: string; proposal?: ActionProposal }
export interface SimSlowState { rev: number; household: Household; settings: Settings; forecast: Forecast; plan: Plan;
  decisions: Decision[] /* newest first, ≤50 */; bill: Bill; months: MonthRecord[] /* 12 */; days: DayRecord[] /* 30 */;
  events: OutageEvent[] /* newest first */; chat: ChatMessage[] /* server-owned, ≤30 */ }
export type SlowKey = Exclude<keyof SimSlowState, 'rev'>;

export type ConsoleCommand =
  | { type: 'setCity'; city: CityId } | { type: 'setDayType'; dayType: DayType }
  | { type: 'setWeather'; weather: Weather | null } | { type: 'setSpeed'; speed: Speed }
  | { type: 'setPaused'; paused: boolean } | { type: 'jumpTo'; localHour: number }   // forward only, ≤24 h
  | { type: 'startOutage'; durationH: 1 | 4 | 12 | 48 | 72 | null; at: 'now' | 'day' | 'night'; cause?: OutageCause }
  | { type: 'stormWarning'; etaH: number; outageH: number | null }
  | { type: 'priceSpike'; mult: number; startsInH: number; durationH: number }
  | { type: 'restoreGrid' } | { type: 'reset'; seed?: number }
  | { type: 'story'; story: StoryId | null };           // handled by the SERVER (story.ts), never by the engine
export type UserCommand =
  | { type: 'setStrategy'; strategy: Strategy } | { type: 'setReserve'; pct: number }
  | { type: 'setEv'; target_pct?: number; departure_hhmm?: string; plugged?: boolean; arriveSoc_pct?: number;
      v2hEnabled?: boolean; v2hFloor_pct?: number; stayHomeInOutage?: boolean }
  | { type: 'setAppliance'; id: string; override: 'auto' | 'on' | 'off' | 'protect' }
  | { type: 'setStormGuard'; enabled: boolean } | { type: 'setShedGoal'; goal: ShedGoal }
  | { type: 'boostEv' } | { type: 'resolveProposal'; id: string; accept: boolean };
export type Command = ConsoleCommand | UserCommand;
export const CONSOLE_ONLY = new Set<Command['type']>(['setCity','setDayType','setWeather','setSpeed','setPaused',
  'jumpTo','startOutage','stormWarning','priceSpike','restoreGrid','reset','story']);

export interface StoryStatus { story: StoryId | null; step: number; total: number; caption: string }
export interface ClientInfo { id: string; role: Role; name?: string; since_ms: number }
export type ClientMessage =
  | { t: 'hello'; v: typeof PROTOCOL; role: Role; name?: string } | { t: 'cmd'; id: string; cmd: Command }
  | { t: 'chat'; id: string; text: string } | { t: 'resync' } | { t: 'ping'; ts: number };
export type ServerMessage =
  | { t: 'welcome'; clientId: string; snap: SimSnapshot; slow: SimSlowState }
  | { t: 'snap'; snap: SimSnapshot } | { t: 'slow'; rev: number; parts: Partial<SimSlowState> }
  | { t: 'clients'; clients: ClientInfo[] } | { t: 'story'; status: StoryStatus } | { t: 'ack'; id: string }
  | { t: 'error'; id?: string; code: 'bad_request' | 'forbidden' | 'invalid' | 'llm_unavailable' | 'version'; message: string }
  | { t: 'chatBusy'; busy: boolean } | { t: 'pong'; ts: number };
