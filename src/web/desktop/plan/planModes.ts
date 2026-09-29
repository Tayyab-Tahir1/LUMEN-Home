// Plain-language labels and fills for the plan lanes and the strategy picker. Colours are theme variables only.
import type { BattMode, EvMode, Strategy } from '../../../shared/contract';

/** Pattern fills drawn by <LanePatterns/>; the key is appended to the board's unique id prefix. */
export type LanePattern = 'hatch' | 'solarStripe' | 'exportStripe';

export interface ModeStyle {
  label: string;
  /** Solid colour or colour-mix tint; ignored when `pattern` is set. */
  fill: string;
  pattern?: LanePattern;
  /** Dashed outline instead of a fill (car away). */
  outline?: boolean;
  /** True when the fill is a full-strength source colour, so labels need the on-solid ink. */
  solid?: boolean;
  /** Quiet fill that needs a hairline edge to read against the card (both skins). */
  edge?: boolean;
  /** Busy pattern: the label sits on a small surface chip. */
  chip?: boolean;
}

const tint = (color: string, pct: number): string => `color-mix(in srgb, ${color} ${pct}%, transparent)`;

export const BATT_STYLE: Record<BattMode, ModeStyle> = {
  charge: { label: 'Charging', fill: 'var(--color-battery)', solid: true },
  discharge: { label: 'Selling to grid', fill: tint('var(--color-battery)', 35), pattern: 'exportStripe', chip: true },
  self: { label: 'Covering the house', fill: tint('var(--color-battery)', 35) },
  hold: { label: 'Holding for later', fill: 'var(--color-surface-sunk)', pattern: 'hatch', edge: true },
  island: { label: 'Island backup', fill: tint('var(--color-battery)', 60) },
};

export const EV_STYLE: Record<EvMode, ModeStyle> = {
  charge: { label: 'Charging', fill: 'var(--color-ev)', solid: true },
  solar: { label: 'Charging from solar', fill: tint('var(--color-ev)', 45), pattern: 'solarStripe', chip: true },
  v2h: { label: 'Powering the house', fill: tint('var(--color-ev)', 55) },
  off: { label: 'Plugged in, waiting', fill: 'var(--color-surface-sunk)', edge: true },
  away: { label: 'Away', fill: 'transparent', outline: true },
};

/** Legend order: what the battery / car does, most active first. */
export const BATT_LEGEND: readonly BattMode[] = ['charge', 'self', 'hold', 'discharge'];
export const EV_LEGEND: readonly EvMode[] = ['charge', 'solar', 'v2h', 'off', 'away'];

export const STRATEGY_OPTIONS: ReadonlyArray<{ value: Strategy; label: string }> = [
  { value: 'smart', label: 'Smart' },
  { value: 'self', label: 'Self-use' },
  { value: 'backup', label: 'Backup first' },
];

export const STRATEGY_TEXT: Record<Strategy, string> = {
  smart: 'Buys cheap, uses solar first, sells when it pays — always keeps your reserve.',
  self: 'Stores your own solar for the evening; never buys from the grid to store.',
  backup: 'Keeps the battery full at all times, ready for an outage.',
};

export const STRATEGY_LABEL: Record<Strategy, string> = { smart: 'Smart', self: 'Self-use', backup: 'Backup first' };
