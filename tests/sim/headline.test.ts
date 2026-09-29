import { describe, expect, it } from 'vitest';
import type { SimSnapshot } from '../../src/shared/contract';
import { createState } from '../../src/sim/build';
import { addDecision } from '../../src/sim/decisions';
import { createEngine, type Engine } from '../../src/sim/engine';

const LONG = 120_000;

function headlineKind(e: Engine): string | undefined {
  const id = e.snapshot().headline.decisionId;
  return e.slowState().decisions.find((d) => d.id === id)?.kind;
}

function runWhile(e: Engine, cond: (s: SimSnapshot) => boolean): void {
  for (let i = 0; i < 2_000 && cond(e.snapshot()); i++) e.tick(250);
}

describe('headline: the card that ends an alert replaces it (A4)', () => {
  it('"Grid is back" replaces "Grid is down since …" after a restore', () => {
    const e = createEngine({ city: 'tallinn', dayType: 'average', speed: 300, startLocalHour: 18 });
    e.apply({ type: 'setReserve', pct: 90 }, 'desktop');
    e.apply({ type: 'setEv', v2hEnabled: false }, 'desktop'); // else the car carries the house first
    e.apply({ type: 'startOutage', durationH: null, at: 'now' }, 'console');
    runWhile(e, (s) => s.battery.soc_pct >= 85);
    expect(e.snapshot().headline.text).toMatch(/^Grid is down since/);
    e.apply({ type: 'restoreGrid' }, 'console');
    expect(e.slowState().decisions.some((d) => d.title === 'Refilling the backup reserve')).toBe(true);
    expect(e.snapshot().headline.text).toBe('Grid is back');
    // The re-plan's cards (e.g. refilling the reserve) come first, so "Grid is back" is also the newest card.
    expect(e.slowState().decisions[0]?.id).toBe(e.snapshot().headline.decisionId);
  }, LONG);

  it('a scheduled end of the outage clears it too', () => {
    const e = createEngine({ city: 'helsinki', dayType: 'winter', speed: 300, startLocalHour: 20 });
    e.apply({ type: 'startOutage', durationH: 1, at: 'now' }, 'console');
    e.tick(250);
    expect(headlineKind(e)).toBe('outage');
    runWhile(e, (s) => !s.grid.up);
    expect(['outage', 'shed']).not.toContain(headlineKind(e));
  }, LONG);

  it('"The storm has passed" replaces the storm warning once the window is over', () => {
    const e = createEngine({ city: 'tallinn', dayType: 'average', speed: 300, startLocalHour: 12 });
    e.apply({ type: 'stormWarning', etaH: 0.25, outageH: 0.5 }, 'console');
    expect(e.snapshot().headline.text).toMatch(/^Storm expected at/);
    runWhile(e, (s) => s.grid.storm !== null);
    expect(e.snapshot().headline.text).not.toMatch(/^Storm expected|^Grid is down/);
    expect(e.slowState().decisions.some((d) => d.title === 'The storm has passed')).toBe(true);
  }, LONG);

  // S2d follow-up: on the projector, "The storm has passed" showed up as the headline while the island badge was
  // still up — the outage had no ETA, so the grid stayed down well after the storm's own window ended.
  it('a storm window ending does not un-say "the grid is down": the headline stays until restoreGrid (S2d)', () => {
    const e = createEngine({ city: 'tallinn', dayType: 'winter', speed: 300, startLocalHour: 15 });
    e.apply({ type: 'stormWarning', etaH: 0.25, outageH: null }, 'console');
    const eta = e.snapshot().grid.storm?.eta_ms ?? 0;
    runWhile(e, (s) => s.ts_ms < eta);
    e.apply({ type: 'startOutage', durationH: null, at: 'now', cause: 'storm' }, 'console');
    e.tick(250);
    expect(e.snapshot().grid.up).toBe(false);
    expect(e.snapshot().headline.text).toMatch(/^Grid is down since/);
    runWhile(e, (s) => s.grid.storm !== null); // through to the end of the storm window; the outage has no ETA
    expect(e.snapshot().grid.up).toBe(false);
    expect(e.snapshot().headline.text).toMatch(/^Grid is down since/);
    // The storm-passed card is still posted to the feed — it just does not steal the headline.
    expect(e.slowState().decisions.some((d) => d.title === 'The storm has passed')).toBe(true);
    e.apply({ type: 'restoreGrid' }, 'console');
    expect(e.snapshot().headline.text).toBe('Grid is back');
  }, LONG);

  it('"Loads back on" replaces the outage and shedding cards; ordinary info cards never replace an alert', () => {
    const s = createState({ city: 'tallinn', dayType: 'winter', seed: 1, startLocalHour: 12, speed: 60, assert: false });
    addDecision(s, 'outage', 'alert', { start: '12:00', hours: 10, goalText: '' }, null);
    addDecision(s, 'shed', 'action', { list: 'Sauna', hours: 20, before: 10, goalText: '' }, null);
    addDecision(s, 'user', 'info', { title: 'Backup reserve 30 %', text: '' }, null);
    expect(s.headline.text).toBe('Loads switched off to stretch the backup');
    const back = addDecision(s, 'restore_loads', 'info', { list: 'All loads', reason: 'solar and battery can carry them again' }, null);
    expect(s.headline).toEqual({ text: 'Loads back on', decisionId: back.id });
    addDecision(s, 'curtail', 'info', { price: 0, start: '12:00', end: '13:00' }, null);
    expect(s.headline.decisionId).toBe(back.id);
  });
});

