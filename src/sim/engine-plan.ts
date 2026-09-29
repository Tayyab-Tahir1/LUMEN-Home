// Engine glue for planning: re-plan (forecast + DP), autonomy / live shedding level, and the bill projection.
import type { ShedLevel } from '../shared/contract';
import { addDecision, planDecisions } from './decisions';
import { islandRoute, v2hFloorE } from './evsched';
import { H_STEP_MS } from './horizon';
import { projectBill, type DayMoney } from './ledger';
import { T_FROST } from './load';
import { computeAutonomy, type IslandStart } from './outage';
import { REFILL_WITHIN_MS, refillDue, replan, type Risk } from './planning';
import { markChanged, type EngineState } from './state';
import { daysInMonth, HOUR_MS, local } from './time';
import type { Window } from './world';

export function knownWindows(s: EngineState): Window[] {
  const ws: Window[] = s.queue.map((w) => ({ ...w }));
  if (s.outage) ws.push({ start_ms: s.outage.start_ms, end_ms: s.outage.restoreEta_ms ?? Infinity });
  if (s.storm && !s.storm.started && s.storm.outageH !== null) ws.push({ start_ms: s.storm.eta_ms, end_ms: s.storm.end_ms });
  return ws;
}

/** Upcoming risks a reserve refill has to beat: published queue windows and a storm that has not arrived yet. */
function knownRisks(s: EngineState): Risk[] {
  const out: Risk[] = s.queue.filter((w) => w.start_ms > s.ts).map((w) => ({ at_ms: w.start_ms, kind: 'queue' as const }));
  if (s.storm && !s.storm.started) out.push({ at_ms: s.storm.eta_ms, kind: 'storm' });
  return out;
}

/** Re-plan now. `protectionCost` also prices Storm Guard (a second DP): only the storm-warning card asks for it. */
export function doReplan(s: EngineState, protectionCost = false): void {
  const hh = s.world.cfg.household;
  if (!refillDue(s.gridUp, s.lumen.battE, (s.settings.reserve_pct / 100) * hh.battery.cap_kWh, hh.battery.cap_kWh)) s.refillBy = null;
  else s.refillBy ??= s.ts + REFILL_WITHIN_MS;
  const out = replan({
    world: s.world, settings: s.settings, now: s.ts, battE: s.lumen.battE, evE: s.lumen.evE, ev: s.ev,
    windows: knownWindows(s), storm: s.storm ? { eta_ms: s.storm.eta_ms, end_ms: s.storm.end_ms } : null, load: s.lumen.load,
    gridUp: s.gridUp, risks: knownRisks(s), refillBy: s.refillBy, protectionCost,
  });
  s.plan = out;
  s.forecast = out.forecast;
  s.lastPlan_ms = s.ts;
  s.replanDue = false;
  markChanged(s, 'plan', 'forecast');
  if (s.settings.strategy === 'smart' && s.gridUp) planDecisions(s, out);
  recomputeAutonomy(s);
  updateBill(s);
}

/** The backup the cards quote: "+ the car" already equals "smart shedding" when the car cannot help (V2H off, at its
 *  commute floor, or away for the whole look-ahead), and counts a car that comes home in time. */
export function backupHours(s: EngineState): number {
  return s.autonomy.shedEv_h;
}

const nameOf = (s: EngineState, ids: readonly string[]): string =>
  ids.map((id) => s.world.specs.find((a) => a.id === id)?.name.toLowerCase() ?? id).join(', ');

export function goalText(s: EngineState): string {
  const a = s.autonomy;
  if (a.goal_ms === null) return '';
  const when = local(a.goal_ms, s.city).hour;
  const hh = `${String(Math.floor(when)).padStart(2, '0')}:${String(Math.round((when % 1) * 60) % 60).padStart(2, '0')}`;
  if (a.goal === 'restore') return `, enough to reach the expected restore at ${hh}`;
  if (a.goal === 'sunrise') return `, until solar takes over at ${hh}`;
  return '';
}

