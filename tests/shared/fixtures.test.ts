import { describe, expect, it } from 'vitest';
import { mockSlow, mockSnapshot } from '../../src/shared/fixtures';
import { assertSnapshotInvariants } from './invariants';

const EPS = 1e-6;
const sum = (xs: number[]): number => xs.reduce((a, b) => a + b, 0);

describe('mockSnapshot', () => {
  const snap = mockSnapshot();

  it('is a Tallinn average-day evening state at 18:30 local', () => {
    expect(snap.city).toBe('tallinn');
    expect(snap.currency).toBe('EUR');
    expect(snap.dayType).toBe('average');
    expect(snap.localHour).toBeCloseTo(18.5, 5);
    expect(new Date(snap.ts_ms + snap.utcOffset_min * 60_000).toISOString()).toBe('2026-09-23T18:30:00.000Z');
  });

  it('matches the described evening flows', () => {
    expect(snap.pv.kW).toBeCloseTo(0.9, 6);
    expect(snap.flows_kW['battery>home']).toBeCloseTo(2.6, 6);
    expect(snap.grid.net_kW).toBeCloseTo(0.4, 6);
    expect(snap.battery.kW).toBeCloseTo(-2.6, 6);
    expect(snap.ev.plugged).toBe(true);
  });

  it('satisfies the contract flow invariants', () => {
    assertSnapshotInvariants(snap);
  });

  it('splits every appliance load across sources and sums to home supply', () => {
    for (const a of snap.appliances) {
      expect(Math.abs(sum(Object.values(a.src_kW)) - a.kW)).toBeLessThan(EPS);
      expect(a.kW).toBeLessThanOrEqual(a.demand_kW + EPS);
    }
    expect(Math.abs(sum(snap.appliances.map((a) => a.kW)) - snap.home.served_kW)).toBeLessThan(EPS);
    expect(snap.appliances.length).toBeGreaterThanOrEqual(10);
  });

  it('returns a fresh object on every call', () => {
    const a = mockSnapshot();
    a.flows_kW['pv>home'] = 99;
    expect(mockSnapshot().flows_kW['pv>home']).toBeCloseTo(0.9, 6);
  });

  it('keeps day totals energy-balanced', () => {
    const t = snap.today;
    const inflow = t.pv_kWh + t.import_kWh + t.battOut_kWh + t.v2h_kWh;
    const outflow = t.home_kWh + t.ev_kWh + t.battIn_kWh + t.export_kWh;
    expect(Math.abs(inflow - outflow)).toBeLessThan(1e-6);
  });
});

describe('mockSlow', () => {
  const slow = mockSlow();

  it('has 12 months, 30 days and at least 6 events', () => {
    expect(slow.months).toHaveLength(12);
    expect(slow.days).toHaveLength(30);
    expect(slow.events.length).toBeGreaterThanOrEqual(6);
    expect(slow.months[0]?.month).toMatch(/^\d{4}-\d{2}$/);
    expect(slow.days[0]?.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('has a 144-point 15-min forecast with ordered bands', () => {
    const fc = slow.forecast;
    for (const s of [fc.pv_kW, fc.load_kW, fc.price]) {
      expect(s.step_min).toBe(15);
      for (const arr of [s.p10, s.p50, s.p90]) expect(arr).toHaveLength(144);
      s.p50.forEach((v, i) => {
        expect(s.p10[i]).toBeLessThanOrEqual(v + EPS);
        expect(s.p90[i]).toBeGreaterThanOrEqual(v - EPS);
      });
    }
    expect(fc.exportPrice).toHaveLength(144);
    expect(fc.temp_C).toHaveLength(144);
  });

  it('has a 72-step 30-min plan with SoC inside bounds', () => {
    const p = slow.plan;
    expect(p.step_min).toBe(30);
    for (const arr of [p.batt_kW, p.ev_kW, p.grid_kW, p.soc_pct, p.evSoc_pct, p.battMode, p.evMode]) {
      expect(arr).toHaveLength(72);
    }
    for (const soc of p.soc_pct) {
      expect(soc).toBeGreaterThanOrEqual(slow.settings.reserve_pct - EPS);
      expect(soc).toBeLessThanOrEqual(100 + EPS);
    }
    expect(p.baselineCost).toBeGreaterThan(p.cost);
  });

  it('has at least 8 newest-first decisions with real text', () => {
    expect(slow.decisions.length).toBeGreaterThanOrEqual(8);
    for (let i = 1; i < slow.decisions.length; i++) {
      expect(slow.decisions[i - 1]!.ts_ms).toBeGreaterThanOrEqual(slow.decisions[i]!.ts_ms);
    }
    for (const d of slow.decisions) expect(d.text.length).toBeGreaterThan(20);
  });

  it('keeps history self-consistent', () => {
    for (const r of [...slow.months, ...slow.days]) {
      const supply = r.fromPv_kWh + r.fromBattery_kWh + r.fromGrid_kWh + r.fromEv_kWh;
      expect(Math.abs(supply - (r.home_kWh + r.ev_kWh))).toBeLessThan(1e-6);
      expect(r.selfSufficiency_pct).toBeGreaterThanOrEqual(0);
      expect(r.selfSufficiency_pct).toBeLessThanOrEqual(100);
      expect(r.baselineBill).toBeGreaterThanOrEqual(r.bill);
    }
  });

  it('never uses forbidden product words in any text', () => {
    const text = JSON.stringify(slow) + JSON.stringify(mockSnapshot());
    expect(text).not.toMatch(/\b(demo|mock|synthetic|simulated|illustrative|fake)\b/i);
  });
});
