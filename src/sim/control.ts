// Per-substep control decisions: Lumen follows the current plan step (with SoC tracking) or island rules;
// the baseline is plain self-consumption with EV charging on plug-in.
import { v2hFloorE } from './evsched';
import { BM, EM } from './flows';
import { EV_ETA, etaBatt, type Control } from './house';
import { PLAN_STEP_MS, evLimitE } from './planning';
import type { EngineState } from './state';
import { HOUR_MS } from './time';

const TRACK_B = 0.01; // fraction of battery capacity
const TRACK_EV = 0.005; // fraction of EV capacity
/** Storm Guard starts charging at full power this long before it would otherwise be too late (h). */
const GUARD_MARGIN_H = 0.25;
const FULL_TOL = 0.001; // fraction of capacity

/**
 * Storm Guard in the live controller. The plan decides WHEN to pre-charge (cheapest hours); this latest-start rule
 * guarantees the battery is full (and a plugged car at its storm target) at the ETA even when the ETA falls inside a
 * 30-min plan stage, and inside the storm window it never lets either discharge while the grid is up.
 */
function stormGuard(s: EngineState, c: Control): void {
  const st = s.storm;
  if (!st || !s.settings.stormGuard || !s.gridUp) return;
  const hh = s.world.cfg.household;
  const toEta_h = Math.max(0, (st.eta_ms - s.ts) / HOUR_MS);
  const battNeed_h = (hh.battery.cap_kWh - s.lumen.battE) / (etaBatt(s.world.cfg) * hh.battery.charge_kW);
  const battFull = s.lumen.battE >= (1 - FULL_TOL) * hh.battery.cap_kWh;
  if (st.started || battNeed_h + GUARD_MARGIN_H >= toEta_h) {
    c.battMode = battFull ? BM.hold : BM.charge;
    c.battCmd_kW = hh.battery.charge_kW;
  }
  if (!s.ev.plugged) return;
  const evTarget = (s.settings.stormEvTarget_pct / 100) * hh.ev.cap_kWh;
  const evNeed_h = Math.max(0, evTarget - s.lumen.evE) / (EV_ETA * hh.ev.charger_kW);
  if (st.started || evNeed_h + GUARD_MARGIN_H >= toEta_h) c.evMode = s.lumen.evE < evTarget - FULL_TOL * hh.ev.cap_kWh ? EM.charge : EM.solar;
}

export function lumenControl(s: EngineState): Control {
  const c = s.lumenCtl;
  const hh = s.world.cfg.household;
  const st = s.settings;
  c.gridUp = s.gridUp;
  c.plugged = s.ev.plugged;
  c.overrides = st.overrides;
  c.smart = true;
  c.alwaysExport = false;
  c.capToBackup = true;
  c.avgWeek = false;
  c.v2hEnabled = st.v2hEnabled;
  c.v2hFloorE = v2hFloorE(st, s.world.cfg, s.ts); // commute guard: never below tomorrow's trip × 1.3
  c.reserveE = (st.reserve_pct / 100) * hh.battery.cap_kWh;
  c.level = s.gridUp ? 0 : s.level;
  c.evChargeCap_kW = Infinity;
  c.evMaxE = evLimitE(st, hh.ev.cap_kWh, s.storm !== null); // a boost too stops at the charge target
  if (!s.gridUp) {
    c.battMode = BM.island;
    c.battCmd_kW = 0;
    c.evMode = s.lumen.battE >= 0.95 * hh.battery.cap_kWh && s.level < 2 ? EM.solar : EM.off;
    return c;
  }
  const plan = s.plan;
  const k = plan ? Math.floor((s.ts - plan.plan.t0_ms) / PLAN_STEP_MS) : -1;
  const step = plan?.roll.steps[k];
  if (!plan || !step) {
    c.battMode = BM.self;
    c.battCmd_kW = 0;
    c.evMode = EM.solar;
  } else {
    c.battMode = step.bm === BM.island ? BM.self : step.bm;
    c.battCmd_kW = step.cmd_kW;
    c.evMode = step.em === EM.away ? EM.off : step.em;
    const endB = plan.roll.socEndE[k] ?? hh.battery.cap_kWh;
    const endE = plan.roll.evEndE[k] ?? 0;
    if (c.battMode === BM.charge && s.lumen.battE >= endB + TRACK_B * hh.battery.cap_kWh) c.battMode = BM.hold;
    if (c.battMode === BM.discharge && s.lumen.battE <= endB - TRACK_B * hh.battery.cap_kWh) c.battMode = BM.hold;
    if (c.evMode === EM.charge && s.lumen.evE >= endE + TRACK_EV * hh.ev.cap_kWh) c.evMode = EM.solar;
    if (c.evMode === EM.v2h && s.lumen.evE <= endE - TRACK_EV * hh.ev.cap_kWh) c.evMode = EM.off;
  }
  stormGuard(s, c);
  if (s.boostEv) c.evMode = EM.charge;
  return c;
}

export function baselineControl(s: EngineState): Control {
  const c = s.baseCtl;
  const hh = s.world.cfg.household;
  const st = s.settings;
  const target = (st.evTarget_pct / 100) * hh.ev.cap_kWh;
  c.gridUp = s.gridUp;
  c.plugged = s.ev.plugged;
  c.overrides = st.overrides;
  c.smart = false;
  c.alwaysExport = true;
  c.capToBackup = false;
  c.avgWeek = false;
  c.v2hEnabled = false;
  c.v2hFloorE = 0;
  c.reserveE = (st.reserve_pct / 100) * hh.battery.cap_kWh;
  c.level = 0;
  c.battMode = s.gridUp ? BM.self : BM.island;
  c.battCmd_kW = 0;
  c.evMode = s.base.evE < target - 0.01 ? EM.charge : EM.off;
  c.evChargeCap_kW = Infinity;
  c.evMaxE = target;
  return c;
}
