// How far the house must move down so no badge sits under the hero's captions (the headline panel, the backup tag).

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Breathing room kept between a caption and a badge, px. */
export const CLEAR_GAP = 8;

/** Pixels the badges must drop so each clears every caption it shares columns with (0 when none overlap). */
export function clearance(badges: readonly Box[], captions: readonly Box[], gap = CLEAR_GAP): number {
  let need = 0;
  for (const b of badges) {
    for (const c of captions) {
      const sharesColumns = b.left < c.right + gap && b.right > c.left - gap;
      const tooHigh = b.top < c.bottom + gap && b.bottom > c.top - gap;
      if (sharesColumns && tooHigh) need = Math.max(need, c.bottom + gap - b.top);
    }
  }
  return need;
}
