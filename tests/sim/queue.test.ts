import { describe, expect, it } from 'vitest';
import type { SimSnapshot } from '../../src/shared/contract';
import { createEngine, type Engine } from '../../src/sim/engine';

const LONG = 120_000;
const HOUR_MS = 3_600_000;

function runUntil(e: Engine, until_ms: number, each: (s: SimSnapshot) => void): void {
  for (let i = 0; i < 10_000 && e.snapshot().ts_ms < until_ms; i++) each(e.tick(250).snap);
}

describe('Lviv published queue windows (H3)', () => {
  it('restoreGrid inside the 09–13 window keeps the grid up: no second outage, no extra event, no duplicate cards', () => {
    const e = createEngine({ city: 'lviv', dayType: 'winter', speed: 300, startLocalHour: 10, assert: true });
    e.tick(250);
    expect(e.snapshot().grid.up).toBe(false);
    const events0 = e.slowState().events.length;
    const outageCards = (): number => e.slowState().decisions.filter((d) => d.kind === 'outage').length;
    const cards0 = outageCards();
    expect(e.apply({ type: 'restoreGrid' }, 'console')).toEqual({ ok: true });
    for (let i = 0; i < 40; i++) {
      const s = e.tick(250).snap;
      expect(s.grid.up).toBe(true);
      expect(s.grid.outage).toBeNull();
    }
    expect(e.slowState().events.length).toBe(events0);
    expect(e.slowState().events.filter((x) => x.live)).toHaveLength(0);
    expect(outageCards()).toBe(cards0);
    expect(e.diagnostics().violations).toEqual([]);
  }, LONG);

  it('the evening window still starts on schedule after a manual restore in the morning', () => {
    const e = createEngine({ city: 'lviv', dayType: 'winter', speed: 3600, startLocalHour: 10 });
    e.tick(250);
    e.apply({ type: 'restoreGrid' }, 'console');
    let sawEvening = false;
    for (let i = 0; i < 48 && !sawEvening; i++) {
      const s = e.tick(250).snap;
      if (!s.grid.up && s.localHour >= 19 && s.localHour < 23) sawEvening = true;
    }
    expect(sawEvening).toBe(true);
  }, LONG);
});

describe('only a manual restore cancels a queue window (R1)', () => {
  /** Local hours at which the grid state changes over the next `hours`. */
  function gridChanges(e: Engine, hours: number): Array<{ at: number; up: boolean; cause: string | null }> {
    const out: Array<{ at: number; up: boolean; cause: string | null }> = [];
    let last = e.snapshot().grid.up;
    runUntil(e, e.snapshot().ts_ms + hours * HOUR_MS, (s) => {
      if (s.grid.up !== last) out.push({ at: s.localHour, up: s.grid.up, cause: s.grid.outage?.cause ?? null });
      last = s.grid.up;
    });
    return out;
  }

  it('Lviv 08:00 + a 1 h fault: the timed restore at 09:00 lands in the 09–13 window, so the grid stays down until 13:00', () => {
    const e = createEngine({ city: 'lviv', dayType: 'winter', speed: 300, startLocalHour: 8, assert: true });
    const created = e.snapshot().ts_ms; // the warm-up day before logged its own windows
    expect(e.apply({ type: 'startOutage', durationH: 1, at: 'now', cause: 'fault' }, 'console').ok).toBe(true);
    let down = 0;
    runUntil(e, e.snapshot().ts_ms + 4.5 * HOUR_MS, (s) => {
      if (s.localHour >= 9.1 && s.localHour < 12.9) {
        down += 1;
        expect(s.grid.up).toBe(false);
      }
    });
    expect(down).toBeGreaterThan(40);
    const back = gridChanges(e, 1);
    expect(e.snapshot().grid.up).toBe(true);
    expect(back.every((c) => c.up)).toBe(true);
    const labels = e.slowState().events.filter((x) => x.start_ms >= created).map((x) => x.cause);
    expect(labels).toEqual(['scheduled', 'fault']); // newest first
    expect(e.diagnostics().violations).toEqual([]);
  }, LONG);

  it('a 12 h outage from 08:00 does not cancel the evening window: the grid goes down again 20:00–23:00', () => {
    const e = createEngine({ city: 'lviv', dayType: 'winter', speed: 1800, startLocalHour: 8 });
    expect(e.apply({ type: 'startOutage', durationH: 12, at: 'now' }, 'console').ok).toBe(true);
    let evening = 0;
    let after = 0;
    runUntil(e, e.snapshot().ts_ms + 15.5 * HOUR_MS, (s) => {
      if (s.localHour >= 20.2 && s.localHour < 22.8) {
        evening += 1;
        expect(s.grid.up).toBe(false);
        expect(s.grid.outage?.cause).toBe('scheduled');
      }
      if (s.localHour >= 23.2) {
        after += 1;
        expect(s.grid.up).toBe(true);
      }
    });
    expect(evening).toBeGreaterThan(5);
    expect(after).toBeGreaterThan(0);
  }, LONG);

  it('a manual restoreGrid inside the window still cancels it (H3 stays)', () => {
    const e = createEngine({ city: 'lviv', dayType: 'winter', speed: 300, startLocalHour: 8 });
    expect(e.apply({ type: 'startOutage', durationH: 12, at: 'now' }, 'console').ok).toBe(true);
    runUntil(e, e.snapshot().ts_ms + 2 * HOUR_MS, () => undefined);
    expect(e.apply({ type: 'restoreGrid' }, 'console').ok).toBe(true);
    runUntil(e, e.snapshot().ts_ms + 2.5 * HOUR_MS, (s) => expect(s.grid.up).toBe(true));
  }, LONG);
});

