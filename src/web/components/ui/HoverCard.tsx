// A small hover/focus card in the chart tooltip look (chartKit TooltipCard): source-colour dot, title, the live value,
// a one-line meaning and "Click for details" where a drawer exists. Positioned by the caller's anchor, kept in bounds.
import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import './hover-card.css';
import { placeCard, type Anchor, type Size } from './placeCard';

export interface HoverCardContent {
  /** CSS colour of the dot: the object's source colour. */
  tone: string;
  title: string;
  value: string;
  meaning: string;
  action?: string;
}

export function HoverCardBody({ tone, title, value, meaning, action }: HoverCardContent) {
  return (
    <div className="rounded-xl border border-line bg-surface px-3 py-2 text-caption text-ink shadow-lg">
      <div className="flex items-center gap-2">
        <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: tone }} aria-hidden />
        <span className="font-semibold">{title}</span>
      </div>
      <div className="num mt-0.5 font-mono text-[13px]">{value}</div>
      <div className="mt-0.5 text-ink-2">{meaning}</div>
      {action && <div className="mt-1 border-t border-line pt-1 font-medium text-primary">{action} ›</div>}
    </div>
  );
}

export interface HoverCardProps {
  content: HoverCardContent;
  anchor: Anchor;
  bounds: Size;
}

export function HoverCard({ content, anchor, bounds }: HoverCardProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<Size>({ width: 260, height: 104 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || el.offsetWidth === 0) return;
    if (el.offsetWidth !== size.width || el.offsetHeight !== size.height) setSize({ width: el.offsetWidth, height: el.offsetHeight });
  }, [content, size.width, size.height]);
  const pos = placeCard(anchor, size, bounds);
  const style: CSSProperties = { left: pos.left, top: pos.top };
  return (
    <div ref={ref} className="lumen-hovercard" style={style} role="tooltip" data-testid="hover-card" data-below={pos.below}>
      <HoverCardBody {...content} />
    </div>
  );
}
