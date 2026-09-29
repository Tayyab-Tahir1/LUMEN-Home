// Source legend (fixed order Solar · Battery · EV · Grid · Home), tier and status chips.
import clsx from 'clsx';
import type { ApplianceState, Tier } from '../../../shared/contract';
import { STATUS_LABEL, TIER_LABEL, type LegendItem, type SwatchShape } from './legendData';

export function Swatch({ color, shape = 'square', edge, className }: { color: string; shape?: SwatchShape; edge?: string; className?: string }) {
  if (shape === 'line' || shape === 'dash' || shape === 'thick') {
    return (
      <svg width="16" height="8" aria-hidden className={clsx('shrink-0', className)} data-shape={shape}>
        <line x1="1" x2="15" y1="4" y2="4" stroke={color} strokeWidth={shape === 'thick' ? 3 : 2} strokeLinecap="round" strokeDasharray={shape === 'dash' ? '3 3' : undefined} />
      </svg>
    );
  }
  if (shape === 'band') {
    return (
      <svg width="16" height="10" aria-hidden className={clsx('shrink-0', className)} data-shape={shape}>
        <rect x="0" y="1" width="16" height="8" rx="2" fill={color} opacity={0.22} />
      </svg>
    );
  }
  if (shape === 'hairline') {
    return (
      <svg width="6" height="12" aria-hidden className={clsx('shrink-0', className)} data-shape={shape}>
        <line x1="3" x2="3" y1="0" y2="12" stroke={color} strokeWidth="1" />
      </svg>
    );
  }
  if (shape === 'block') {
    return (
      <span
        aria-hidden
        data-shape={shape}
        className={clsx('inline-block h-2.5 w-3 shrink-0 rounded-[2px]', className)}
        style={{ background: color, borderTop: edge ? `2px solid ${edge}` : undefined }}
      />
    );
  }
  return (
    <span
      aria-hidden
      data-shape={shape}
      className={clsx('inline-block shrink-0', shape === 'dot' ? 'h-2 w-2 rounded-full' : 'h-2.5 w-2.5 rounded-[3px]', className)}
      style={{ background: color }}
    />
  );
}

export function Legend({ items, className }: { items: readonly LegendItem[]; className?: string }) {
  return (
    <ul className={clsx('flex flex-wrap items-center gap-x-4 gap-y-1 text-caption text-ink-2', className)} aria-label="Legend">
      {items.map((it) => (
        <li key={it.key} className="flex items-center gap-1.5">
          <Swatch color={it.color} shape={it.shape} edge={it.edge} />
          {it.label}
        </li>
      ))}
    </ul>
  );
}

export function TierChip({ tier, className }: { tier: Tier; className?: string }) {
  return <span className={clsx('lumen-chip', `lumen-tier-${tier}`, className)}>{TIER_LABEL[tier]}</span>;
}

export function StatusChip({ status, className }: { status: ApplianceState['status']; className?: string }) {
  return <span className={clsx('lumen-chip', `lumen-status-${status}`, className)}>{STATUS_LABEL[status]}</span>;
}