export function recomputeAutonomy(s: EngineState): void {
  const plan = s.plan;
  if (!plan) return;
  // Nobody sees the "if the grid fails now" numbers of the warm-up day; an outage in it still sheds live.
  if (s.warming && s.gridUp) {
    s.lastAutonomy_ms = s.ts;
    return;
  }
  const h = plan.horizon;
  const i0 = Math.max(0, Math.floor((s.ts - h.t0) / H_STEP_MS));
  const route = islandRoute(s.world.cfg, s.settings, s.ev, h.t0 + i0 * H_STEP_MS, Math.max(0, h.n - i0), H_STEP_MS);
  const start: IslandStart = {
    cfg: s.world.cfg, specs: s.world.specs, h, pv: plan.pvP50, i0, load: s.lumen.load, battE: s.lumen.battE,
    evE: s.ev.plugged ? s.lumen.evE : Math.max(0, s.lumen.evE - s.pendingTrip), plugged: s.ev.plugged,
    v2hFloorE: route.floorE[0] ?? v2hFloorE(s.settings, s.world.cfg, s.ts), overrides: s.settings.overrides, route,
  };
  const before = s.autonomy;
  const { liveLevel, liveHours, ...autonomy } = computeAutonomy(start, s.settings.shedGoal, s.outage?.restoreEta_ms ?? null, s.settings.v2hEnabled, s.settings.overrides);
  s.autonomy = autonomy;
  s.lastAutonomy_ms = s.ts;
  if (!s.gridUp) applyLevel(s, liveLevel, liveHours, before.shedEv_h);
}

/** Level 5 only runs when no livable level reaches the goal: say so, with what stays on and for how long. */
function survivalDecision(s: EngineState, ids: readonly string[], liveHours: number): void {
  const heatId = s.world.specs.find((a) => a.model.kind === 'heat')?.id;
  const a = s.autonomy;
  const goalReached = a.goal_ms !== null && a.computed_ms + liveHours * HOUR_MS >= a.goal_ms - 1;
  addDecision(s, 'shed', 'alert', {
    frost: 1, frostC: T_FROST, list: nameOf(s, ids.filter((id) => id !== heatId)), hours: liveHours,
    before: backupHours(s), goalText: goalReached ? goalText(s) : ' for as long as possible',
  }, null);
}

function applyLevel(s: EngineState, level: ShedLevel, liveHours: number, hoursBefore: number): void {
  const prev = s.level;
  if (level === prev) return;
  s.level = level;
  const ids = s.autonomy.shedIds;
  if (s.outage) for (const id of ids) s.outage.shed.add(id);
  const hours = backupHours(s);
  if (level === 5 && prev < 5) {
    survivalDecision(s, ids, liveHours);
  } else if (level > prev && ids.length > 0) {
    addDecision(s, 'shed', 'action', { list: nameOf(s, ids), hours, before: Math.min(hoursBefore, s.autonomy.asIs_h), goalText: goalText(s) }, null);
  } else if (level < prev) {
    addDecision(s, 'restore_loads', 'info', { list: level === 0 ? 'All loads' : 'Some loads', reason: 'solar and battery can carry them again' }, null);
  }
}

/** Month-to-date bill and projection for the current local month. */
export function updateBill(s: EngineState): void {
  const lt = local(s.ts, s.city);
  const month = lt.date.slice(0, 7);
  const cfg = s.world.cfg;
  const monthDays = s.dayMoney.filter((d) => d.date.startsWith(month) && d.date < lt.date);
  const cost = (d: DayMoney, base: boolean): number => (base ? d.baseImportCost - d.baseExportCredit : d.importCost - d.exportCredit);
  const last7 = s.dayMoney.slice(-7);
  const seasonal = s.seasonal.get(month.slice(5)) ?? { lumen: 0, base: 0 };
  s.bill = projectBill({
    month, dayOfMonth: lt.d, days: daysInMonth(lt.y, lt.m), fixed: cfg.household.tariff.fixed_perMonth, dayFrac: lt.hour / 24,
    capCredit: cfg.tariff.kind === 'pvpc', monthDays,
    today: {
      date: lt.date, importCost: s.today.importCost, exportCredit: s.today.exportCredit, baseImportCost: s.todayBase.importCost,
      baseExportCredit: s.todayBase.exportCredit, import_kWh: s.today.import, export_kWh: s.today.export,
    },
    trailing: last7.map((d) => cost(d, false)), trailingBase: last7.map((d) => cost(d, true)),
    seasonalDaily: seasonal.lumen, seasonalBaseDaily: seasonal.base,
  });
  markChanged(s, 'bill');
}
