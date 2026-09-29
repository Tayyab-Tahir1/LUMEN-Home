import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SimSnapshot } from '../../../src/shared/contract';
import { mockSnapshot } from '../../../src/shared/fixtures';
import { treeParts } from '../../../src/web/components/flow-house/art/plantGeometry';
import { FlowHouse } from '../../../src/web/components/flow-house/FlowHouse';
import { box, iso } from '../../../src/web/components/flow-house/iso';
import { PALETTES, sceneMode, withSnow, withWeather } from '../../../src/web/components/flow-house/palette';

class StubObserver {
  observe(): void {}
  disconnect(): void {}
}

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', StubObserver);
  // Reduced motion: no particle canvas in jsdom.
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('reduce'), media: query, addEventListener: () => {}, removeEventListener: () => {} }));
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1200);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(700);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function house(patch: { snow?: boolean; gridUp?: boolean; sunElev?: number } = {}): HTMLElement {
  const base = mockSnapshot();
  const snap: SimSnapshot = {
    ...base,
    env: { ...base.env, snowOnPanels: patch.snow ?? false, sunElev_deg: patch.sunElev ?? 35 },
    grid: { ...base.grid, up: patch.gridUp ?? true },
  };
  return render(<FlowHouse snap={snap} onSelect={() => {}} variant="full" />).container;
}

const SNOW_LAYERS = ['field', 'drive-bank', 'wall-drifts', 'side-drift', 'roof', 'roof-drifts', 'caps', 'canopy', 'hedge-drifts', 'road-banks'];

describe('piled-up snow on the house', () => {
  it('draws every snow layer group only when there is snow on the panels', () => {
    const snowy = house({ snow: true });
    expect(snowy.querySelector('[data-testid="flow-house"]')?.getAttribute('data-snow')).toBe('true');
    for (const layer of SNOW_LAYERS) expect(snowy.querySelector(`[data-snow-layer="${layer}"]`), layer).not.toBeNull();
    expect(snowy.querySelectorAll('[data-snow-peek]').length).toBeGreaterThan(0);
    cleanup();
    const dry = house({ snow: false });
    expect(dry.querySelectorAll('[data-snow-layer]')).toHaveLength(0);
    expect(dry.querySelectorAll('[data-snow-peek]')).toHaveLength(0);
  });

  it('keeps the snow paths identical from tick to tick', () => {
    const base = mockSnapshot();
    const snap = { ...base, env: { ...base.env, snowOnPanels: true } };
    const view = render(<FlowHouse snap={snap} onSelect={() => {}} variant="full" />);
    const paths = (): string[] => [...view.container.querySelectorAll('[data-snow-layer] path')].map((p) => p.getAttribute('d') ?? '');
    const before = paths();
    view.rerender(<FlowHouse snap={{ ...snap, ts_ms: snap.ts_ms + 2_000, pv: { ...snap.pv, kW: snap.pv.kW + 0.3 } }} onSelect={() => {}} variant="full" />);
    expect(paths()).toEqual(before);
  });

  it('keeps cables above the snow and nothing covers a badge', () => {
    const c = house({ snow: true });
    const svg = c.querySelector('svg')!;
    const order = [...svg.querySelectorAll('[data-snow-layer], [data-testid^="house-cables-"]')].map((e) => e.getAttribute('data-snow-layer') ?? e.getAttribute('data-testid'));
    expect(order.indexOf('house-cables-front')).toBeGreaterThan(order.indexOf('field'));
    expect(order.indexOf('house-cables-wall')).toBeGreaterThan(order.indexOf('wall-drifts'));
    expect(order.indexOf('house-cables-wall')).toBeGreaterThan(order.indexOf('roof-drifts'));
    // Badges are HTML over the SVG.
    expect(c.querySelector('[data-testid="badge-grid"]')?.closest('svg')).toBeNull();
  });
});

describe('door canopy', () => {
  it('is painted after every window, so no window clips its ends (day, night and snow)', () => {
    for (const patch of [{}, { sunElev: -20 }, { snow: true }]) {
      const c = house(patch);
      const canopy = c.querySelector('[data-part="door-canopy"]');
      expect(canopy, JSON.stringify(patch)).not.toBeNull();
      for (const room of c.querySelectorAll('[data-testid^="house-room-"]')) {
        expect(room.compareDocumentPosition(canopy!) & Node.DOCUMENT_POSITION_FOLLOWING, room.getAttribute('data-testid')!).toBeTruthy();
      }
      cleanup();
    }
  });
});

describe('a grid outage keeps the real light', () => {
  it('scene mode follows the sun only', () => {
    expect(sceneMode(35)).toBe('day');
    expect(sceneMode(2)).toBe('dusk');
    expect(sceneMode(-20)).toBe('night');
  });

  it('a daytime outage draws the day house with only the grid parts changed', () => {
    const c = house({ gridUp: false, sunElev: 35 });
    const root = c.querySelector('[data-testid="flow-house"]')!;
    expect(root.getAttribute('data-mode')).toBe('day');
    expect(root.classList.contains('fh-dark')).toBe(false);
    const grid = [...c.querySelectorAll('[data-cable="grid"]')];
    expect(grid.length).toBeGreaterThan(0);
    for (const run of grid) expect(run.getAttribute('stroke-dasharray')).toBeTruthy();
    expect(c.querySelectorAll('[data-cable="pv"][stroke-dasharray]')).toHaveLength(0);
  });
});

describe('garden', () => {
  it('draws the lawn, path and flower beds, and snow covers the beds', () => {
    const c = house();
    for (const part of ['lawn', 'path', 'beds']) expect(c.querySelector(`[data-garden="${part}"]`), part).not.toBeNull();
    cleanup();
    expect(house({ snow: true }).querySelector('[data-garden="beds"]')).toBeNull();
  });

  it('grass is green by day, darker at night and duller in the rain, and white under snow', () => {
    const sat = (hex: string): number => {
      const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
      return Math.max(r!, g!, b!) - Math.min(r!, g!, b!);
    };
    const day = PALETTES.day.lawn;
    expect(Number.parseInt(day.slice(3, 5), 16)).toBeGreaterThan(Number.parseInt(day.slice(1, 3), 16));
    expect(PALETTES.night.lawn).not.toBe(day);
    expect(sat(withWeather(PALETTES.day, 'rain').lawn)).toBeLessThan(sat(day) * 0.8);
    expect(withSnow(PALETTES.day).lawn).toBe(PALETTES.day.snowMid);
  });

  it('every tree trunk runs up into its canopy (no gap between green and brown)', () => {
    for (const [x, y, s] of [[-0.2, 2.6, 1.15], [19.2, 2.2, 1.3], [-1.0, 8.4, 0.95], [20.2, 12.2, 1.0], [5, 5, 0.6], [5, 5, 2]] as const) {
      const t = treeParts(x, y, s);
      const { x0, x1, y0, y1, z1 } = t.trunk;
      const corners = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([cx, cy]) => iso([cx!, cy!, z1]));
      for (const [px, py] of corners) {
        const inside = t.canopy.some((c) => Math.hypot(px - c.cx, py - c.cy) < c.r - 1);
        expect(inside, `tree ${x},${y} × ${s}`).toBe(true);
      }
      // …and the canopy's lowest point sits below the trunk top, so the overlap is visible from every side.
      const lowest = Math.max(...t.canopy.map((c) => c.cy + c.r));
      const top = Math.min(...box(x0, x1, y0, y1, 0, z1).top.match(/-?\d+(\.\d+)?/g)!.filter((_, i) => i % 2 === 1).map(Number));
      expect(lowest).toBeGreaterThan(top);
    }
  });
});
