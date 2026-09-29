// One simulation substep (SPEC §2 order): exogenous → scheduled events → re-plan if due → Lumen → baseline →
// ledger → invariant checks. Plus outage lifecycle, EV presence changes and the local-midnight rollover.
import type { OutageCause, OutageEvent } from '../shared/contract';
import { addDecision } from './decisions';
import { backupHours, doReplan, goalText, recomputeAutonomy, updateBill } from './engine-plan';
import { awaySched, pluggedSched, tripKWh } from './evsched';
import { O_UNSERVED, toResult } from './flows';
import { stepSide } from './house';
import { checkFlows } from './invariants';
import { accumulate, newAcc, toRecord, type Acc } from './ledger';
import { expireManual, pushDeferred } from './load';
import { evAtLimit } from './planning';
import { baselineControl, lumenControl } from './control';
import { addRolling, storesOf } from './rolling';
import { markChanged, nextId, type EngineState } from './state';
import { addDays, daysInMonth, HOUR_MS, hhmm, local, localToUtc, parseDate } from './time';

const DRIFT = 0.05;

const CAUSE_LABEL: Record<OutageCause, string> = {
  storm: 'Storm outage', scheduled: 'Scheduled outage', emergency: 'Emergency outage', fault: 'Local grid fault',
  maintenance: 'Planned network maintenance', system: 'System-wide blackout', manual: 'Grid outage',
};

const MAX_EVENTS = 100; // newest first
const DAY_BUFFER = 62;

export function startOutage(s: EngineState, durationH: number | null, cause: OutageCause, label?: string): void {
  if (!s.gridUp) return;
  s.gridUp = false;
  const id = nextId(s, 'out');
  s.outage = {
    id, start_ms: s.ts, restoreEta_ms: durationH === null ? null : s.ts + durationH * HOUR_MS, cause,
    label: label ?? CAUSE_LABEL[cause],
    acc: { fromBattery: 0, fromEv: 0, fromPv: 0, unserved: 0, baseUnserved: 0, minSoc: socPct(s) }, shed: new Set(),
  };
  s.events.unshift(liveEvent(s));
  if (s.events.length > MAX_EVENTS) s.events.length = MAX_EVENTS;
  s.level = 0;
  doReplan(s);
  const hours = backupHours(s);
  addDecision(s, 'outage', 'alert', { start: hhmm(s.ts, s.city), hours, goalText: goalText(s) }, null);
  markChanged(s, 'events');
}

/** End the live outage. A MANUAL restore (console "restore grid") also cancels every queue window that has started,
 *  incl. the one containing now; a timed or storm restore only drops finished windows, so a window it lands in
 *  still takes the grid down. */
export function endOutage(s: EngineState, manual = false): void {
  const o = s.outage;
  if (!o) return;
  s.gridUp = true;
  const ev = s.events.find((e) => e.id === o.id);
  if (ev) Object.assign(ev, liveEvent(s), { end_ms: s.ts, duration_h: (s.ts - o.start_ms) / HOUR_MS, live: false });
  s.outage = null;
  if (manual) {
    for (const w of s.queue) if (w.start_ms <= s.ts) s.queueDone.add(w.start_ms);
    s.queue = s.queue.filter((w) => w.start_ms > s.ts);
  } else {
    s.queue = s.queue.filter((w) => w.end_ms > s.ts);
  }
  const hadShed = s.level > 0;
  s.level = 0;
  markChanged(s, 'events');
  doReplan(s); // first, so "Grid is back" is the newest card and the headline (the plan's cards follow it)
  addDecision(s, 'grid_restored', 'info', { hours: (s.ts - o.start_ms) / HOUR_MS, soc: socPct(s), unserved: o.acc.unserved }, null);
  if (hadShed) addDecision(s, 'restore_loads', 'info', { list: 'All loads', reason: 'the grid is back' }, null);
}

function socPct(s: EngineState): number {
  return (100 * s.lumen.battE) / s.world.cfg.household.battery.cap_kWh;
}

function liveEvent(s: EngineState): OutageEvent {
  const o = s.outage;
  if (!o) throw new Error('no live outage');
  return {
    id: o.id, start_ms: o.start_ms, end_ms: null, duration_h: (s.ts - o.start_ms) / HOUR_MS, cause: o.cause, label: o.label,
    fromBattery_kWh: o.acc.fromBattery, fromEv_kWh: o.acc.fromEv, fromPv_kWh: o.acc.fromPv, shed: [...o.shed],
    unserved_kWh: o.acc.unserved, minSoc_pct: o.acc.minSoc, baselineUnserved_kWh: o.acc.baseUnserved, live: true,
  };
}

