// Engine facade consumed by the server (SPEC §2): the real simulation engine.
export { createSimulation } from './engine';
export type { ApplyResult, SimOptions, Simulation } from './types';
export { SLOW_KEYS } from './types';
