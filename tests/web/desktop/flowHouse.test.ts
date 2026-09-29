import { describe, expect, it } from 'vitest';
import { FLOW_KEYS } from '../../../src/shared/contract';
import { emptyFlows, mockSnapshot } from '../../../src/shared/fixtures';
import { cableLoads } from '../../../src/web/components/flow-house/cableLoads';
import { flowCables, flowColor, flowPaths, samplePath } from '../../../src/web/components/flow-house/flowPaths';
import { bounds, iso, type V3 } from '../../../src/web/components/flow-house/iso';
import {
  CONDUIT,
  MIN_FLOW_KW,
  PARTICLE_CAP,
  cableWidth,
  particleCount,
  particleDiameter,
  particleSpacing,
  particleSpeed,
  spacingScale,
} from '../../../src/web/components/flow-house/particles';
import { ROOMS, roomStatus } from '../../../src/web/components/flow-house/rooms';
import {
  BATTERY,
  CABLES,
  CAR,
  CHARGE_PORT,
  GARAGE,
  GARAGE_DOOR,
  HEAT_PUMP,
  HOUSE,
  HUB,
  METER,
  POLE_TOP,
  PROUD,
  PV,
  ROOF,
  VIEWBOX,
  WALL,
  WALLBOX,
  cableRuns,
  roofPt,
  type CableId,
} from '../../../src/web/components/flow-house/scene';

/** The hero frame is ≈ 414 px tall at 1024×768 (the smaller desktop size); 400 keeps the checks conservative. */
const FRAME_H_PX = 400;
const PX_PER_UNIT = FRAME_H_PX / VIEWBOX.h;
const CABLE_IDS: readonly CableId[] = ['pv', 'battery', 'ev', 'grid', 'home'];

describe('flow key → cables and colour', () => {
  it('routes every edge out of its source cable and into its sink cable', () => {
    expect(flowCables('pv>home')).toEqual(['pv', 'home']);
    expect(flowCables('grid>battery')).toEqual(['grid', 'battery']);
    expect(flowCables('ev>home')).toEqual(['ev', 'home']);
    expect(flowCables('battery>grid')).toEqual(['battery', 'grid']);
  });

  it('always paints a flow in its SOURCE colour (export is amber, grid charging is graphite)', () => {
    expect(flowColor('pv>grid')).toBe('var(--color-pv)');
    expect(flowColor('grid>ev')).toBe('var(--color-grid)');
    expect(flowColor('battery>home')).toBe('var(--color-battery)');
    expect(flowColor('ev>home')).toBe('var(--color-ev)');
  });

  it('samples all 11 paths once, inside the frame, hidden while crossing the hub', () => {
    const paths = flowPaths();
    expect(Object.keys(paths).sort()).toEqual([...FLOW_KEYS].sort());
    expect(flowPaths()).toBe(paths);
    for (const k of FLOW_KEYS) {
      const p = paths[k];
      expect(p.length).toBeGreaterThan(40);
      expect(p.xs.length).toBe(p.n);
      expect(p.alpha[p.hubIndex]).toBe(0);
      expect(p.alpha[0]).toBe(0);
      expect(Math.max(...p.alpha)).toBe(1);
      for (let i = 0; i < p.n; i++) {
        expect(p.xs[i]).toBeGreaterThan(VIEWBOX.x - 60);
        expect(p.xs[i]).toBeLessThan(VIEWBOX.x + VIEWBOX.w + 60);
      }
    }
  });

  it('hides grid particles where the service drop passes behind the car', () => {
    const p = samplePath('grid>home');
    const car = ([
      [CAR.x0, CAR.y0, 1.7], [CAR.x1, CAR.y0, 1.7], [CAR.x1, CAR.y0, 0], [CAR.x1, CAR.y1, 0], [CAR.x0, CAR.y1, 0], [CAR.x0, CAR.y1, 1.7],
    ] as V3[]).map(iso);
    const insideCar = (x: number, y: number): boolean => {
      let inside = false;
      for (let i = 0, j = car.length - 1; i < car.length; j = i++) {
        const [xi, yi] = car[i]!;
        const [xj, yj] = car[j]!;
        if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
      }
      return inside;
    };
    let behind = 0;
    for (let i = 0; i < p.hubIndex; i++) {
      if (!insideCar(p.xs[i] ?? 0, p.ys[i] ?? 0)) continue;
      expect(p.alpha[i], `sample ${i}`).toBe(0);
      behind += 1;
    }
    expect(behind).toBeGreaterThan(5);
  });

  it('starts at the source object and ends at the sink object', () => {
    const a = samplePath('pv>home');
    const b = samplePath('pv>battery');
    const lanes = 5;
    expect(Math.abs((a.xs[0] ?? 0) - (b.xs[0] ?? 0))).toBeLessThan(lanes);
    expect(Math.hypot((a.xs[a.n - 1] ?? 0) - (b.xs[b.n - 1] ?? 0), (a.ys[a.n - 1] ?? 0) - (b.ys[b.n - 1] ?? 0))).toBeGreaterThan(50);
  });
});