/** The live event as the UI shows it (minute, 0.1 kWh, 1 %): it is resent only when this changes. */
function shownAs(e: OutageEvent): string {
  const r = (x: number, q: number): number => Math.round(x / q);
  return [r(e.duration_h * 60, 1), r(e.fromBattery_kWh, 0.1), r(e.fromEv_kWh, 0.1), r(e.fromPv_kWh, 0.1), r(e.unserved_kWh, 0.1),
    r(e.baselineUnserved_kWh, 0.1), r(e.minSoc_pct, 1), e.shed.join(',')].join('|');
}

export function syncLiveEvent(s: EngineState): void {
  const o = s.outage;
  if (!o) return;
  const i = s.events.findIndex((e) => e.id === o.id);
  const prev = s.events[i];
  if (!prev) return;
  const next = liveEvent(s);
  if (shownAs(prev) === shownAs(next)) return;
  s.events[i] = next;
  markChanged(s, 'events');
}

/** Lviv winter: published queue windows for today and tomorrow (known in advance → the DP pre-charges). */
export function refreshQueue(s: EngineState): void {
  const q = s.world.cfg.winterQueue;
  if (s.dayType !== 'winter' || q.length === 0) return;
  const today = local(s.ts, s.city).date;
  const ws = [...s.queue];
  for (const date of [today, addDays(today, 1)]) {
    for (const [a, b] of q) {
      const w = { start_ms: localToUtc(date, a, s.city), end_ms: localToUtc(date, b, s.city) };
      if (w.end_ms > s.ts && !s.queueDone.has(w.start_ms) && !ws.some((x) => x.start_ms === w.start_ms)) ws.push(w);
    }
  }
  s.queue = ws.filter((w) => w.end_ms > s.ts).sort((x, y) => x.start_ms - y.start_ms);
}

function scheduled(s: EngineState): void {
  const t = s.ts;
  if (s.outage?.restoreEta_ms !== undefined && s.outage.restoreEta_ms !== null && t >= s.outage.restoreEta_ms) endOutage(s);
  if (s.gridUp) {
    const w = s.queue.find((x) => t >= x.start_ms && t < x.end_ms);
    if (w) startOutage(s, (w.end_ms - t) / HOUR_MS, 'scheduled', 'Scheduled outage · queue 3.2');
  }
  stormLifecycle(s, t);
  if (s.world.spike && t >= s.world.spike.end_ms) {
    s.world.spike = null;
    s.replanDue = true;
  }
  const cfg = s.world.cfg;
  if (s.ev.plugged && s.ev.departAt !== null && t >= s.ev.departAt && !s.gridUp && s.settings.evStayHomeInOutage) {
    addDecision(s, 'ev_v2h', 'info', { stayHome: 1, departure: hhmm(s.ev.departAt, s.city) }, null);
    s.ev = pluggedSched(cfg, s.settings.evDeparture_hhmm, t);
    s.replanDue = true;
  } else if (s.ev.plugged && s.ev.departAt !== null && t >= s.ev.departAt) {
    s.pendingTrip = tripKWh(cfg, t);
    s.ev = awaySched(cfg, t);
    s.boostEv = false;
    s.replanDue = true;
  } else if (!s.ev.plugged && s.ev.returnAt !== null && t >= s.ev.returnAt) {
    s.lumen.evE = Math.max(0, s.lumen.evE - s.pendingTrip);
    s.base.evE = Math.max(0, s.base.evE - s.pendingTrip);
    s.pendingTrip = 0;
    s.ev = pluggedSched(cfg, s.settings.evDeparture_hhmm, t);
    s.evPluggedAt = t;
    s.replanDue = true;
  }
  if (s.boostEv && evAtLimit(s.settings, cfg.household.ev.cap_kWh, s.storm !== null, s.lumen.evE)) {
    s.boostEv = false;
    s.replanDue = true;
  }
  for (const id of expireManual(s.world.specs, s.lumen.load, t)) {
    if (s.settings.overrides[id] === 'on') s.settings = { ...s.settings, overrides: { ...s.settings.overrides, [id]: 'auto' } };
    markChanged(s, 'settings');
  }
  expireManual(s.world.specs, s.base.load, t);
}

/** The storm hits while the grid is already down: the outage now lasts at least until the storm's end (same event,
 *  same cause; the label says the storm extended it). An open-ended outage stays open-ended. */
