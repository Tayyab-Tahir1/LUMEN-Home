import { describe, expect, it } from 'vitest';
import type { EnergyRecord } from '../../../src/shared/contract';
import { fixtureDays, fixtureMonths } from '../../../src/shared/fixtureHistory';
import { mockSnapshot } from '../../../src/shared/fixtures';
import { barPath, spreadLabels, tooltipLeft } from '../../../src/web/desktop/energy/chartGeometry';
import {
  dayRows,
  monthRows,
  monthTitle,
  rangeCaption,
  stackSegments,
  summarizeRange,
  supplyExtent,
} from '../../../src/web/desktop/energy/energyData';
import { flowEdges, roundTodayTotals, SANKEY_DIMS, sankeyShape } from '../../../src/web/desktop/energy/sankeyLayout';
import { supplyLayout } from '../../../src/web/desktop/energy/supplyLayout';

function rec(p: Partial<EnergyRecord>): EnergyRecord {
  return {
    pv_kWh: 0, home_kWh: 0, ev_kWh: 0, import_kWh: 0, export_kWh: 0, fromPv_kWh: 0, fromBattery_kWh: 0,
    fromGrid_kWh: 0, fromEv_kWh: 0, bill: 0, baselineBill: 0, savings: 0, selfSufficiency_pct: 0, outage_h: 0, ...p,
  };
}

describe('summarizeRange', () => {
  it('sums energy and savings and weights self-sufficiency by use', () => {
    const s = summarizeRange([
      rec({ pv_kWh: 20, home_kWh: 8, ev_kWh: 2, import_kWh: 0, export_kWh: 9, savings: 1.5, selfSufficiency_pct: 100 }),
      rec({ pv_kWh: 4, home_kWh: 30, import_kWh: 15, export_kWh: 1, savings: 0.5, selfSufficiency_pct: 50, outage_h: 0.7 }),
    ]);
    expect(s).toMatchObject({ pv_kWh: 24, import_kWh: 15, export_kWh: 10, savings: 2, use_kWh: 40, outage_h: 0.7, count: 2 });
    expect(s.selfSufficiency_pct).toBeCloseTo(62.5, 9); // (10·100 + 30·50) / 40, not the plain mean 75
  });

  it('returns zeros for an empty range and ignores non-finite values', () => {
    expect(summarizeRange([])).toMatchObject({ pv_kWh: 0, selfSufficiency_pct: 0, count: 0 });
    expect(summarizeRange([rec({ pv_kWh: Number.NaN, home_kWh: 5, selfSufficiency_pct: 40 })])).toMatchObject({
      pv_kWh: 0,
      selfSufficiency_pct: 40,
    });
  });

  it('matches hand sums over the 30-day history', () => {
    const days = fixtureDays();
    const s = summarizeRange(days);
    expect(s.pv_kWh).toBeCloseTo(days.reduce((a, d) => a + d.pv_kWh, 0), 9);
    expect(s.savings).toBeCloseTo(days.reduce((a, d) => a + d.savings, 0), 9);
    expect(s.selfSufficiency_pct).toBeGreaterThan(0);
    expect(s.selfSufficiency_pct).toBeLessThanOrEqual(100);
  });
});

describe('chart rows', () => {
  it('labels days on Mondays and titles them with the weekday', () => {
    const rows = dayRows(fixtureDays());
    expect(rows).toHaveLength(30);
    expect(rows[0]).toMatchObject({ key: '2026-08-24', label: '24 Aug', title: 'Mon 24 Aug', tick: true });
    expect(rows.filter((r) => r.tick).map((r) => r.label)).toEqual(['24 Aug', '31 Aug', '7 Sep', '14 Sep', '21 Sep']);
    expect(rangeCaption('30d', rows)).toBe('24 Aug – 22 Sep');
  });

  it('labels every month and puts the year under the first month and January', () => {
    const rows = monthRows(fixtureMonths());
    expect(rows.map((r) => r.sub).filter(Boolean)).toEqual(['2025', '2026']);
    expect(rows[0]).toMatchObject({ label: 'Sep', title: 'September 2025' });
    expect(rangeCaption('12m', rows)).toBe('Sep 2025 – Aug 2026');
    expect(monthTitle('2026-01')).toBe('January 2026');
  });

  it('stacks supply bottom to top as Solar, Battery, Car, Grid and skips empty sources', () => {
    const [row] = dayRows([{ ...rec({ fromPv_kWh: 2, fromBattery_kWh: 0, fromEv_kWh: 1, fromGrid_kWh: 3 }), date: '2026-09-01' }]);
    expect(stackSegments(row!)).toEqual([
      { source: 'pv', from: 0, to: 2 },
      { source: 'ev', from: 2, to: 3 },
      { source: 'grid', from: 3, to: 6 },
    ]);
  });

  it('puts export below zero in the y extent', () => {
    const rows = dayRows([
      { ...rec({ fromPv_kWh: 5, fromGrid_kWh: 5, export_kWh: 4 }), date: '2026-09-01' },
      { ...rec({ fromPv_kWh: 12, export_kWh: 9 }), date: '2026-09-02' },
    ]);
    expect(supplyExtent(rows)).toEqual([-9, 12]);
    expect(supplyExtent([])).toEqual([0, 1]);
  });
});

