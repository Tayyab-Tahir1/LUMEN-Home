import { describe, expect, it } from 'vitest';
import { FLOW_KEYS } from '../../src/shared/contract';
import { BM, EM, islandSupply_kW, newFlowInput, resolveFlows, transitionFast, O_LEN, type FlowInput } from '../../src/sim/flows';
import { checkFlows } from '../../src/sim/invariants';
import { rng } from '../../src/sim/rng';

function randomInput(r: () => number): FlowInput {
  const x = newFlowInput();
  const cap = 5 + 15 * r();
  const evCap = 40 + 60 * r();
  x.dt_h = [1 / 60, 1 / 12, 0.25, 0.5][Math.floor(r() * 4)] ?? 0.5;
  x.pv_kW = r() < 0.3 ? 0 : 12 * r();
  x.demand_kW = 14 * r() * r();
  x.gridUp = r() < 0.7;
  x.importLimit_kW = 4 + 14 * r();
  x.exportLimit_kW = x.importLimit_kW;
  x.exportPrice = r() < 0.15 ? -0.02 : 0.1 * r();
  x.alwaysExport = r() < 0.3;
  x.inverter_kW = 5 + 7 * r();
  x.backup_kW = 4 + 8 * r();
  x.battCap = cap;
  x.battE = cap * r();
  x.battCharge_kW = 3 + 9 * r();
  x.battDischarge_kW = x.battCharge_kW;
  x.etaB = Math.sqrt(0.88 + 0.05 * r());
  x.battFloorE = cap * 0.4 * r();
  x.battIslandFloorE = cap * 0.05;
  x.battMode = Math.floor(r() * 5);
  x.battCmd_kW = x.battCharge_kW * (r() < 0.5 ? 0.5 : 1);
  x.evPlugged = r() < 0.7;
  x.evCap = evCap;
  x.evE = evCap * r();
  x.evCharger_kW = 6 + 5 * r();
  x.evV2h_kW = 4 + 5 * r();
  x.evV2hFloorE = evCap * 0.3;
  x.v2hEnabled = r() < 0.6;
  x.evMode = x.evPlugged ? 1 + Math.floor(r() * 4) : EM.away;
  x.evChargeCap_kW = r() < 0.2 ? 3 : Infinity;
  return x;
}

describe('resolveFlows invariants (SPEC §5 #2 #3 #5 #6)', () => {
  it('10k random cases × all modes satisfy every invariant', () => {
    const r = rng(42);
    let checked = 0;
    for (let n = 0; n < 10_000; n++) {
      const x = randomInput(r);
      for (let bm = 0; bm < 5; bm++) {
        for (const em of [EM.off, EM.solar, EM.charge, EM.v2h]) {
          x.battMode = bm;
          x.evMode = x.evPlugged ? em : EM.away;
          const res = resolveFlows(x);
          const v = checkFlows(res, x);
          if (v.length) throw new Error(`${v.join('; ')} for ${JSON.stringify(x)}`);
          checked++;
        }
      }
    }
    expect(checked).toBe(200_000);
  });

  it('transitionFast ≡ resolveFlows bit for bit', () => {
    const r = rng(7);
    for (let n = 0; n < 5_000; n++) {
      const x = randomInput(r);
      const full = resolveFlows(x);
      const fast = transitionFast(x);
      expect(fast.length).toBe(O_LEN);
      FLOW_KEYS.forEach((k, i) => expect(fast[i]).toBe(full.flows[k]));
      expect(fast[13]).toBe(full.battE);
      expect(fast[14]).toBe(full.evE);
    }
  });

  it('full battery cycle returns RTE·E ± 0.5 % (η only inside SoC)', () => {
    const x = newFlowInput();
    x.gridUp = true;
    x.battCap = 15;
    x.battE = 0;
    x.battFloorE = 0;
    x.etaB = Math.sqrt(0.9);
    x.battCharge_kW = 8;
    x.battDischarge_kW = 8;
    x.battMode = BM.charge;
    x.battCmd_kW = 8;
    x.dt_h = 1 / 60;
    let acIn = 0;
    for (let i = 0; i < 600; i++) {
      const res = resolveFlows(x);
      acIn += res.battIn * x.dt_h;
      x.battE = res.battE;
    }
    expect(x.battE).toBeCloseTo(15, 6);
    x.battMode = BM.self;
    x.demand_kW = 3;
    let acOut = 0;
    for (let i = 0; i < 600; i++) {
      const res = resolveFlows(x);
      acOut += res.battOut * x.dt_h;
      x.battE = res.battE;
    }
    expect(x.battE).toBeCloseTo(0, 6);
    expect(Math.abs(acOut / acIn - 0.9)).toBeLessThan(0.005 * 0.9);
  });

  it('island: grid edges 0, served ≤ backup, surplus curtailed', () => {
    const x = newFlowInput();
    x.gridUp = false;
    x.backup_kW = 5;
    x.demand_kW = 8;
    x.battE = 10;
    x.battCap = 10;
    x.battMode = BM.island;
    const res = resolveFlows(x);
    expect(res.served).toBeCloseTo(5, 9);
    expect(res.unserved).toBeCloseTo(3, 9);
    expect(res.import + res.export).toBe(0);
    x.pv_kW = 9;
    x.demand_kW = 1;
    const sunny = resolveFlows(x);
    expect(sunny.curtailed).toBeCloseTo(8, 9);
  });

  it('negative export price: Lumen curtails, baseline exports anyway', () => {
    const x = newFlowInput();
    x.pv_kW = 6;
    x.demand_kW = 1;
    x.battE = x.battCap;
    x.exportPrice = -0.01;
    expect(resolveFlows(x).export).toBe(0);
    expect(resolveFlows(x).curtailed).toBeCloseTo(5, 9);
    x.alwaysExport = true;
    expect(resolveFlows(x).export).toBeCloseTo(5, 9);
  });

  it('import above the fuse trims battery charging, then EV charging', () => {
    const x = newFlowInput();
    x.importLimit_kW = 10;
    x.demand_kW = 4;
    x.battE = 0;
    x.battMode = BM.charge;
    x.battCmd_kW = 5;
    x.evPlugged = true;
    x.evMode = EM.charge;
    x.evCharger_kW = 11;
    const res = resolveFlows(x);
    expect(res.import).toBeCloseTo(10, 9);
    expect(res.flows['grid>battery']).toBe(0);
    expect(res.flows['grid>ev']).toBeCloseTo(6, 9);
  });
});

