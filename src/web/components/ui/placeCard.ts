// Where a hover card goes: beside the cursor for pointer hover, above the object for keyboard focus; always inside
// the bounds.

export interface Anchor {
  x: number;
  /** Top edge of the hovered object. */
  y: number;
  /** Bottom edge, used when the card flips below. */
  bottom?: number;
  /** A cursor position rather than an object box: the card sits below-right of it, clear of the object's badge. */
  pointer?: boolean;
}

export interface Size {
  width: number;
  height: number;
}

const GAP = 12;
const EDGE = 8;

/** Above the anchor and centred on it; flips below when it would leave the top; clamped inside the bounds. */
export function placeCard(anchor: Anchor, size: Size, bounds: Size): { left: number; top: number; below: boolean } {
  if (anchor.pointer) return besideCursor(anchor, size, bounds);
  const left = Math.round(Math.min(Math.max(anchor.x - size.width / 2, EDGE), bounds.width - size.width - EDGE));
  const above = anchor.y - size.height - GAP;
  if (above >= EDGE) return { left, top: Math.round(above), below: false };
  const below = Math.min((anchor.bottom ?? anchor.y) + GAP, bounds.height - size.height - EDGE);
  return { left, top: Math.round(Math.max(EDGE, below)), below: true };
}

const CURSOR_DX = 16;
const CURSOR_DY = 20;

function besideCursor(anchor: Anchor, size: Size, bounds: Size): { left: number; top: number; below: boolean } {
  const right = anchor.x + CURSOR_DX;
  const left = right + size.width <= bounds.width - EDGE ? right : anchor.x - CURSOR_DX - size.width;
  const down = anchor.y + CURSOR_DY;
  const below = down + size.height <= bounds.height - EDGE;
  const top = below ? down : anchor.y - GAP - size.height;
  const clamp = (v: number, max: number): number => Math.round(Math.min(Math.max(v, EDGE), max - EDGE));
  return { left: clamp(left, bounds.width - size.width), top: clamp(top, bounds.height - size.height), below };
}
