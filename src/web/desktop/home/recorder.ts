// Client-side record of today's measured solar and home power (the contract carries forecasts, not intraday history).
// One sample per 5 simulated minutes; restarts when the clock jumps backwards or the household changes.
import { create } from 'zustand';
import type { SimSnapshot } from '../../../shared/contract';

export interface ActualSample {
  t: number;
  pv: number;
  load: number;
}

export interface ActualsState {
  city: string | null;
  samples: ActualSample[];
}

const STEP_MS = 5 * 60_000;
const KEEP_MS = 24 * 3_600_000;
const MAX_GAP_MS = 2 * 3_600_000;

/** Next record state for a snapshot, or the same object when no sample is due. */
export function nextActuals(prev: ActualsState, snap: SimSnapshot): ActualsState {
  const t = snap.ts_ms;
  const last = prev.samples[prev.samples.length - 1];
  const restart = prev.city !== snap.city || (last !== undefined && (t < last.t || t - last.t > MAX_GAP_MS));
  const base = restart ? [] : prev.samples;
  const tail = base[base.length - 1];
  if (!restart && tail !== undefined && t - tail.t < STEP_MS) return prev;
  const sample: ActualSample = { t, pv: snap.pv.kW, load: snap.home.served_kW + Math.max(0, snap.ev.kW) };
  return { city: snap.city, samples: [...base.filter((s) => s.t >= t - KEEP_MS), sample] };
}

export const useActuals = create<ActualsState>()(() => ({ city: null, samples: [] }));

export function recordSnap(snap: SimSnapshot): void {
  const prev = useActuals.getState();
  const next = nextActuals(prev, snap);
  if (next !== prev) useActuals.setState(next, true);
}
