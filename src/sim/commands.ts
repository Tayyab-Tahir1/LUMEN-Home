// Command validation and application (contract ConsoleCommand / UserCommand). `story` belongs to the server.
import {
  CONSOLE_ONLY, type CityId, type Command, type DayType, type OutageCause, type Role, type Settings, type ShedGoal, type Speed,
  type Strategy, type Weather,
} from '../shared/contract';
import { formatDuration, formatPercent } from '../shared/format';
import { addDecision } from './decisions';
import { doReplan, recomputeAutonomy } from './engine-plan';
import { awaySched, pluggedSched, tripKWh } from './evsched';
import { evAtLimit, evLimitE } from './planning';
import { shiftCarStores } from './rolling';
import type { ApplyResult } from './types';
import { endOutage, fastForward, startOutage } from './step';
import { markChanged, type EngineState } from './state';
import { HOUR_MS, hhmm, nextLocal, parseHhmm } from './time';
import { peek } from './snapshot';

const CITIES: readonly CityId[] = ['tallinn', 'helsinki', 'valencia', 'lviv'];
const DAY_TYPES: readonly DayType[] = ['average', 'summer', 'winter'];
const WEATHERS: readonly Weather[] = ['clear', 'partly', 'overcast', 'rain', 'snow', 'storm'];
const SPEEDS: readonly Speed[] = [1, 60, 300, 1800, 3600];
const CAUSES: readonly OutageCause[] = ['storm', 'scheduled', 'emergency', 'fault', 'maintenance', 'system', 'manual'];
const STRATEGIES: readonly Strategy[] = ['smart', 'self', 'backup'];
const GOALS: readonly ShedGoal[] = ['sunrise', 'restore', 'max'];
const OVERRIDES = ['auto', 'on', 'off', 'protect'] as const;
/** Storm window without an announced outage (h). */
const STORM_WINDOW_H = 3;

export interface Rebuild {
  (o: { city: CityId; dayType: DayType; seed: number }): void;
}

const ok: ApplyResult = { ok: true };
const invalid = (message: string): ApplyResult => ({ ok: false, code: 'invalid', message });
const isNum = (x: unknown, lo: number, hi: number): x is number => typeof x === 'number' && Number.isFinite(x) && x >= lo && x <= hi;

function userNote(s: EngineState, title: string, text: string): void {
  s.replanDue = true;
  doReplan(s);
  addDecision(s, 'user', 'info', { title, text }, null);
  markChanged(s, 'settings');
}

function setSettings(s: EngineState, patch: Partial<Settings>): void {
  s.settings = { ...s.settings, ...patch };
  markChanged(s, 'settings');
}

function applyConsole(s: EngineState, cmd: Command, rebuild: Rebuild): ApplyResult | null {
  switch (cmd.type) {
    case 'setCity':
      if (!CITIES.includes(cmd.city)) return invalid('unknown city');
      rebuild({ city: cmd.city, dayType: s.dayType, seed: s.seed });
      return ok;
    case 'setDayType':
      if (!DAY_TYPES.includes(cmd.dayType)) return invalid('unknown day type');
      rebuild({ city: s.city, dayType: cmd.dayType, seed: s.seed });
      return ok;
    case 'reset':
      if (cmd.seed !== undefined && !(isNum(cmd.seed, 0, 2 ** 32 - 1) && Number.isInteger(cmd.seed))) return invalid('seed must be a non-negative integer');
      rebuild({ city: s.city, dayType: s.dayType, seed: cmd.seed ?? s.seed });
      return ok;
    case 'setWeather':
      if (cmd.weather !== null && !WEATHERS.includes(cmd.weather)) return invalid('unknown weather');
      s.world.setOverride(cmd.weather);
      s.replanDue = true;
      return ok;
    case 'setSpeed':
      if (!SPEEDS.includes(cmd.speed)) return invalid('speed must be 1, 60, 300, 1800 or 3600');
      s.speed = cmd.speed;
      return ok;
    case 'setPaused':
      if (typeof cmd.paused !== 'boolean') return invalid('paused must be boolean');
      s.paused = cmd.paused;
      return ok;
    case 'jumpTo':
      if (!isNum(cmd.localHour, 0, 23.99)) return invalid('localHour must be within 0–24');
      fastForward(s, nextLocal(s.ts, s.city, cmd.localHour));
      return ok;
    default:
      return null;
  }
}