describe('particle rules', () => {
  it('moves faster with more power, capped', () => {
    expect(particleSpeed(0)).toBe(0);
    expect(particleSpeed(1)).toBeLessThan(particleSpeed(4));
    expect(particleSpeed(1000)).toBe(particleSpeed(2000));
  });

  it('packs particles closer with more power, within bounds', () => {
    expect(particleSpacing(0.5)).toBeGreaterThan(particleSpacing(3));
    expect(particleSpacing(0.001)).toBe(particleSpacing(0.0001));
    expect(particleSpacing(500)).toBe(particleSpacing(1000));
  });

  it('leaves at least a bead of empty cable between the largest beads, so big dots never clump', () => {
    const tightest = particleSpacing(1000) * PX_PER_UNIT;
    expect(tightest).toBeGreaterThanOrEqual(2 * particleDiameter(1000));
  });

  it('draws beads 9–15 px across by kW, projector-sized', () => {
    expect(particleDiameter(0)).toBe(9);
    expect(particleDiameter(-2)).toBe(9);
    expect(particleDiameter(3.5)).toBeCloseTo(12, 5);
    expect(particleDiameter(50)).toBe(15);
    expect(particleDiameter(1)).toBeLessThan(particleDiameter(4));
  });

  it('draws the energised line 8–16 px by kW over an always-visible ≥ 5 px conduit with a 1 px casing', () => {
    expect(cableWidth(0)).toBe(8);
    expect(cableWidth(3.5)).toBeCloseTo(12, 5);
    expect(cableWidth(20)).toBe(16);
    expect(CONDUIT.width).toBeGreaterThanOrEqual(5);
    expect(CONDUIT.casing).toBe(CONDUIT.width + 2);
  });

  it('thins every flow proportionally to stay under the cap (about 100 big dots on desktop)', () => {
    const flows = [{ length: 2000, spacing: 10 }, { length: 1200, spacing: 12 }];
    expect(spacingScale(flows, 1000)).toBe(1);
    const k = spacingScale(flows, PARTICLE_CAP.full);
    const total = flows.reduce((a, f) => a + particleCount(f.length, f.spacing * k), 0);
    expect(total).toBeLessThanOrEqual(PARTICLE_CAP.full);
    expect(total).toBeGreaterThan(PARTICLE_CAP.full - 5);
    expect(PARTICLE_CAP.full).toBe(100);
    expect(PARTICLE_CAP.compact).toBe(60);
  });
});