describe('supply layout', () => {
  it('draws one rounded top per column plus an export bar, and maps pointer x to a column', () => {
    const rows = monthRows(fixtureMonths());
    const g = supplyLayout(rows, 800);
    expect(g.cx).toHaveLength(12);
    expect(g.bars.filter((b) => b.source === 'export').length).toBe(rows.filter((r) => r.export_kWh > 0).length);
    expect(g.yTicks.some((t) => t.value === 0)).toBe(true);
    expect(g.indexAt(g.cx[3]!)).toBe(3);
    expect(g.indexAt(0)).toBeNull();
    expect(g.ssPoints.every((p) => p.y >= g.ssTop && p.y <= g.ssBottom)).toBe(true);
  });
});

describe('chart geometry', () => {
  it('rounds only the data end and returns nothing for empty bars', () => {
    expect(barPath(0, 0, 10, 0, 4, 'top')).toBe('');
    expect(barPath(0, 0, 10, 20, 0, 'none')).toBe('M0,0H10V20H0Z');
    const top = barPath(0, 0, 10, 20, 4, 'top');
    expect(top.startsWith('M0,20V4A4,4')).toBe(true); // square at the baseline (y = 20), arc at the top
    expect(barPath(0, 0, 4, 20, 4, 'top')).toContain('A2,2'); // radius shrinks to half the width
  });

  it('spreads labels apart inside the bounds and keeps their order', () => {
    const out = spreadLabels([10, 12, 14, 200], 30, 0, 210);
    expect(out[1]! - out[0]!).toBeGreaterThanOrEqual(30);
    expect(out[2]! - out[1]!).toBeGreaterThanOrEqual(30);
    expect(out[3]).toBe(200);
    expect(spreadLabels([100, 101], 30, 0, 110)).toEqual([80, 110]);
  });

  it('flips a tooltip to the left near the right edge', () => {
    expect(tooltipLeft(100, 200, 800)).toBe(114);
    expect(tooltipLeft(700, 200, 800)).toBe(486);
  });
});

describe("today's flows", () => {
  it('rounds the totals so small changes do not re-lay the diagram', () => {
    const t = mockSnapshot().today;
    const a = roundTodayTotals(t);
    const b = roundTodayTotals({ ...t, pv_kWh: t.pv_kWh + 0.01, home_kWh: t.home_kWh + 0.02 });
    expect(b).toEqual(a);
    expect(a.pv).toBe(26.4);
  });

  it('builds non-zero source to sink edges that balance solar and use', () => {
    const input = roundTodayTotals(mockSnapshot().today);
    const edges = flowEdges(input);
    expect(edges.every((e) => e.kWh > 0)).toBe(true);
    const fromPv = edges.filter((e) => e.from === 'pv').reduce((s, e) => s + e.kWh, 0);
    expect(fromPv).toBeCloseTo(input.pv, 1);
    const toHome = edges.filter((e) => e.to === 'home').reduce((s, e) => s + e.kWh, 0);
    expect(toHome).toBeCloseTo(input.home, 1);
    expect(flowEdges({ ...input, pv: 0, home: 0, ev: 0, exp: 0, battIn: 0, battOut: 0, v2h: 0 })).toEqual([]);
  });

  it('lays out only the nodes that carry energy, sources left and sinks right', () => {
    const edges = flowEdges(roundTodayTotals(mockSnapshot().today));
    const shape = sankeyShape(edges, 400, 260, 84);
    const from = shape.nodes.filter((n) => n.side === 'from');
    const to = shape.nodes.filter((n) => n.side === 'to');
    expect(from.map((n) => n.node)).toEqual(['pv', 'battery', 'grid']); // no V2H today
    expect(to.map((n) => n.node)).toEqual(['home', 'battery', 'ev', 'grid']);
    expect(from.every((n) => n.x0 < to[0]!.x0)).toBe(true);
    expect(shape.links).toHaveLength(edges.length);
    for (let i = 1; i < to.length; i++) expect(to[i]!.labelY - to[i - 1]!.labelY).toBeGreaterThanOrEqual(SANKEY_DIMS.labelGap);
    expect(sankeyShape(edges, 100, 260, 84)).toEqual({ nodes: [], links: [] });
  });
});
