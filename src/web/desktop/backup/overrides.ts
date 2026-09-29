// Per-appliance outage overrides: options, toasts and tier explanations for the load tiers card.
import type { Settings, Tier } from '../../../shared/contract';

export type Override = Settings['overrides'][string];

export const OVERRIDE_OPTIONS: ReadonlyArray<{ value: Override; label: string; hint: string }> = [
  { value: 'auto', label: 'Auto', hint: 'Lumen decides' },
  { value: 'on', label: 'On', hint: 'Keep it on' },
  { value: 'off', label: 'Off', hint: 'Keep it off' },
  { value: 'protect', label: 'Protect', hint: 'Keep it on through an outage' },
];

const OVERRIDE_TOAST: Record<Override, string> = {
  auto: 'Lumen decides',
  on: 'kept on',
  off: 'kept off',
  protect: 'stays on through outages',
};

export function overrideToast(name: string, o: Override): string {
  return `${name}: ${OVERRIDE_TOAST[o]}`;
}

export function overrideOf(overrides: Settings['overrides'], id: string): Override {
  return overrides[id] ?? 'auto';
}

export const TIER_ORDER: readonly Tier[] = ['critical', 'essential', 'comfort'];

export const TIER_NOTE: Record<Tier, string> = {
  critical: 'Never switched off.',
  essential: 'Kept on, eased into eco mode when the battery has to stretch.',
  comfort: 'First to go when the grid is down.',
};

/** Marker for appliances Lumen would switch off (or has switched off) to reach the goal. */
export function shedMarker(island: boolean): string {
  return island ? 'Switched off for this outage' : 'Switched off in an outage';
}
