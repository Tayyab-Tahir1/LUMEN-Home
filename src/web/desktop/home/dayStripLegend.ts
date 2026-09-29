// Series names, tints and the legend of the Home 24 h strip: every mark in the chart with a swatch of the same shape.
import type { LegendItem } from '../../components/ui/legendData';
import type { BlockKind } from './dayStripData';

/** Names shared by the legend, the hover tooltip and the in-chart block labels. */
export const NAME = {
  pvForecast: 'Solar forecast',
  pvRange: 'Solar range',
  pvMeasured: 'Solar measured',
  homeForecast: 'Home use forecast',
  homeMeasured: 'Home use measured',
  price: 'Price',
  battPlan: 'Battery charging plan',
  battSells: 'Battery sells',
  evPlan: 'Car charging plan',
  evSolar: 'Car on solar',
  v2h: 'Car powers home',
} as const;

/** Plan blocks. The ones in the legend carry a solid top edge in their source colour, which sets them apart from the
 *  pale cheap/peak washes on the price lane. */
export const BLOCK: Record<BlockKind, { fill: string; label: string; edge?: string }> = {
  battCharge: { fill: 'color-mix(in srgb, var(--color-battery) 24%, transparent)', label: NAME.battPlan, edge: 'var(--color-battery)' },
  battExport: { fill: 'color-mix(in srgb, var(--color-battery) 9%, transparent)', label: NAME.battSells },
  evCharge: { fill: 'color-mix(in srgb, var(--color-ev) 24%, transparent)', label: NAME.evPlan, edge: 'var(--color-ev)' },
  // Solar-charged car time wears the source colour, so it never reads as the car powering the house.
  evSolar: { fill: 'color-mix(in srgb, var(--color-pv) 14%, transparent)', label: NAME.evSolar },
  v2h: { fill: 'color-mix(in srgb, var(--color-ev) 9%, transparent)', label: NAME.v2h },
};

export const TINT_CHEAP = 'color-mix(in srgb, var(--color-battery) 14%, transparent)';
export const TINT_PEAK = 'color-mix(in srgb, var(--color-home) 14%, transparent)';


/** Every mark in the chart, with a swatch of the same shape. */
export const STRIP_LEGEND: readonly (LegendItem & { label: string })[] = [
  { key: 'pv', label: NAME.pvForecast, color: 'var(--color-pv)', shape: 'line' },
  { key: 'pvActual', label: NAME.pvMeasured, color: 'var(--color-pv)', shape: 'thick' },
  { key: 'home', label: NAME.homeForecast, color: 'var(--color-home)', shape: 'dash' },
  { key: 'homeActual', label: NAME.homeMeasured, color: 'var(--color-home)', shape: 'line' },
  { key: 'price', label: NAME.price, color: 'var(--color-ink)', shape: 'line' },
  { key: 'band', label: NAME.pvRange, color: 'var(--color-pv)', shape: 'band' },
  { key: 'cheap', label: 'Cheap hours', color: TINT_CHEAP, shape: 'square' },
  { key: 'peak', label: 'Peak hours', color: TINT_PEAK, shape: 'square' },
  { key: 'battPlan', label: NAME.battPlan, color: BLOCK.battCharge.fill, edge: BLOCK.battCharge.edge, shape: 'block' },
  { key: 'battSells', label: NAME.battSells, color: BLOCK.battExport.fill, shape: 'square' },
  { key: 'evPlan', label: NAME.evPlan, color: BLOCK.evCharge.fill, edge: BLOCK.evCharge.edge, shape: 'block' },
  { key: 'evSolar', label: NAME.evSolar, color: BLOCK.evSolar.fill, shape: 'square' },
  { key: 'v2h', label: NAME.v2h, color: BLOCK.v2h.fill, shape: 'square' },
  { key: 'now', label: 'Now', color: 'var(--color-ink)', shape: 'hairline' },
];