function extendOutage(s: EngineState, until: number): void {
  const o = s.outage;
  if (!o || o.restoreEta_ms === null || o.restoreEta_ms >= until) return;
  o.restoreEta_ms = until;
  if (o.cause !== 'storm') o.label = `${o.label} · extended by the storm`;
  const ev = s.events.find((e) => e.id === o.id);
  if (ev) ev.label = o.label;
  markChanged(s, 'events');
  doReplan(s);
  const hours = backupHours(s);
  addDecision(s, 'outage', 'alert', { start: hhmm(o.start_ms, s.city), hours, goalText: goalText(s) }, null);
}

/** The storm arrives at its ETA (outage if announced) and Storm Guard stands down only when the window ends. */
function stormLifecycle(s: EngineState, t: number): void {
  const st = s.storm;
  if (!st) return;
  if (!st.started && t >= st.eta_ms) {
    st.started = true;
    s.world.storms.push({ start_ms: st.eta_ms, end_ms: st.end_ms });
    if (st.outageH !== null && s.gridUp) startOutage(s, st.outageH, 'storm');
    else if (st.outageH !== null) extendOutage(s, st.end_ms);
    else s.replanDue = true;
  }
  if (t >= st.end_ms) {
    s.storm = null;
    s.replanDue = true;
    addDecision(s, 'storm_guard', 'info', { passed: 1, soc: socPct(s) }, null);
  }
}

function replanNeeded(s: EngineState): boolean {
  if (s.replanDue || !s.plan) return true;
  if (s.ts - s.lastPlan_ms >= s.planInterval_ms) return true;
  const k = Math.floor((s.ts - s.plan.plan.t0_ms) / (30 * 60_000));
  const planned = s.plan.roll.socEndE[k - 1] ?? s.plan.problem.b0;
  return Math.abs(s.lumen.battE - planned) > DRIFT * s.world.cfg.household.battery.cap_kWh;
}

function accOutage(s: EngineState, dt_h: number): void {
  const o = s.outage;
  if (!o) return;
  const f = s.lumen.flow;
  o.acc.fromBattery += ((f[7] ?? 0) + (f[8] ?? 0)) * dt_h;
  o.acc.fromEv += (f[10] ?? 0) * dt_h;
  o.acc.fromPv += (f[0] ?? 0) * dt_h;
  o.acc.unserved += (f[O_UNSERVED] ?? 0) * dt_h;
  o.acc.baseUnserved += (s.base.flow[O_UNSERVED] ?? 0) * dt_h;
  o.acc.minSoc = Math.min(o.acc.minSoc, socPct(s));
}

const FF_STEP_MS = 5 * 60_000;

/** Advance with 5-min substeps and hourly re-plans (never teleports: the ledger stays closed). */
export function fastForward(s: EngineState, target: number): void {
  const interval = s.planInterval_ms;
  s.planInterval_ms = HOUR_MS;
  while (s.ts < target) substep(s, Math.min(FF_STEP_MS, target - s.ts));
  s.planInterval_ms = interval;
  s.replanDue = true;
}

/** Advance the simulation by dt_ms (≤ 60 s live, 5 min when fast-forwarding). */
export function substep(s: EngineState, dt_ms: number): void {
  scheduled(s);
  if (replanNeeded(s)) doReplan(s);
  else if (s.ts - s.lastAutonomy_ms >= s.planInterval_ms) recomputeAutonomy(s);
  const dt_h = dt_ms / HOUR_MS;
  const exo = s.world.exo(s.ts + dt_ms / 2);
  const cfg = s.world.cfg;
  const specs = s.world.specs;
  const stores0 = storesOf(s);
  const lc = lumenControl(s);
  const dhwKW = s.lumen.dhwIdx >= 0 ? s.lumen.out.kW[s.lumen.dhwIdx] ?? 0 : 0;
  stepSide(cfg, specs, s.lumen, exo, lc, dt_h, Math.max(0, exo.pv_kW - s.lumen.out.total + dhwKW));
  if (!s.gridUp && s.level >= 1) pushDeferred(cfg, specs, { ts: exo.ts, lt: exo.lt, truth: exo.truth, prevTruth: exo.prevTruth, tOut: exo.tOut, poa: exo.poa, sunElev: exo.sunElev }, s.lumen.load, s.lumen.out, s.ts + dt_ms);
  accumulate(s.today, s.lumen.flow, exo.price.imp, exo.price.exp, dt_h, s.gridUp);
  accumulate(s.life, s.lumen.flow, exo.price.imp, exo.price.exp, dt_h, s.gridUp);
  const served = s.lumen.out.total > 1e-9 ? Math.min(1, (s.lumen.flow[21] ?? 0) / s.lumen.out.total) : 1;
  for (let i = 0; i < specs.length; i++) s.applianceKWh[i] = (s.applianceKWh[i] ?? 0) + (s.lumen.out.kW[i] ?? 0) * served * dt_h;
  const bc = baselineControl(s);
  stepSide(cfg, specs, s.base, exo, bc, dt_h, 0);
  accumulate(s.todayBase, s.base.flow, exo.price.imp, exo.price.exp, dt_h, s.gridUp);
  accumulate(s.lifeBase, s.base.flow, exo.price.imp, exo.price.exp, dt_h, s.gridUp);
  addRolling(s.rolling, s.ts, s.lumen.flow, s.base.flow, exo.price.imp, exo.price.exp, dt_h, stores0);
  accOutage(s, dt_h);
  if (s.assert) {
    for (const side of [s.lumen, s.base]) {
      const v = checkFlows(toResult(side.flow), side.x);
      if (v.length) s.violations.push(...v.map((m) => `${hhmm(s.ts, s.city)} ${m}`));
    }
  }
  if (s.storm && !s.gridUp) {
    // Islanded, Storm Guard cannot charge: it stays 'ready' if the targets were met, else it stands idle.
    if (s.storm.guard === 'precharging') s.storm.guard = 'idle';
  } else if (s.storm) {
    const hh = cfg.household;
    const ready = s.lumen.battE >= 0.97 * hh.battery.cap_kWh
      && (!s.ev.plugged || s.lumen.evE >= (s.settings.stormEvTarget_pct / 100) * hh.ev.cap_kWh - 0.5);
    s.storm.guard = !s.settings.stormGuard ? 'idle' : ready ? 'ready' : 'precharging';
  }
  if (s.gridUp) s.minSocUp_pct = Math.min(s.minSocUp_pct, socPct(s));
  s.lastExo = exo;
  s.ts += dt_ms;
  const date = local(s.ts, s.city).date;
  if (date !== s.todayDate) rollover(s, date);
}

