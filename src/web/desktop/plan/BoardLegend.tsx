// Plain-words legend under the Plan board, grouped by row and aligned to the gutter. Swatches mirror the marks.
import { memo, type CSSProperties, type ReactNode } from 'react';
import { CHART } from '../../components/charts/chartTheme';
import { GUTTER } from './planLayout';
import { BATT_LEGEND, BATT_STYLE, EV_LEGEND, EV_STYLE, type ModeStyle } from './planModes';

const PATTERN_CSS: Record<string, string> = {
  hatch:
    'repeating-linear-gradient(135deg, color-mix(in srgb, var(--color-ink-2) 30%, var(--color-surface-sunk)) 0 1.2px, var(--color-surface-sunk) 1.2px 4.2px)',
  solarStripe:
    'repeating-linear-gradient(135deg, var(--color-pv) 0 2px, color-mix(in srgb, var(--color-ev) 45%, var(--color-surface)) 2px 6px)',
  exportStripe:
    'repeating-linear-gradient(45deg, var(--color-battery) 0 2px, color-mix(in srgb, var(--color-battery) 35%, var(--color-surface)) 2px 5px)',
};

function modeSwatch(st: ModeStyle): CSSProperties {
  if (st.outline) return { border: `1.25px dashed ${CHART.ink2}` };
  if (st.pattern) return { background: PATTERN_CSS[st.pattern] };
  return { background: st.fill, boxShadow: st.fill === 'var(--color-surface-sunk)' ? `inset 0 0 0 1px ${CHART.axis}` : undefined };
}

function LineKey({ color, dash }: { color: string; dash?: string }) {
  return (
    <svg width="18" height="10" aria-hidden className="shrink-0">
      <line x1="1" x2="17" y1="5" y2="5" style={{ stroke: color, strokeWidth: 2, strokeLinecap: 'round', strokeDasharray: dash }} />
    </svg>
  );
}

function Item({ children, swatch }: { children: string; swatch: ReactNode }) {
  return (
    <li className="flex items-center gap-1.5">
      {swatch}
      {children}
    </li>
  );
}

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-start">
      <div className="shrink-0 pt-px text-caption font-medium text-ink" style={{ width: GUTTER }}>
        {label}
      </div>
      <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-caption text-ink-2">{children}</ul>
    </div>
  );
}

export const BoardLegend = memo(function BoardLegend() {
  return (
    <div className="mt-4 flex flex-col gap-2 border-t border-line pt-4" aria-label="Legend">
      <Group label="Forecast">
        <Item swatch={<span className="plan-swatch" style={{ background: 'color-mix(in srgb, var(--color-pv) 18%, transparent)', boxShadow: 'inset 0 -1.5px 0 var(--color-pv)' }} />}>
          Shaded band: likely range (8 in 10 days)
        </Item>
        <Item swatch={<span className="plan-swatch" style={{ background: CHART.cheapTint }} />}>Cheapest quarter of hours</Item>
        <Item swatch={<span className="plan-swatch" style={{ background: CHART.peakTint }} />}>Dearest quarter of hours</Item>
        <Item swatch={<span className="plan-swatch" style={{ background: 'color-mix(in srgb, var(--color-ink) 10%, transparent)' }} />}>
          Price not yet published
        </Item>
      </Group>
      <Group label="Battery">
        {BATT_LEGEND.map((m) => (
          <Item key={m} swatch={<span className="plan-swatch" style={modeSwatch(BATT_STYLE[m])} />}>
            {BATT_STYLE[m].label}
          </Item>
        ))}
      </Group>
      <Group label="Car">
        {EV_LEGEND.map((m) => (
          <Item key={m} swatch={<span className="plan-swatch" style={modeSwatch(EV_STYLE[m])} />}>
            {EV_STYLE[m].label}
          </Item>
        ))}
      </Group>
      <Group label="Charge level">
        <Item swatch={<LineKey color="var(--color-battery)" />}>Battery</Item>
        <Item swatch={<LineKey color="var(--color-ev)" />}>Car</Item>
        <Item swatch={<LineKey color={CHART.ink2} dash="5 4" />}>Reserve kept for outages</Item>
        <Item swatch={<LineKey color="var(--color-ev)" dash="2 4" />}>Car target at departure</Item>
      </Group>
    </div>
  );
});
