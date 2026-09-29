import { expect } from 'vitest';
import { FLOW_KEYS, type Flows, type SimSnapshot } from '../../src/shared/contract';

const EPS = 1e-6;
const sum = (xs: number[]): number => xs.reduce((a, b) => a + b, 0);
const out = (f: Flows, src: string): number => sum(FLOW_KEYS.filter((k) => k.startsWith(`${src}>`)).map((k) => f[k]));
const into = (f: Flows, sink: string): number => sum(FLOW_KEYS.filter((k) => k.endsWith(`>${sink}`)).map((k) => f[k]));

/** Contract-level flow invariants every snapshot must satisfy (SPEC §5 #2, #3, #5, #6). */
export function assertSnapshotInvariants(s: SimSnapshot): void {
  const f = s.flows_kW;
  expect(Object.keys(f).sort()).toEqual([...FLOW_KEYS].sort());
  for (const k of FLOW_KEYS) expect(f[k]).toBeGreaterThanOrEqual(0);
  const sources = out(f, 'pv') + out(f, 'grid') + out(f, 'battery') + out(f, 'ev');
  const sinks = into(f, 'home') + into(f, 'battery') + into(f, 'ev') + into(f, 'grid');
  expect(Math.abs(sources - sinks)).toBeLessThan(EPS);
  expect(Math.abs(out(f, 'pv') - s.pv.kW)).toBeLessThan(EPS);
  expect(Math.abs(into(f, 'home') - s.home.served_kW)).toBeLessThan(EPS);
  expect(Math.abs(into(f, 'battery') - out(f, 'battery') - s.battery.kW)).toBeLessThan(EPS);
  expect(Math.abs(into(f, 'ev') - out(f, 'ev') - s.ev.kW)).toBeLessThan(EPS);
  expect(Math.abs(out(f, 'grid') - into(f, 'grid') - s.grid.net_kW)).toBeLessThan(EPS);
  expect(Math.min(out(f, 'grid'), into(f, 'grid'))).toBe(0);
  if (!s.grid.up) expect(out(f, 'grid') + into(f, 'grid')).toBe(0);
  expect(s.battery.soc_pct).toBeGreaterThanOrEqual(0);
  expect(s.battery.soc_pct).toBeLessThanOrEqual(100);
}