/** Close the local day: append the day record, roll the month, reset the day ledger. */
export function rollover(s: EngineState, newDate: string): void {
  const cfg = s.world.cfg;
  const prev = s.todayDate;
  const { y, m } = parseDate(prev);
  const capCredit = cfg.tariff.kind === 'pvpc';
  // While warming up, the closing (partial) day is already in the history as a full day.
  if (!s.warming) {
    const rec = toRecord(s.today, s.todayBase, cfg.household.tariff.fixed_perMonth / daysInMonth(y, m), capCredit);
    s.days.push({ date: prev, ...rec });
    s.dayMoney.push({ date: prev, importCost: s.today.importCost, exportCredit: s.today.exportCredit, baseImportCost: s.todayBase.importCost,
      baseExportCredit: s.todayBase.exportCredit, import_kWh: s.today.import, export_kWh: s.today.export });
    while (s.days.length > DAY_BUFFER) s.days.shift(); // two months, so a 31-day month closes whole
    while (s.dayMoney.length > DAY_BUFFER) s.dayMoney.shift();
    if (prev.slice(0, 7) !== newDate.slice(0, 7)) closeMonth(s, prev.slice(0, 7));
  }
  s.todayDate = newDate;
  s.today = newAcc();
  s.todayBase = newAcc();
  s.applianceKWh.fill(0);
  s.noArbDate = '';
  refreshQueue(s);
  markChanged(s, 'days', 'bill');
  updateBill(s);
}

function closeMonth(s: EngineState, month: string): void {
  const cfg = s.world.cfg;
  const lumen: Acc = newAcc();
  const base: Acc = newAcc();
  for (const d of s.days.filter((x) => x.date.startsWith(month))) {
    lumen.pv += d.pv_kWh;
    lumen.home += d.home_kWh;
    lumen.ev += d.ev_kWh;
    lumen.import += d.import_kWh;
    lumen.export += d.export_kWh;
    lumen.fromPv += d.fromPv_kWh;
    lumen.fromBatt += d.fromBattery_kWh;
    lumen.fromGrid += d.fromGrid_kWh;
    lumen.fromEv += d.fromEv_kWh;
    lumen.outage_h += d.outage_h;
  }
  const money = s.dayMoney.filter((x) => x.date.startsWith(month));
  const add = (a: Acc, imp: number, exp: number): void => {
    a.importCost += imp;
    a.exportCredit += exp;
  };
  for (const d of money) {
    add(lumen, d.importCost, d.exportCredit);
    add(base, d.baseImportCost, d.baseExportCredit);
  }
  const rec = toRecord(lumen, base, cfg.household.tariff.fixed_perMonth, cfg.tariff.kind === 'pvpc');
  s.months.push({ month, ...rec });
  while (s.months.length > 12) s.months.shift();
  markChanged(s, 'months');
}
