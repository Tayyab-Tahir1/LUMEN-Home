import { describe, expect, it } from 'vitest';
import {
  artBoxesAt,
  backupTagBox,
  CABLES,
  CHIP,
  chipLayout,
  containerBox,
  findOutOfBounds,
  findOverlaps,
  HOUSE_VIEWBOX,
  HUB_BOX,
  journeyLength,
  pointAtFlowPath,
  scaleAt,
  type NamedBox,
} from '../../../src/web/mobile/home/houseGeometry';

const WIDTHS = [360, 390, 393] as const;
const NODES = ['pv', 'grid', 'home', 'battery', 'ev'] as const;

function chipBoxes(width: number): NamedBox[] {
  const layout = chipLayout(width);
  return NODES.map((id) => ({ name: `chip-${id}`, box: layout[id] }));
}

function insideHub(p: { x: number; y: number }): boolean {
  return p.x >= HUB_BOX.x - 0.01 && p.x <= HUB_BOX.x + HUB_BOX.w + 0.01 && p.y >= HUB_BOX.y - 0.01 && p.y <= HUB_BOX.y + HUB_BOX.h + 0.01;
}

describe('cables', () => {
  it('run from each part to the edge of the Lumen hub box', () => {
    for (const id of NODES) {
      const pts = CABLES[id].points;
      expect(pts.length).toBeGreaterThanOrEqual(2);
      expect(insideHub(pts[pts.length - 1]!)).toBe(true);
      expect(insideHub(pts[0]!)).toBe(false);
      expect(CABLES[id].length).toBeGreaterThan(20);
    }
  });

  it('describe every cable as an SVG path starting at the part', () => {
    const [first] = CABLES.battery.points;
    expect(CABLES.battery.d.startsWith(`M ${first!.x} ${first!.y}`)).toBe(true);
  });
});

describe('pointAtFlowPath', () => {
  it('starts at the source part, reaches the hub at the joint, and ends at the sink part', () => {
    const path = { from: 'pv', to: 'home' } as const;
    const start = pointAtFlowPath(path, 0);
    const end = pointAtFlowPath(path, 1);
    const joint = pointAtFlowPath(path, CABLES.pv.length / journeyLength(path));
    expect(start).toEqual(CABLES.pv.points[0]);
    expect(end.x).toBeCloseTo(CABLES.home.points[0]!.x, 5);
    expect(end.y).toBeCloseTo(CABLES.home.points[0]!.y, 5);
    expect(insideHub(joint)).toBe(true);
  });

  it('moves at a constant speed along the whole journey (length-parameterised, not per segment)', () => {
    const path = { from: 'battery', to: 'ev' } as const;
    const a = pointAtFlowPath(path, 0.6);
    const b = pointAtFlowPath(path, 0.61);
    const step = Math.hypot(b.x - a.x, b.y - a.y);
    expect(step).toBeCloseTo(journeyLength(path) * 0.01, 1);
  });
});

describe('chip layout', () => {
  for (const w of WIDTHS) {
    it(`keeps all five chips apart at ${w} px`, () => {
      expect(findOverlaps(chipBoxes(w))).toEqual([]);
    });

    it(`keeps chips off the art at ${w} px, car home and car away`, () => {
      for (const carHome of [true, false]) {
        const boxes = [...chipBoxes(w), ...artBoxesAt(w, { carHome })];
        const hits = findOverlaps(boxes).filter(([a, b]) => a.startsWith('chip-') !== b.startsWith('chip-'));
        expect(hits).toEqual([]);
      }
    });

    it(`keeps chips and art inside the card at ${w} px`, () => {
      const boxes = [...chipBoxes(w), ...artBoxesAt(w, { carHome: true })];
      expect(findOutOfBounds(boxes, containerBox(w))).toEqual([]);
    });

    it(`gives every chip a >= 44 px target and fits the figure height at ${w} px`, () => {
      const figureH = HOUSE_VIEWBOX.h * scaleAt(w);
      for (const b of chipBoxes(w)) {
        expect(b.box.x1 - b.box.x0).toBeGreaterThanOrEqual(44);
        expect(b.box.y1 - b.box.y0).toBeGreaterThanOrEqual(44);
        expect(b.box.y1).toBeLessThanOrEqual(figureH);
      }
    });
  }

  for (const w of WIDTHS) {
    it(`fits the "On backup" tag beside the solar chip, off the art and inside the card at ${w} px`, () => {
      const tag: NamedBox = { name: 'backup-tag', box: backupTagBox(w) };
      for (const carHome of [true, false]) {
        const hits = findOverlaps([tag, ...chipBoxes(w), ...artBoxesAt(w, { carHome })]);
        expect(hits.filter((pair) => pair.includes('backup-tag'))).toEqual([]);
      }
      expect(findOutOfBounds([tag], containerBox(w))).toEqual([]);
    });
  }

  it('sizes chips to their content (padding, three rows, gaps, border)', () => {
    const content = 8 + 26 + 4 + 15 + 4 + 15 + 8 + 2;
    expect(CHIP.h).toBeGreaterThanOrEqual(content);
  });

  it('uses about 360–420 px of height at 390 px', () => {
    const h = HOUSE_VIEWBOX.h * scaleAt(390);
    expect(h).toBeGreaterThanOrEqual(360);
    expect(h).toBeLessThanOrEqual(420);
  });
});