describe('outage labels (A6)', () => {
  it('a manual outage is a "Grid outage" (cause manual), live and after the restore; a storm stays a storm', () => {
    const e = createEngine({ city: 'tallinn', dayType: 'average', speed: 300, startLocalHour: 18 });
    e.apply({ type: 'startOutage', durationH: null, at: 'now' }, 'console');
    e.tick(250);
    const live = e.slowState().events.find((x) => x.live);
    expect(live).toMatchObject({ cause: 'manual', label: 'Grid outage' });
    expect(e.snapshot().grid.outage?.cause).toBe('manual');
    e.apply({ type: 'restoreGrid' }, 'console');
    expect(e.slowState().events.find((x) => x.id === live?.id)).toMatchObject({ cause: 'manual', label: 'Grid outage', live: false });
    e.apply({ type: 'startOutage', durationH: 1, at: 'now', cause: 'storm' }, 'console');
    expect(e.slowState().events.find((x) => x.live)?.label).toBe('Storm outage');
  }, LONG);
});

describe('outage events on the wire (M7)', () => {
  it('the live event is resent only when a rounded field changes (0.1 kWh, 1 %, minute)', () => {
    const e = createEngine({ city: 'tallinn', dayType: 'winter', speed: 60, startLocalHour: 20 });
    e.apply({ type: 'startOutage', durationH: null, at: 'now' }, 'console');
    e.tick(250);
    let sends = 0;
    const n = 80;
    for (let i = 0; i < n; i++) if (e.tick(250).changed.includes('events')) sends += 1;
    // 80 ticks of 15 s = 20 min: a resend per new minute or 0.1 kWh (≈ 30), not one per tick (80).
    expect(sends).toBeGreaterThanOrEqual(20);
    expect(sends).toBeLessThan(n / 2);
  }, LONG);

  it('the events list keeps the 100 newest', () => {
    const e = createEngine({ city: 'lviv', dayType: 'average', speed: 60, startLocalHour: 12 });
    for (let i = 0; i < 60; i++) {
      e.apply({ type: 'startOutage', durationH: null, at: 'now' }, 'console');
      e.tick(250);
      e.apply({ type: 'restoreGrid' }, 'console');
    }
    const events = e.slowState().events;
    expect(events).toHaveLength(100);
    for (let i = 1; i < events.length; i++) expect(events[i - 1]?.start_ms ?? 0).toBeGreaterThanOrEqual(events[i]?.start_ms ?? 0);
  }, LONG);
});
