import { describe, expect, it } from 'vitest';
import type { CityId, DayType } from '../../src/shared/contract';
import { createEngine } from '../../src/sim/engine';

const LONG = 60_000;
const BAD = /NaN|undefined|Infinity|null|\[object/;

describe('decisions: explained in the Lumen voice with local money', () => {
  const cases: Array<[CityId, DayType, string]> = [
    ['tallinn', 'winter', '€'], ['helsinki', 'summer', '€'], ['valencia', 'summer', '€'], ['lviv', 'winter', '₴'],
  ];
  for (const [city, dayType, symbol] of cases) {
    it(`${city} ${dayType}: clean, deduplicated, ≤ 50, newest first`, () => {
      const e = createEngine({ city, dayType, speed: 3600, startLocalHour: 12 });
      e.apply({ type: 'priceSpike', mult: 3, startsInH: 2, durationH: 2 }, 'console');
      for (let i = 0; i < 96; i++) e.tick(250);
      e.apply({ type: 'startOutage', durationH: 4, at: 'now' }, 'console');
      for (let i = 0; i < 20; i++) e.tick(250);
      const ds = e.slowState().decisions;
      expect(ds.length).toBeGreaterThan(3);
      expect(ds.length).toBeLessThanOrEqual(50);
      const ids = new Set(ds.map((d) => d.id));
      expect(ids.size).toBe(ds.length);
      for (let i = 1; i < ds.length; i++) expect(ds[i]?.ts_ms).toBeLessThanOrEqual(ds[i - 1]?.ts_ms ?? Infinity);
      const kinds = new Set(ds.map((d) => d.kind));
      for (const k of ['spike', 'outage', 'grid_restored'] as const) expect(kinds.has(k)).toBe(true);
      for (const d of ds) {
        expect(d.title.length).toBeGreaterThan(3);
        expect(`${d.title} ${d.text}`).not.toMatch(BAD);
        if (/[€₴]/.test(d.text)) expect(d.text).toContain(symbol);
        if (d.kind === 'ev_schedule') expect(d.text).not.toMatch(/Saves [€₴]0\.00/);
      }
      const titles = ds.filter((d) => d.kind === 'grid_charge' || d.kind === 'ev_schedule').map((d) => `${d.kind}|${d.title}|${d.ts_ms}`);
      expect(new Set(titles).size).toBe(titles.length);
      expect(e.snapshot().headline.text.length).toBeGreaterThan(0);
    }, LONG);
  }
});