describe('house geometry for the projector', () => {
  const near = (a: number, b: number, tol = 0.02): boolean => Math.abs(a - b) <= tol;
  const inside = (v: number, lo: number, hi: number): boolean => v >= lo - 1e-9 && v <= hi + 1e-9;
  const last = (id: CableId): V3 => CABLES[id].points[CABLES[id].points.length - 1]!;

  it('grows the equipment: battery ≈ 1.5×, and a larger wallbox, hub, meter and heat pump', () => {
    expect(BATTERY.x1 - BATTERY.x0).toBeGreaterThanOrEqual(1.3); // was 0.9 m
    expect(BATTERY.z1 - BATTERY.z0).toBeGreaterThanOrEqual(2.3); // was 1.8 m
    expect(WALLBOX.x1 - WALLBOX.x0).toBeGreaterThanOrEqual(0.6); // was 0.53 m
    expect(WALLBOX.z1 - WALLBOX.z0).toBeGreaterThanOrEqual(0.9); // was 0.68 m
    expect(HUB.x1 - HUB.x0).toBeGreaterThanOrEqual(1.4); // was 1.04 m
    expect(HUB.z1 - HUB.z0).toBeGreaterThanOrEqual(1.6); // was 1.15 m
    expect(METER.z1).toBeGreaterThanOrEqual(1.7); // was 1.3 m
    expect(HEAT_PUMP.z1).toBeGreaterThanOrEqual(1.3); // was 0.95 m
  });

  it('keeps the wall equipment on the wall without overlapping', () => {
    expect(GARAGE_DOOR.x1).toBeLessThan(BATTERY.x0);
    expect(BATTERY.x1).toBeLessThan(WALLBOX.x0);
    expect(WALLBOX.x1).toBeLessThanOrEqual(GARAGE.x1);
    expect(BATTERY.z1).toBeLessThan(GARAGE.h);
    expect(HUB.x0).toBeGreaterThanOrEqual(HOUSE.x0);
  });

  it('starts every cable on the Lumen hub', () => {
    for (const id of CABLE_IDS) {
      const [x, y, z] = CABLES[id].points[0]!;
      expect(inside(x, HUB.x0, HUB.x1), id).toBe(true);
      expect(inside(z, HUB.z0, HUB.z1), id).toBe(true);
      expect(near(y, PROUD), id).toBe(true);
    }
  });

  it('ends every cable on its device', () => {
    const b = last('battery');
    expect(inside(b[0], BATTERY.x0 + 0.2, BATTERY.x1 - 0.2)).toBe(true);
    expect(near(b[2], BATTERY.z1)).toBe(true);
    const ev = CABLES.ev.points;
    expect(near(ev[1]![0], WALLBOX.x1)).toBe(true);
    expect(inside(ev[1]![2], WALLBOX.z0, WALLBOX.z1)).toBe(true);
    expect(last('ev')).toEqual(CHARGE_PORT);
    expect(near(CHARGE_PORT[0], CAR.x1, 0.05)).toBe(true);
    expect(inside(CHARGE_PORT[1], CAR.y0, CAR.y1)).toBe(true);
    expect(last('grid')).toEqual(POLE_TOP);
    const [s, e] = CABLES.grid.hidden![0]!;
    for (let i = s; i <= e; i++) {
      const [x, y] = CABLES.grid.points[i]!;
      expect(inside(x, METER.x0, METER.x1)).toBe(true);
      expect(inside(y, METER.y0, METER.y1)).toBe(true);
    }
    const pv = last('pv');
    expect(inside(pv[0], PV.x0, PV.x1)).toBe(true);
    expect(inside(pv[1], roofPt(pv[0], PV.v1)[1], roofPt(pv[0], PV.v0)[1])).toBe(true);
    const home = last('home');
    expect(near(home[0], HOUSE.x1, 0.1)).toBe(true);
  });

  it('gives the battery a visible run of cable (≥ 2.5 m) so charging reads from afar', () => {
    const run = cableRuns('battery')[0]!;
    let length = 0;
    for (let i = 0; i < run.length - 1; i++) {
      const [a, c] = [run[i]!, run[i + 1]!];
      length += Math.hypot(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
    }
    expect(length).toBeGreaterThanOrEqual(2.5);
    for (const [, , z] of run) expect(z).toBeLessThanOrEqual(GARAGE.h);
  });

  it('keeps different cables ≥ 18 px apart (16 px lines + a 2 px gap) away from the hub where they meet', () => {
    const minGap = (cableWidth(100) + 2) / PX_PER_UNIT;
    const hub = bounds([
      [HUB.x0, WALL, HUB.z0], [HUB.x1, WALL, HUB.z1], [HUB.x0, WALL + HUB.d, HUB.z0], [HUB.x1, WALL + HUB.d, HUB.z1],
      [HUB.x0, WALL, HUB.z1], [HUB.x1, WALL + HUB.d, HUB.z0],
    ]);
    const pad = cableWidth(100) / PX_PER_UNIT;
    const nearHub = ([x, y]: readonly [number, number]): boolean =>
      x > hub.minX - pad && x < hub.maxX + pad && y > hub.minY - pad && y < hub.maxY + pad;
    const samples = (id: CableId): Array<readonly [number, number]> => {
      const out: Array<readonly [number, number]> = [];
      for (const run of cableRuns(id)) {
        for (let i = 0; i < run.length - 1; i++) {
          const a = iso(run[i]!);
          const b = iso(run[i + 1]!);
          const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2));
          for (let k = 0; k <= n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
        }
      }
      return out.filter((p) => !nearHub(p));
    };
    const pts = Object.fromEntries(CABLE_IDS.map((id) => [id, samples(id)])) as Record<CableId, Array<readonly [number, number]>>;
    for (let i = 0; i < CABLE_IDS.length; i++) {
      for (let j = i + 1; j < CABLE_IDS.length; j++) {
        const a = CABLE_IDS[i]!;
        const b = CABLE_IDS[j]!;
        let best = Infinity;
        for (const p of pts[a]) for (const q of pts[b]) best = Math.min(best, Math.hypot(p[0] - q[0], p[1] - q[1]));
        expect(best, `${a} ↔ ${b}`).toBeGreaterThanOrEqual(minGap);
      }
    }
  });

  it('keeps the whole house and every device in frame', () => {
    const house: V3[] = [
      [GARAGE.x0, GARAGE.y1, 0], [GARAGE.x0, GARAGE.y0, GARAGE.h], [HOUSE.x1, HOUSE.y1, 0], [HOUSE.x1, HOUSE.y0, 0],
      [ROOF.x0, ROOF.ridgeY, ROOF.ridgeZ], [ROOF.x1, ROOF.ridgeY, ROOF.ridgeZ], [ROOF.x1, ROOF.backEaveY, ROOF.eaveZ],
      [ROOF.x0, ROOF.eaveY, ROOF.eaveZ - ROOF.thick],
      [HEAT_PUMP.x1, HEAT_PUMP.y1, 0], [HEAT_PUMP.x1, HEAT_PUMP.y0, HEAT_PUMP.z1],
      [CAR.x0, CAR.y1, 0], [CAR.x1, CAR.y1, 0], [METER.x0, METER.y1, 0], POLE_TOP,
    ];
    const b = bounds(house);
    expect(b.minX).toBeGreaterThanOrEqual(VIEWBOX.x);
    expect(b.maxX).toBeLessThanOrEqual(VIEWBOX.x + VIEWBOX.w);
    expect(b.minY).toBeGreaterThanOrEqual(VIEWBOX.y);
    expect(b.maxY).toBeLessThanOrEqual(VIEWBOX.y + VIEWBOX.h);
  });
});

