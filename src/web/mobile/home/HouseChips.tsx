// The five value chips over the house figure — each a ≥ 44 px button that opens the part's bottom sheet. Placed
// by `chipLayout` (the same function the overlap test checks), in real px so the type stays legible at any width.
import clsx from 'clsx';
import type { CSSProperties, MouseEvent } from 'react';
import type { SimSnapshot } from '../../../shared/contract';
import { NODE_COLOR, NODE_LABEL, type NodeId } from '../../app/flowLabels';
import { PART_ICON } from '../icons';
import { chipReadout } from './chipText';
import { NODE_ORDER } from './flowGeometry';
import { chipLayout } from './houseGeometry';

export interface HouseChipsProps {
  snap: SimSnapshot;
  /** Screen width the layout is computed for (card content width + its chrome). */
  screenWidth: number;
  onSelect: (id: NodeId) => void;
}

export function HouseChips({ snap, screenWidth, onSelect }: HouseChipsProps) {
  const layout = chipLayout(screenWidth);
  // A tap or click (detail > 0) drops focus first, so the sheet has nothing to hand focus back to and no ring is
  // left on the chip after it closes. Keyboard activation (detail 0) keeps focus, and its :focus-visible ring.
  const select = (e: MouseEvent<HTMLButtonElement>, id: NodeId): void => {
    if (e.detail > 0) e.currentTarget.blur();
    onSelect(id);
  };
  return (
    <>
      {NODE_ORDER.map((id) => {
        const box = layout[id];
        const r = chipReadout(id, snap);
        const down = id === 'grid' && !snap.grid.up;
        const color = down ? 'var(--color-crit)' : NODE_COLOR[id];
        const Icon = PART_ICON[id];
        return (
          <button
            key={id}
            type="button"
            data-testid={`flow-node-${id}`}
            aria-label={r.aria}
            onClick={(e) => select(e, id)}
            className={clsx('house-chip', down && 'is-down')}
            style={{ left: box.x0, top: box.y0, width: box.x1 - box.x0, height: box.y1 - box.y0, '--chip-accent': color } as CSSProperties}
          >
            <span className="flex min-w-0 shrink-0 items-center gap-1.5">
              <span className="house-chip-icon">
                <Icon size={20} color={color} level={snap.battery.soc_pct / 100} />
              </span>
              <span className="house-chip-value num truncate font-mono leading-tight font-semibold tracking-[-0.02em]">
                {r.value}
                {r.unit && <span className="ml-0.5 text-[11px] font-medium text-ink-2">{r.unit}</span>}
              </span>
            </span>
            <span className={clsx('house-chip-sub shrink-0 truncate text-[12px] leading-[15px]', down ? 'font-semibold' : 'text-ink-2')} style={down ? { color } : undefined}>
              {r.sub}
            </span>
            {r.detail ? (
              <span className="num shrink-0 truncate font-mono text-[12px] leading-[15px] font-medium" style={{ color }}>
                {r.detail}
              </span>
            ) : (
              <span className="shrink-0 truncate text-[11px] leading-[15px] font-semibold tracking-[0.04em] text-ink-2 uppercase">{NODE_LABEL[id]}</span>
            )}
          </button>
        );
      })}
    </>
  );
}
