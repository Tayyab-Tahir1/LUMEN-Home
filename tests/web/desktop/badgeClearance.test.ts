import { describe, expect, it } from 'vitest';
import { CLEAR_GAP, clearance } from '../../../src/web/desktop/home/badgeClearance';

const box = (left: number, top: number, w: number, h: number) => ({ left, top, right: left + w, bottom: top + h });

describe('badge clearance under the hero captions', () => {
  const panel = box(16, 16, 540, 90); // bottom 106

  it('is zero when every badge is clear of the captions', () => {
    expect(clearance([box(120, 106 + CLEAR_GAP + 1, 180, 60)], [panel])).toBe(0);
    expect(clearance([box(600, 20, 180, 60)], [panel])).toBe(0); // beside it, not under it
  });

  it('pushes down by exactly the overlap plus the gap', () => {
    expect(clearance([box(120, 80, 180, 60)], [panel])).toBe(106 + CLEAR_GAP - 80);
  });

  it('takes the worst badge over all captions', () => {
    const tag = box(900, 16, 100, 28); // bottom 44
    expect(clearance([box(120, 100, 180, 60), box(880, 30, 180, 60)], [panel, tag])).toBe(Math.max(106 + CLEAR_GAP - 100, 44 + CLEAR_GAP - 30));
  });
});
