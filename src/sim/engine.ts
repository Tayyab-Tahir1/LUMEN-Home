// The real engine behind the `Simulation` facade (SPEC §2). Pure TS: time only advances through tick().
import type { Command, Role, SimSlowState, SimSnapshot, SlowKey } from '../shared/contract';
import { createState, type BuildOptions } from './build';
import { applyCommand } from './commands';
import type { Acc } from './ledger';
import { buildSnapshot, chatContext, slowParts, slowState } from './snapshot';
import type { EngineState } from './state';
import { syncLiveEvent, substep } from './step';
import { local } from './time';
import { SLOW_KEYS, type ApplyResult, type SimOptions, type Simulation } from './types';

export const MAX_SUBSTEP_MS = 60_000;

export interface EngineOptions extends SimOptions {
  /** Run `checkFlows` on every substep (also enabled by LUMEN_ASSERT=1 where an environment exists). */
  assert?: boolean;
}

export interface Diagnostics {
  violations: string[];
  life: Acc;
  lifeBase: Acc;
  battE: number;
  evE: number;
  substeps: number;
  minSocUp_pct: number;
  warm: { t0: number; battE0: number; evE0: number };
}

function envAssert(): boolean {
  const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env;
  return env?.LUMEN_ASSERT === '1';
}

export class Engine implements Simulation {
  private s: EngineState;
  private substeps = 0;

  constructor(opts: EngineOptions) {
    this.s = createState(this.buildOptions(opts));
  }

  private buildOptions(o: EngineOptions): BuildOptions {
    return {
      city: o.city, dayType: o.dayType ?? 'average', seed: o.seed ?? 1, startLocalHour: o.startLocalHour ?? 17.5,
      speed: o.speed ?? 60, assert: o.assert ?? envAssert(),
    };
  }

  tick(dtWall_ms: number): { snap: SimSnapshot; changed: SlowKey[] } {
    const s = this.s;
    if (!s.paused && Number.isFinite(dtWall_ms) && dtWall_ms > 0) {
      const simDt = dtWall_ms * s.speed;
      const n = Math.max(1, Math.ceil(simDt / MAX_SUBSTEP_MS));
      for (let i = 0; i < n; i++) substep(s, simDt / n);
      this.substeps += n;
      syncLiveEvent(s);
    }
    s.seq += 1;
    const changed = this.drain();
    return { snap: buildSnapshot(s), changed };
  }

  private drain(): SlowKey[] {
    const s = this.s;
    const changed = SLOW_KEYS.filter((k) => s.changed.has(k));
    s.changed.clear();
    if (changed.length > 0) s.slowRev += 1;
    return changed;
  }

  apply(cmd: Command, role: Role): ApplyResult {
    const prev = this.s;
    const res = applyCommand(prev, cmd, role, (o) => {
      this.s = createState({ ...o, startLocalHour: localHourOf(prev), speed: prev.speed, assert: prev.assert });
      this.s.paused = prev.paused;
      this.s.seq = prev.seq;
      this.s.slowRev = prev.slowRev + 1;
      for (const k of SLOW_KEYS) if (k !== 'chat') this.s.changed.add(k);
    });
    return res;
  }

  snapshot(): SimSnapshot {
    return buildSnapshot(this.s);
  }

  slowState(): SimSlowState {
    return slowState(this.s);
  }

  slowParts(keys: SlowKey[]): Partial<SimSlowState> {
    return slowParts(this.s, keys);
  }

  chatContext(): string {
    return chatContext(this.s);
  }

  diagnostics(): Diagnostics {
    const s = this.s;
    return {
      violations: [...s.violations], life: { ...s.life }, lifeBase: { ...s.lifeBase }, battE: s.lumen.battE, evE: s.lumen.evE,
      substeps: this.substeps, minSocUp_pct: s.minSocUp_pct, warm: { ...s.warm },
    };
  }
}

function localHourOf(s: EngineState): number {
  return local(s.ts, s.city).hour;
}

export function createSimulation(opts: SimOptions): Simulation {
  return new Engine(opts);
}

export function createEngine(opts: EngineOptions): Engine {
  return new Engine(opts);
}
