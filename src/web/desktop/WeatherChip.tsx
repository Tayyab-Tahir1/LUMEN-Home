// Header weather chip: icon, temperature and condition, with an in-app hover card (condition, temperature, how much
// solar the sky lets through, and snow on the panels) on pointer hover and keyboard focus.
import { useId, useState, type KeyboardEvent, type PointerEvent } from 'react';
import type { SimSnapshot } from '../../shared/contract';
import { formatNumber, formatPercent } from '../../shared/format';
import { NODE_COLOR } from '../app/flowLabels';
import { isFocusVisible } from '../components/ui/focusVisible';
import { HoverCardBody } from '../components/ui/HoverCard';
import '../components/ui/hover-card.css';
import { weatherOf } from './lib/weatherLabel';

export function WeatherChip({ snap }: { snap: SimSnapshot }) {
  const [open, setOpen] = useState(false);
  const tipId = useId();
  const weather = weatherOf(snap);
  const temp = `${formatNumber(snap.env.ambient_C, 0)}°C`;
  const solar = `solar at ${formatPercent(snap.env.clearness * 100)} of clear-sky`;
  const snow = snap.env.snowOnPanels ? ' · snow on panels' : '';
  const meaning = snap.env.snowOnPanels ? 'Snow on the panels: almost no solar until it clears'
    : snap.env.sunElev_deg > 0 ? 'How much sunlight reaches the panels right now' : 'The sun is down: no solar until morning';
  return (
    <span
      className="relative inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-1 text-caption font-medium"
      data-testid="weather-chip"
      tabIndex={0}
      role="group"
      aria-label={`${weather.label}, ${temp}, ${solar}${snow}`}
      aria-describedby={open ? tipId : undefined}
      onPointerEnter={(e: PointerEvent) => setOpen(e.pointerType !== 'touch')}
      onKeyDown={(e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)}
      onPointerLeave={() => setOpen(false)}
      onFocus={(e) => setOpen(isFocusVisible(e.currentTarget))}
      onBlur={() => setOpen(false)}
    >
      <weather.Icon size={15} strokeWidth={1.75} aria-hidden />
      <span className="num font-mono">{temp}</span>
      <span className="text-ink-2">{weather.label}</span>
      {open && (
        <span id={tipId} className="lumen-hovercard top-[calc(100%+8px)] right-0 block" role="tooltip" data-testid="hover-card">
          <HoverCardBody tone={NODE_COLOR.pv} title={weather.label} value={`${temp} · ${solar}`} meaning={meaning} />
        </span>
      )}
    </span>
  );
}
