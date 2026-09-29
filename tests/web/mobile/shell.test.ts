import { describe, expect, it } from 'vitest';
import { headerCollapse, titleForPath } from '../../../src/web/mobile/shell/headerCollapse';
import { sheetDragOffset, shouldDismissSheet } from '../../../src/web/mobile/sheet/sheetGesture';

describe('headerCollapse', () => {
  it('stays large at the top and turns compact once the large title has scrolled away', () => {
    expect(headerCollapse(0)).toEqual({ compact: false, progress: 0 });
    expect(headerCollapse(22).compact).toBe(false);
    expect(headerCollapse(22).progress).toBeCloseTo(0.5, 5);
    expect(headerCollapse(60)).toEqual({ compact: true, progress: 1 });
  });

  it('treats iOS rubber-band overscroll (negative scrollTop) as the top', () => {
    expect(headerCollapse(-40)).toEqual({ compact: false, progress: 0 });
  });
});

describe('titleForPath', () => {
  it('names every tab, falling back to Home', () => {
    expect(titleForPath('/')).toBe('Home');
    expect(titleForPath('/energy')).toBe('Energy');
    expect(titleForPath('/bill')).toBe('Bill');
    expect(titleForPath('/backup')).toBe('Backup');
    expect(titleForPath('/ask')).toBe('Ask');
    expect(titleForPath('/nowhere')).toBe('Home');
  });
});

describe('shouldDismissSheet', () => {
  const height = 600;
  it('dismisses after a long drag', () => {
    expect(shouldDismissSheet({ dy: 200, vy: 0, height })).toBe(true);
  });

  it('dismisses after a short, fast flick down', () => {
    expect(shouldDismissSheet({ dy: 40, vy: 1.1, height })).toBe(true);
  });

  it('springs back after a small or upward drag', () => {
    expect(shouldDismissSheet({ dy: 60, vy: 0.2, height })).toBe(false);
    expect(shouldDismissSheet({ dy: -80, vy: -2, height })).toBe(false);
    expect(shouldDismissSheet({ dy: 10, vy: 3, height })).toBe(false);
  });

  it('uses a shorter distance on short sheets', () => {
    expect(shouldDismissSheet({ dy: 100, vy: 0, height: 300 })).toBe(true);
  });
});

describe('sheetDragOffset', () => {
  it('follows the finger down and resists upward drags', () => {
    expect(sheetDragOffset(120)).toBe(120);
    expect(sheetDragOffset(-100)).toBeGreaterThan(-20);
    expect(sheetDragOffset(-100)).toBeLessThanOrEqual(0);
  });
});
