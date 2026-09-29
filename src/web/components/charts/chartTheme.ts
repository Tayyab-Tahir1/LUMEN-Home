// Shared chart styling (brand §7 + dataviz marks): hairline recessive grid, mono ticks, band and wash opacities.
export const CHART = {
  grid: 'var(--color-grid-line)',
  axis: 'var(--color-line)',
  tick: { fontSize: 11, fontFamily: 'var(--font-mono)', fill: 'var(--color-ink-2)' },
  ink: 'var(--color-ink)',
  ink2: 'var(--color-ink-2)',
  surface: 'var(--color-surface)',
  /** Forecast band opacity (brand: source colour at 18 %). */
  bandOpacity: 0.18,
  /** Area wash opacity. */
  washOpacity: 0.1,
  /** Max bar thickness (dataviz: ≤ 24 px). */
  barMax: 24,
  /** Cheap / peak price windows. */
  cheapTint: 'color-mix(in srgb, var(--color-battery) 10%, transparent)',
  peakTint: 'color-mix(in srgb, var(--color-home) 10%, transparent)',
} as const;