describe('cable loads', () => {
  it('sums each flow onto both cables and colours by the largest source', () => {
    const f = emptyFlows();
    f['pv>home'] = 0.9;
    f['battery>home'] = 2.6;
    f['grid>home'] = MIN_FLOW_KW / 2;
    const loads = cableLoads(f);
    expect(loads.home.kW).toBeCloseTo(3.5, 5);
    expect(loads.home.color).toBe('var(--color-battery)');
    expect(loads.pv.kW).toBeCloseTo(0.9, 5);
    expect(loads.grid.kW).toBe(0);
  });
});

describe('room windows', () => {
  const snap = mockSnapshot();
  const kitchen = ROOMS.find((r) => r.id === 'kitchen');
  const utility = ROOMS.find((r) => r.id === 'utility');
  it('lights a room whose appliance draws power and opens that appliance', () => {
    const st = roomStatus(kitchen!, snap.appliances, false);
    expect(st.state).toBe('active');
    expect(st.focusId).toBe('cooking');
  });
  it('goes dark when Lumen shed its loads, and lights up with the house lights after dark', () => {
    const shed = snap.appliances.map((a) => (['washer', 'dryer', 'dhw'].includes(a.id) ? { ...a, kW: 0, status: 'shed' as const } : a));
    expect(roomStatus(utility!, shed, true).state).toBe('shed');
    const idle = snap.appliances.map((a) => (a.id === 'dhw' ? { ...a, kW: 0, status: 'idle' as const } : a));
    expect(roomStatus(utility!, idle, true).state).toBe('lit');
    expect(roomStatus(utility!, idle, false).state).toBe('idle');
  });
});