function applyGrid(s: EngineState, cmd: Command): ApplyResult | null {
  switch (cmd.type) {
    case 'startOutage': {
      if (cmd.durationH !== null && ![1, 4, 12, 48, 72].includes(cmd.durationH)) return invalid('durationH must be 1, 4, 12, 48, 72 or null');
      if (!['now', 'day', 'night'].includes(cmd.at)) return invalid('at must be now, day or night');
      if (cmd.cause !== undefined && !CAUSES.includes(cmd.cause)) return invalid('unknown cause');
      if (!s.gridUp) return invalid('the grid is already down');
      if (cmd.at !== 'now') fastForward(s, nextLocal(s.ts, s.city, cmd.at === 'day' ? 10 : 20));
      startOutage(s, cmd.durationH, cmd.cause ?? 'manual');
      return ok;
    }
    case 'restoreGrid':
      if (!s.gridUp) endOutage(s, true);
      return ok;
    case 'stormWarning': {
      if (!isNum(cmd.etaH, 0.25, 36)) return invalid('etaH must be within 0.25–36 h');
      if (cmd.outageH !== null && !isNum(cmd.outageH, 0.25, 72)) return invalid('outageH must be within 0.25–72 h or null');
      const eta = s.ts + cmd.etaH * HOUR_MS;
      s.storm = {
        eta_ms: eta, end_ms: eta + (cmd.outageH ?? STORM_WINDOW_H) * HOUR_MS, outageH: cmd.outageH, started: false,
        guard: s.settings.stormGuard ? 'precharging' : 'idle',
      };
      doReplan(s, true);
      const cost = Math.max(0, s.plan?.protectionCost ?? 0);
      const guard = s.settings.stormGuard;
      addDecision(s, 'storm_guard', 'alert', {
        eta: hhmm(s.storm.eta_ms, s.city), evTarget: s.ev.plugged ? s.settings.stormEvTarget_pct : 0, cost, off: guard ? 0 : 1,
        soc: (100 * s.lumen.battE) / s.world.cfg.household.battery.cap_kWh,
      }, guard ? -cost : null);
      return ok;
    }
    case 'priceSpike': {
      if (!isNum(cmd.mult, 1.1, 20)) return invalid('mult must be within 1.1–20');
      if (!isNum(cmd.startsInH, 0, 36) || !isNum(cmd.durationH, 0.25, 24)) return invalid('spike window out of range');
      const start = s.ts + cmd.startsInH * HOUR_MS;
      s.world.spike = { start_ms: start, end_ms: start + cmd.durationH * HOUR_MS, mult: cmd.mult };
      doReplan(s);
      const p = s.world.exo(start + 1).price.imp;
      addDecision(s, 'spike', 'alert', { start: hhmm(start, s.city), end: hhmm(start + cmd.durationH * HOUR_MS, s.city), price: p, mult: cmd.mult }, null);
      return ok;
    }
    default:
      return null;
  }
}

