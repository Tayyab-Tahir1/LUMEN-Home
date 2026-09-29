// Flow semantics shared by the Home tab's house figure: which cables carry power, in which colour, how many dots.
// Geometry (cable routes, chip layout) lives in houseGeometry and is tested in houseGeometry.test.ts.
import { describe, expect, it } from 'vitest';
import { emptyFlows } from '../../../src/shared/fixtures';
import { NODE_COLOR } from '../../../src/web/app/flowLabels';
import {
  buildDotSpecs,
  buildFlowPaths,
  buildSpokeLoads,
  dotRadius,
  edgeWidth,
  MIN_FLOW_KW,
  visibleFlowPaths,
  visibleSpokeLoads,
} from '../../../src/web/mobile/home/flowGeometry';
import { scaleAt } from '../../../src/web/mobile/home/houseGeometry';

describe('buildSpokeLoads', () => {
  it('sums every flow touching a node and colours it by the largest one', () => {
    const flows = emptyFlows();
    flows['pv>home'] = 0.9;
    flows['battery>home'] = 2.6;
    const loads = buildSpokeLoads(flows);

    expect(loads.home.kW).toBeCloseTo(3.5, 5);
    expect(loads.home.color).toBe(NODE_COLOR.battery); // battery's 2.6 kW beats pv's 0.9 kW
    expect(loads.home.outgoing).toBe(false); // home is the SINK of both flows

    expect(loads.pv.kW).toBeCloseTo(0.9, 5);
    expect(loads.pv.outgoing).toBe(true); // pv is the SOURCE

    expect(loads.battery.kW).toBeCloseTo(2.6, 5);
    expect(loads.battery.outgoing).toBe(true);

    expect(loads.ev.kW).toBe(0); // untouched
    expect(loads.grid.kW).toBe(0);
  });

  it('ignores flows at or below 0.05 kW', () => {
    const flows = emptyFlows();
    flows['grid>home'] = 0.04;
    const loads = buildSpokeLoads(flows);
    expect(loads.grid.kW).toBe(0);
    expect(loads.home.kW).toBe(0);
  });
});

describe('visibleSpokeLoads', () => {
  it('zeroes the grid spoke while the grid is down, even if the engine still reports a flow', () => {
    const flows = emptyFlows();
    flows['grid>home'] = 1.2;
    flows['pv>home'] = 0.5;
    const down = visibleSpokeLoads(flows, false);
    expect(down.grid.kW).toBe(0);
    expect(down.home.kW).toBeCloseTo(0.5, 5); // pv>home is unaffected
  });
});

describe('buildFlowPaths', () => {
  it('hides flows under 0.05 kW and keeps the rest, largest first, in the source colour', () => {
    const flows = emptyFlows();
    flows['pv>home'] = 0.5;
    flows['grid>home'] = 0.04; // below threshold, hidden
    flows['battery>home'] = 3.1;
    const paths = buildFlowPaths(flows);
    expect(paths.map((p) => p.key)).toEqual(['battery>home', 'pv>home']);
    expect(paths[0]?.color).toBe(NODE_COLOR.battery);
    expect(paths[1]?.color).toBe(NODE_COLOR.pv);
  });
});

describe('visibleFlowPaths', () => {
  it('drops every flow touching the grid while it is down', () => {
    const flows = emptyFlows();
    flows['pv>home'] = 0.9;
    flows['grid>home'] = 1.2;
    flows['battery>grid'] = 0.6;
    const down = visibleFlowPaths(flows, false);
    expect(down.map((p) => p.key)).toEqual(['pv>home']);
  });
});

describe('buildDotSpecs', () => {
  it('never draws more than 24 dots, even with all 11 flows at 4 kW', () => {
    const flows = emptyFlows();
    for (const k of Object.keys(flows) as Array<keyof typeof flows>) flows[k] = 4;
    const specs = buildDotSpecs(buildFlowPaths(flows));
    expect(specs.length).toBeLessThanOrEqual(24);
    expect(specs.length).toBe(24); // 11 flows × 3 dots each would be 33 — the cap, not the flows, is the limit
  });

  it('spreads one flow\'s dots evenly along its journey', () => {
    const flows = emptyFlows();
    flows['pv>home'] = 4.5;
    const phases = buildDotSpecs(buildFlowPaths(flows)).map((s) => s.phase);
    expect(phases).toEqual([0, 0.25, 0.5, 0.75]);
  });
});

describe('edgeWidth', () => {
  it('grows with kW and stays inside the cable-width band', () => {
    expect(edgeWidth(0.1)).toBeLessThan(edgeWidth(4));
    expect(edgeWidth(0.1)).toBeGreaterThanOrEqual(8);
    expect(edgeWidth(50)).toBeLessThanOrEqual(11);
  });
});

describe('dotRadius (S5b: dots stay >= 10 px real diameter)', () => {
  it('stays >= 10 px real diameter at the narrowest supported width, even for the smallest visible flow', () => {
    expect(dotRadius(MIN_FLOW_KW) * 2 * scaleAt(360)).toBeGreaterThanOrEqual(10);
  });

  it('stays <= 15 px real diameter at 390 px, even for a large flow', () => {
    expect(dotRadius(20) * 2 * scaleAt(390)).toBeLessThanOrEqual(15);
  });
});
