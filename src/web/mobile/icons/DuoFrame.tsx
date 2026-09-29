// Shared frame for the phone's duotone icon set: a 24-unit grid, one 1.8 stroke weight, and two tones of one
// colour — `base` for outlines and solid parts, `soft` (the same colour at 28 %) for the body fill. The `filled`
// variant (active tab, emphasis) makes the body solid and redraws inner details in the `knock` colour.
import type { ReactNode } from 'react';

export type DuoVariant = 'duo' | 'filled';

export interface DuoIconProps {
  size?: number;
  /** Base tone; the soft tone is derived from it. Defaults to the text colour. */
  color?: string;
  variant?: DuoVariant;
  /** Colour of inner details on a solid body (filled variant) — the surface behind the icon. */
  knock?: string;
  className?: string;
  /** Accessible name; without it the icon is decorative (aria-hidden). */
  title?: string;
}

export interface DuoTones {
  base: string;
  /** Props for a body shape: soft tone in `duo`, solid in `filled`. */
  soft: { fill: string; fillOpacity: number };
  /** Colour for details drawn over the body. */
  detail: string;
  /** Props for an outline stroke. */
  line: { fill: 'none'; stroke: string; strokeWidth: number; strokeLinecap: 'round'; strokeLinejoin: 'round' };
  filled: boolean;
}

export const STROKE = 1.8;
const SOFT_OPACITY = 0.28;

export function DuoFrame({
  size = 24,
  color = 'currentColor',
  variant = 'duo',
  knock = 'var(--color-surface)',
  className,
  title,
  children,
}: DuoIconProps & { children: (t: DuoTones) => ReactNode }) {
  const filled = variant === 'filled';
  const tones: DuoTones = {
    base: color,
    soft: { fill: color, fillOpacity: filled ? 1 : SOFT_OPACITY },
    detail: filled ? knock : color,
    line: { fill: 'none', stroke: color, strokeWidth: STROKE, strokeLinecap: 'round', strokeLinejoin: 'round' },
    filled,
  };
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      className={className}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      data-variant={variant}
    >
      {children(tones)}
    </svg>
  );
}