function applyEv(s: EngineState, cmd: Extract<Command, { type: 'setEv' }>): ApplyResult {
  const hh = s.world.cfg.household;
  if (cmd.target_pct !== undefined && !isNum(cmd.target_pct, 20, 100)) return invalid('target_pct must be within 20–100');
  if (cmd.departure_hhmm !== undefined && parseHhmm(cmd.departure_hhmm) === null) return invalid('departure_hhmm must be HH:MM');
  if (cmd.arriveSoc_pct !== undefined && !isNum(cmd.arriveSoc_pct, 0, 100)) return invalid('arriveSoc_pct must be within 0–100');
  if (cmd.v2hFloor_pct !== undefined && !isNum(cmd.v2hFloor_pct, 10, 90)) return invalid('v2hFloor_pct must be within 10–90');
  if (cmd.plugged !== undefined && typeof cmd.plugged !== 'boolean') return invalid('plugged must be boolean');
  if (cmd.v2hEnabled !== undefined && typeof cmd.v2hEnabled !== 'boolean') return invalid('v2hEnabled must be boolean');
  if (cmd.stayHomeInOutage !== undefined && typeof cmd.stayHomeInOutage !== 'boolean') return invalid('stayHomeInOutage must be boolean');
  const patch: Partial<Settings> = {};
  if (cmd.target_pct !== undefined) patch.evTarget_pct = cmd.target_pct;
  if (cmd.departure_hhmm !== undefined) patch.evDeparture_hhmm = cmd.departure_hhmm;
  if (cmd.v2hEnabled !== undefined) patch.v2hEnabled = cmd.v2hEnabled;
  if (cmd.v2hFloor_pct !== undefined) patch.v2hFloor_pct = cmd.v2hFloor_pct;
  if (cmd.stayHomeInOutage !== undefined) patch.evStayHomeInOutage = cmd.stayHomeInOutage;
  setSettings(s, patch);
  const notes: string[] = [];
  if (cmd.plugged === true && !s.ev.plugged) {
    const e = cmd.arriveSoc_pct !== undefined ? (cmd.arriveSoc_pct / 100) * hh.ev.cap_kWh : Math.max(0, s.lumen.evE - s.pendingTrip);
    const baseE = cmd.arriveSoc_pct !== undefined ? e : Math.max(0, s.base.evE - s.pendingTrip);
    // A set SoC is not energy either side stored or used (R5); the trip itself is driven by both sides alike.
    if (cmd.arriveSoc_pct !== undefined) shiftCarStores(s.rolling, e - s.lumen.evE, baseE - s.base.evE);
    s.lumen.evE = e;
    s.base.evE = baseE;
    s.pendingTrip = 0;
    s.ev = pluggedSched(s.world.cfg, s.settings.evDeparture_hhmm, s.ts);
    s.evPluggedAt = s.ts;
    notes.push(`The car is home at ${Math.round((100 * e) / hh.ev.cap_kWh)}%.`);
  } else if (cmd.plugged === false && s.ev.plugged) {
    s.pendingTrip = tripKWh(s.world.cfg, s.ts);
    s.ev = awaySched(s.world.cfg, s.ts);
    s.boostEv = false;
    notes.push('The car left.');
  } else if (cmd.departure_hhmm !== undefined && s.ev.plugged) {
    s.ev = pluggedSched(s.world.cfg, s.settings.evDeparture_hhmm, s.ts);
  }
  if (cmd.target_pct !== undefined || cmd.departure_hhmm !== undefined) {
    notes.push(`Target ${s.settings.evTarget_pct}% by ${s.settings.evDeparture_hhmm}.`);
  }
  if (cmd.v2hEnabled !== undefined) notes.push(cmd.v2hEnabled ? `The car can back up the house down to ${s.settings.v2hFloor_pct}%.` : 'The car will not power the house.');
  if (cmd.stayHomeInOutage !== undefined) notes.push(cmd.stayHomeInOutage ? 'The car stays home during an outage.' : 'During an outage the car keeps its routine.');
  userNote(s, 'Car settings updated', `${notes.join(' ')} Lumen re-planned charging.`.trim());
  return ok;
}

