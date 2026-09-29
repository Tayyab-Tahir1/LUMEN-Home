// Colours and legend for the Energy charts. Everything points at theme variables.
import type { Source } from '../../../shared/contract';
import type { LegendItem } from '../../components/ui/legendData';
import { NODE_COLOR, NODE_LABEL } from '../../app/flowLabels';

/**
 * Export is solar sold back to the grid, so it is drawn in the PV source colour — full strength, the same rule
 * every flow follows (brand-guidelines "a flow is always drawn in its source colour"). A translucent PV mix used
 * to stand in for this, but a low-alpha wash over a cool dark surface shifts amber toward a dull olive (M4,
 * docs/briefs/S3-fixes.md): the position below the zero line is what marks it as export, not opacity.
 */
export const EXPORT_FILL = 'var(--color-pv)';

/** Grid gets a 45° hatch as a second cue next to the EV blue (the pair is close for colour-blind readers). */
export const GRID_HATCH_CSS =
  'repeating-linear-gradient(135deg, var(--color-grid) 0 2.2px, color-mix(in srgb, var(--color-grid) 45%, var(--color-surface)) 2.2px 3.6px)';

/** Hover wash behind the active column. */
export const ACTIVE_WASH = 'color-mix(in srgb, var(--color-ink) 6%, transparent)';

export const SUPPLY_LABEL: Record<Source, string> = {
  pv: NODE_LABEL.pv,
  battery: NODE_LABEL.battery,
  ev: NODE_LABEL.ev,
  grid: NODE_LABEL.grid,
};

/** Swatch colour per stack source (CSS background, so the Grid swatch can carry the hatch). */
export function sourceSwatch(s: Source): string {
  return s === 'grid' ? GRID_HATCH_CSS : NODE_COLOR[s];
}

/** Fixed legend order: Solar · Battery · Car · Grid, then the export below the line. */
export const SUPPLY_LEGEND: readonly LegendItem[] = [
  { key: 'pv', label: SUPPLY_LABEL.pv, color: sourceSwatch('pv') },
  { key: 'battery', label: SUPPLY_LABEL.battery, color: sourceSwatch('battery') },
  { key: 'ev', label: SUPPLY_LABEL.ev, color: sourceSwatch('ev') },
  { key: 'grid', label: SUPPLY_LABEL.grid, color: sourceSwatch('grid') },
  { key: 'export', label: 'Sold to grid', color: EXPORT_FILL },
];

/** Stable, CSS-safe id for SVG defs (React ids contain characters url(#…) rejects). */
export function svgId(reactId: string, name: string): string {
  return `${name}-${reactId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
}
