// Hover/focus state for the house: which object the pointer or keyboard is on, anchored to that object's box inside
// the frame, rendered as an in-app HoverCard (never a native `title`). The card follows the pointer (one update per
// animation frame) and shows on keyboard focus only, never on the focus a click or a closing drawer leaves behind.
import { useCallback, useEffect, useRef, useState, type FocusEvent, type PointerEvent, type ReactNode, type RefObject } from 'react';
import type { SimSnapshot } from '../../../shared/contract';
import { isFocusVisible } from '../ui/focusVisible';
import { HoverCard } from '../ui/HoverCard';
import type { Anchor } from '../ui/placeCard';
import { houseHoverInfo } from './hoverInfo';

export interface HoverHandlers {
  onPointerEnter: (e: PointerEvent<Element>) => void;
  onPointerMove: (e: PointerEvent<Element>) => void;
  onPointerLeave: () => void;
  onFocus: (e: FocusEvent<Element>) => void;
  onBlur: () => void;
}

export type HoverBind = (id: string) => HoverHandlers;

export function useHouseHover(
  frame: RefObject<HTMLDivElement | null>,
  snap: SimSnapshot,
  size: { width: number; height: number },
  dark: boolean,
): { bind: HoverBind; card: ReactNode } {
  const [hover, setHover] = useState<{ id: string; anchor: Anchor } | null>(null);
  const show = useCallback(
    (id: string, el: Element, at?: { x: number; y: number }) => {
      const f = frame.current?.getBoundingClientRect();
      const left = f?.left ?? 0;
      const top = f?.top ?? 0;
      if (at) {
        setHover({ id, anchor: { x: at.x - left, y: at.y - top, pointer: true } });
        return;
      }
      const r = el.getBoundingClientRect();
      setHover({ id, anchor: { x: r.left + r.width / 2 - left, y: r.top - top, bottom: r.bottom - top } });
    },
    [frame],
  );
  const frameReq = useRef<number | null>(null);
  const cancelMove = useCallback(() => {
    if (frameReq.current !== null) cancelAnimationFrame(frameReq.current);
    frameReq.current = null;
  }, []);
  const follow = useCallback(
    (id: string, x: number, y: number) => {
      if (frameReq.current !== null) return;
      frameReq.current = requestAnimationFrame(() => {
        frameReq.current = null;
        const f = frame.current?.getBoundingClientRect();
        setHover((h) => (h && h.id === id && h.anchor.pointer ? { id, anchor: { x: x - (f?.left ?? 0), y: y - (f?.top ?? 0), pointer: true } } : h));
      });
    },
    [frame],
  );
  useEffect(() => cancelMove, [cancelMove]);
  const hide = useCallback(() => {
    cancelMove();
    setHover(null);
  }, [cancelMove]);
  const open = hover !== null;
  // Dismissible without moving the pointer or focus (WCAG 1.4.13).
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setHover(null);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);
  const bind = useCallback<HoverBind>(
    (id) => ({
      // A tap opens the drawer; a card would only linger over the house, since touch has no pointer-leave.
      onPointerEnter: (e) => (e.pointerType === 'touch' ? undefined : show(id, e.currentTarget, { x: e.clientX, y: e.clientY })),
      onPointerMove: (e) => (e.pointerType === 'touch' ? undefined : follow(id, e.clientX, e.clientY)),
      onPointerLeave: hide,
      onFocus: (e) => (isFocusVisible(e.currentTarget) ? show(id, e.currentTarget) : undefined),
      onBlur: hide,
    }),
    [show, hide, follow],
  );
  const content = hover ? houseHoverInfo(hover.id, snap, dark) : null;
  const card = hover && content ? <HoverCard content={content} anchor={hover.anchor} bounds={size} /> : null;
  return { bind, card };
}
