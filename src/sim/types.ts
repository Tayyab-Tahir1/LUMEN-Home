// Engine facade used by the server (SPEC §2). The stub (S1) and the real engine (S2) both implement it.
import type {
  CityId,
  Command,
  DayType,
  Role,
  SimSlowState,
  SimSnapshot,
  SlowKey,
  Speed,
} from '../shared/contract';

export interface SimOptions {
  city: CityId;
  dayType?: DayType;
  seed?: number;
  startLocalHour?: number;
  speed?: Speed;
}

export type ApplyResult = { ok: true } | { ok: false; code: 'invalid' | 'forbidden'; message: string };

export interface Simulation {
  tick(dtWall_ms: number): { snap: SimSnapshot; changed: SlowKey[] };
  apply(cmd: Command, role: Role): ApplyResult;
  snapshot(): SimSnapshot;
  slowState(): SimSlowState;
  slowParts(keys: SlowKey[]): Partial<SimSlowState>;
  /** ≤ 1.5 KB JSON summary for the assistant. */
  chatContext(): string;
}

export const SLOW_KEYS: readonly SlowKey[] = [
  'household', 'settings', 'forecast', 'plan', 'decisions', 'bill', 'months', 'days', 'events', 'chat',
];
