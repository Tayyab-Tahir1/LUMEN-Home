// Swipe-down-to-dismiss rules for the phone's bottom sheets, kept pure so the thresholds are unit-tested.

/** A flick faster than this (px/ms, downwards) dismisses even a short drag. */
const FLICK_VELOCITY = 0.8;
/** …but only once the finger has travelled at least this far, so a tap never dismisses. */
const FLICK_MIN_PX = 24;
/** A slow drag dismisses past this share of the sheet's height, capped in px for tall sheets. */
const DRAG_SHARE = 0.3;
const DRAG_MAX_PX = 140;

export function shouldDismissSheet({ dy, vy, height }: { dy: number; vy: number; height: number }): boolean {
  if (dy <= 0) return false;
  if (dy >= Math.min(DRAG_MAX_PX, height * DRAG_SHARE)) return true;
  return vy >= FLICK_VELOCITY && dy >= FLICK_MIN_PX;
}

/** Sheet offset for a finger offset: follows 1:1 downwards, rubber-bands upwards. */
export function sheetDragOffset(dy: number): number {
  return dy >= 0 ? dy : -Math.min(16, Math.sqrt(-dy) * 1.5);
}