describe('refilling the backup reserve after an outage (A1)', () => {
  it('Lviv winter: the 19–23 window drains the battery; it is back at the reserve, at the night rate, before 09:00', () => {
    const e = createEngine({ city: 'lviv', dayType: 'winter', speed: 300, startLocalHour: 17.5, assert: true });
    // Without V2H: islanded, a car at home would carry the house first and leave the battery at its reserve.
    expect(e.apply({ type: 'setEv', v2hEnabled: false }, 'desktop').ok).toBe(true);
    const reserve = e.snapshot().battery.reserve_pct;
    const created = e.snapshot().ts_ms; // the warm-up day before has its own window and refill card
    let afterWindow: number | null = null;
    let before9: SimSnapshot | null = null;
    runUntil(e, e.snapshot().ts_ms + 15.4 * HOUR_MS, (s) => {
      if (afterWindow === null && s.grid.up && s.localHour >= 23 && s.localHour < 23.5) afterWindow = s.battery.soc_pct;
      if (s.grid.up && s.localHour >= 8.5 && s.localHour < 9) before9 = s;
    });
    expect(afterWindow ?? 100).toBeLessThan(reserve);
    const last = before9 as SimSnapshot | null;
    expect(last?.battery.soc_pct ?? 0).toBeGreaterThanOrEqual(reserve - 0.5);
    const refills = e.slowState().decisions.filter((d) => d.title === 'Refilling the backup reserve' && d.ts_ms >= created);
    // Within 8 h of the grid returning at 23:00, i.e. before 07:00 (sooner than the 09:00 window), at the night rate.
    expect(refills).toHaveLength(1);
    expect(refills[0]?.text).toMatch(/to 40\s%.* at 2\.16\s₴\/kWh, the cheapest hours before 07:00\./);
    expect(e.diagnostics().violations).toEqual([]);
  }, LONG);

  for (const [city, hour] of [['tallinn', 18], ['helsinki', 19]] as const) {
    it(`${city}: after a manual evening outage the reserve is refilled within 8 h (grid energy only below the median price)`, () => {
      const e = createEngine({ city, dayType: 'average', speed: 300, startLocalHour: hour, assert: true });
      // A 50 % reserve so the shed house runs the battery below it during the night, not only by the morning; no V2H,
      // or the car at home would carry the house first.
      expect(e.apply({ type: 'setReserve', pct: 50 }, 'desktop').ok).toBe(true);
      expect(e.apply({ type: 'setEv', v2hEnabled: false }, 'desktop').ok).toBe(true);
      const reserve = e.snapshot().battery.reserve_pct;
      e.apply({ type: 'startOutage', durationH: null, at: 'now' }, 'console');
      // The grid comes back once the house has run the battery well below its reserve.
      for (let i = 0; i < 400 && e.snapshot().battery.soc_pct >= reserve - 8; i++) e.tick(250);
      const low = e.snapshot().battery.soc_pct;
      e.apply({ type: 'restoreGrid' }, 'console');
      const restored = e.snapshot().ts_ms;
      let reached: number | null = null;
      const prices: number[] = [];
      let paid = 0;
      let kWh = 0;
      runUntil(e, restored + 8 * HOUR_MS, (s) => {
        prices.push(s.price.import_perKWh);
        paid += s.flows_kW['grid>battery'] * s.price.import_perKWh;
        kWh += s.flows_kW['grid>battery'];
        if (reached === null && s.battery.soc_pct >= reserve - 0.5) reached = s.ts_ms;
      });
      expect(low).toBeLessThan(reserve);
      expect(reached).not.toBeNull();
      prices.sort((a, b) => a - b);
      const median = prices[Math.floor(prices.length / 2)] ?? 0;
      // Free morning sun may do the refill; energy bought from the grid must come from the cheaper half of the hours.
      if (kWh > 0) {
        expect(paid / kWh).toBeLessThan(median);
        expect(e.slowState().decisions.some((d) => d.title === 'Refilling the backup reserve')).toBe(true);
      }
      expect(e.diagnostics().violations).toEqual([]);
    }, LONG);
  }
});