function applyUser(s: EngineState, cmd: Command): ApplyResult {
  const hh = s.world.cfg.household;
  switch (cmd.type) {
    case 'setStrategy':
      if (!STRATEGIES.includes(cmd.strategy)) return invalid('unknown strategy');
      setSettings(s, { strategy: cmd.strategy });
      userNote(s, `Strategy: ${cmd.strategy}`, cmd.strategy === 'smart' ? 'Lumen optimises battery and car against prices and forecasts.'
        : cmd.strategy === 'self' ? 'The battery stores solar for the evening; the car charges as late as possible before departure.'
          : 'The battery stays full for outages; the car charges as late as possible before departure.');
      return ok;
    case 'setReserve':
      if (!isNum(cmd.pct, 0, 100)) return invalid('pct must be within 0–100');
      setSettings(s, { reserve_pct: cmd.pct });
      userNote(s, `Backup reserve ${formatPercent(cmd.pct)}`, `Lumen keeps ${(hh.battery.cap_kWh * cmd.pct / 100).toFixed(1)} kWh for outages.`);
      return ok;
    case 'setEv':
      return applyEv(s, cmd);
    case 'setAppliance': {
      const i = s.world.specs.findIndex((a) => a.id === cmd.id);
      if (i < 0) return invalid(`unknown appliance ${cmd.id}`);
      if (!OVERRIDES.includes(cmd.override)) return invalid('override must be auto, on, off or protect');
      const spec = s.world.specs[i];
      setSettings(s, { overrides: { ...s.settings.overrides, [cmd.id]: cmd.override } });
      if (cmd.override === 'on' && spec?.model.kind === 'cycle') {
        s.lumen.load.manual[i] = s.ts;
        s.base.load.manual[i] = s.ts;
      }
      const verb = { auto: 'back on automatic', on: 'switched on', off: 'switched off', protect: 'protected from shedding' }[cmd.override];
      userNote(s, `${spec?.name ?? cmd.id} ${verb}`, `Lumen re-planned around it.`);
      return ok;
    }
    case 'setStormGuard':
      if (typeof cmd.enabled !== 'boolean') return invalid('enabled must be boolean');
      setSettings(s, { stormGuard: cmd.enabled });
      userNote(s, `Storm Guard ${cmd.enabled ? 'on' : 'off'}`, cmd.enabled ? 'Before forecast storms Lumen fills the battery and the car.' : 'Lumen will not pre-charge before storms.');
      return ok;
    case 'setShedGoal':
      if (!GOALS.includes(cmd.goal)) return invalid('unknown goal');
      setSettings(s, { shedGoal: cmd.goal });
      recomputeAutonomy(s);
      userNote(s, 'Backup goal updated', `During an outage Lumen now aims for ${cmd.goal === 'max' ? 'the longest possible backup' : cmd.goal === 'sunrise' ? 'sunrise' : 'the expected restore time'}: ${formatDuration(s.autonomy.shed_h)} with smart shedding.`);
      return ok;
    case 'boostEv': {
      if (!s.ev.plugged) return invalid('the car is not plugged in');
      const cap = s.world.cfg.household.ev.cap_kWh;
      const storm = s.storm !== null;
      if (evAtLimit(s.settings, cap, storm, s.lumen.evE)) return invalid('the car is already at its charge target');
      s.boostEv = true;
      userNote(s, 'Charging the car now', `Full power to ${Math.round((100 * evLimitE(s.settings, cap, storm)) / cap)}%, regardless of price.`);
      return ok;
    }
    case 'resolveProposal':
      return invalid('assistant proposals are handled by the server');
    default:
      return invalid('unknown command');
  }
}

export function applyCommand(s: EngineState, cmd: Command, role: Role, rebuild: Rebuild): ApplyResult {
  if (!cmd || typeof cmd !== 'object' || typeof (cmd as { type?: unknown }).type !== 'string') return invalid('malformed command');
  if (CONSOLE_ONLY.has(cmd.type) && role !== 'console') return { ok: false, code: 'forbidden', message: `${cmd.type} is console-only` };
  if (cmd.type === 'story') return invalid('story mode is handled by the server');
  const rebuilt = cmd.type === 'setCity' || cmd.type === 'setDayType' || cmd.type === 'reset';
  const res = applyConsole(s, cmd, rebuild) ?? applyGrid(s, cmd) ?? applyUser(s, cmd);
  if (res.ok && !rebuilt) peek(s);
  return res;
}
