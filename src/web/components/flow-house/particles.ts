// Particle and cable sizing, tuned to read from the back of a room: beads 9–15 px across, energised lines 8–16 px,
// speed ∝ kW, spacing ∝ 1/kW, and a cap on the bead count so the bigger dots never clutter.

/** Flows below this are not drawn (brand: > 0.05 kW). */
export const MIN_FLOW_KW = 0.05;
export const PARTICLE_CAP = { full: 100, compact: 60 } as const;

/** Power at which lines and beads reach their full size. */
const FULL_KW = 7;
const SPEED_BASE = 24; // viewBox units / s
const SPEED_PER_KW = 15;
const SPEED_MAX = 150;
const SPACING_K = 150; // spacing = K / kW, viewBox units
const SPACING_MIN = 44;
const SPACING_MAX = 170;

/** Always-visible conduit: a warm-neutral tube `width` px wide inside a casing 1 px wider on each side. */
export const CONDUIT = { width: 5, casing: 7 } as const;

const share = (kW: number): number => (kW > 0 ? Math.min(1, kW / FULL_KW) : 0);

/** Travel speed along the cable, viewBox units per second. */
export function particleSpeed(kW: number): number {
  if (!(kW > 0)) return 0;
  return Math.min(SPEED_MAX, SPEED_BASE + SPEED_PER_KW * kW);
}

/** Distance between particles on one flow, viewBox units (denser when more power flows). */
export function particleSpacing(kW: number): number {
  if (!(kW > 0)) return SPACING_MAX;
  return Math.min(SPACING_MAX, Math.max(SPACING_MIN, SPACING_K / kW));
}

/** Energised line width in screen px: 8 px at a trickle, 16 px from 7 kW. */
export function cableWidth(kW: number): number {
  return 8 + 8 * share(kW);
}

/** Bead diameter in screen px (without its glow): 9 px at a trickle, 15 px from 7 kW. */
export function particleDiameter(kW: number): number {
  return 9 + 6 * share(kW);
}

/**
 * Multiplier (≥ 1) applied to every flow's spacing so the total particle count stays within `cap`.
 * Proportional thinning keeps the relative density between flows.
 */
export function spacingScale(flows: ReadonlyArray<{ length: number; spacing: number }>, cap: number): number {
  const total = flows.reduce((a, f) => a + (f.spacing > 0 ? f.length / f.spacing : 0), 0);
  return total <= cap || cap <= 0 ? 1 : total / cap;
}

/** Number of particles a flow shows for a given length and (scaled) spacing. */
export function particleCount(length: number, spacing: number): number {
  return spacing > 0 ? Math.floor(length / spacing) : 0;
}