describe('island supply cap (Lumen sheds to what the sources can deliver)', () => {
  it('with energy in store, demand capped at islandSupply_kW is fully served; above it there is a shortfall', () => {
    const r = rng(9);
    for (let n = 0; n < 20_000; n++) {
      const x = randomInput(r);
      x.gridUp = false;
      x.battMode = BM.island;
      x.evMode = x.evPlugged ? EM.off : EM.away;
      x.battE = x.battCap;
      x.evE = x.evCap;
      const cap = islandSupply_kW(x);
      expect(cap).toBeLessThanOrEqual(x.backup_kW + 1e-12);
      x.demand_kW = cap * r();
      expect(resolveFlows(x).unserved).toBeLessThan(1e-9);
      x.demand_kW = cap + 0.5;
      expect(resolveFlows(x).unserved).toBeGreaterThan(0.5 - 1e-9);
    }
  });

  it('an empty battery is not hidden by the cap: the shortfall is unserved', () => {
    const x = newFlowInput();
    x.gridUp = false;
    x.battMode = BM.island;
    x.evPlugged = false;
    x.pv_kW = 0;
    x.battE = x.battIslandFloorE;
    x.demand_kW = Math.min(1, islandSupply_kW(x));
    expect(resolveFlows(x).unserved).toBeCloseTo(x.demand_kW, 9);
  });
});

describe('island order: the car before the battery (item 5)', () => {
  function island(): FlowInput {
    const x = newFlowInput();
    x.gridUp = false;
    x.battMode = BM.island;
    x.battE = 8;
    x.evPlugged = true;
    x.evMode = EM.off;
    x.evE = 40;
    x.evV2hFloorE = 20;
    x.evV2h_kW = 6;
    x.v2hEnabled = true;
    x.pv_kW = 0;
    return x;
  }

  it('islanded, the car covers the house first (it may leave on its routine; the battery stays home)', () => {
    const x = island();
    x.demand_kW = 2;
    const r = resolveFlows(x);
    expect(r.flows['ev>home']).toBeCloseTo(2, 9);
    expect(r.flows['battery>home']).toBe(0);
    x.demand_kW = 9; // above the car's 6 kW: the battery takes the rest
    const b = resolveFlows(x);
    expect(b.flows['ev>home']).toBeCloseTo(6, 9);
    expect(b.flows['battery>home']).toBeCloseTo(3, 9);
  });

  it('at its floor the car adds nothing, not even to the island supply rating', () => {
    const x = island();
    const withCar = islandSupply_kW(x);
    x.evE = x.evV2hFloorE;
    expect(islandSupply_kW(x)).toBeLessThan(withCar);
    x.demand_kW = 2;
    const r = resolveFlows(x);
    expect(r.flows['ev>home']).toBe(0);
    expect(r.flows['battery>home']).toBeCloseTo(2, 9);
  });

  it('grid-connected V2H keeps the planned order (battery self-consumption first)', () => {
    const x = island();
    x.gridUp = true;
    x.battMode = BM.self;
    x.evMode = EM.v2h;
    x.demand_kW = 2;
    const r = resolveFlows(x);
    expect(r.flows['battery>home']).toBeCloseTo(2, 9);
    expect(r.flows['ev>home']).toBe(0);
  });
});
