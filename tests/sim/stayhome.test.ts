import { describe, expect, it } from 'vitest';
import type { SimSnapshot } from '../../src/shared/contract';
import { CITIES } from '../../src/sim/cities';
import { createEngine, type Engine } from '../../src/sim/engine';
import { islandRoute, pluggedSched, schedAt } from '../../src/sim/evsched';
import { defaultSettings } from '../../src/sim/history';
import { H_STEP_MS } from '../../src/sim/horizon';
import { localToUtc } from '../../src/sim/time';

const LONG = 120_000;

/** Tick until the local clock passes `hour` (wrapping past midnight at most once). */
function runPast(e: Engine, hour: number): SimSnapshot {
  let snap = e.snapshot();
  const startHour = snap.localHour;
  let wrapped = false;
  for (let i = 0; i < 4_000; i++) {
    const prev = snap.localHour;
    snap = e.tick(250).snap;
    if (snap.localHour < prev) wrapped = true;
    if ((wrapped || startHour < hour) && snap.localHour >= hour) break;
  }
  return snap;
}

describe('owner choice: keep the car home during an outage (item 6)', () => {
  it('defaults off; setEv validates and stores it', () => {
    expect(defaultSettings('tallinn').evStayHomeInOutage).toBe(false);
    const e = createEngine({ city: 'tallinn', dayType: 'winter', speed: 60, startLocalHour: 20 });
    expect(e.slowState().settings.evStayHomeInOutage).toBe(false);
    expect(e.apply({ type: 'setEv', stayHomeInOutage: 'yes' } as never, 'desktop')).toMatchObject({ ok: false, code: 'invalid' });
    expect(e.apply({ type: 'setEv', stayHomeInOutage: true }, 'mobile').ok).toBe(true);
    expect(e.slowState().settings.evStayHomeInOutage).toBe(true);
    expect(e.slowState().decisions[0]?.text).toMatch(/stays home during an outage/);
  }, LONG);

  it('the forecast: with the setting on the car skips departures (an away car still comes home first)', () => {
    const cfg = CITIES.tallinn;
    const on = { ...defaultSettings('tallinn'), evStayHomeInOutage: true };
    const mon20 = localToUtc('2025-12-15', 20, 'tallinn');
    const home = islandRoute(cfg, on, pluggedSched(cfg, '07:45', mon20), mon20, 864, H_STEP_MS);
    expect(home.plugged.every((p) => p === 1)).toBe(true);
    expect(home.trip.every((x) => x === 0)).toBe(true);
    const mon16 = localToUtc('2025-12-15', 16, 'tallinn');
    const away = islandRoute(cfg, on, schedAt(cfg, '07:45', mon16), mon16, 864, H_STEP_MS);
    const back = Math.round((localToUtc('2025-12-15', 17.75, 'tallinn') - mon16) / H_STEP_MS);
    expect(away.plugged[back - 1]).toBe(0);
    expect(Array.from(away.plugged.slice(back)).every((p) => p === 1)).toBe(true);
  });

  it('live: with the setting on the car stays through 07:45 in an outage and keeps powering the house; the forecast agrees', () => {
    const off = createEngine({ city: 'tallinn', dayType: 'winter', speed: 1800, startLocalHour: 20 });
    const on = createEngine({ city: 'tallinn', dayType: 'winter', speed: 1800, startLocalHour: 20 });
    expect(on.apply({ type: 'setEv', stayHomeInOutage: true }, 'desktop').ok).toBe(true);
    for (const e of [off, on]) expect(e.apply({ type: 'startOutage', durationH: null, at: 'now' }, 'console').ok).toBe(true);
    expect(on.snapshot().autonomy.shedEv_h).toBeGreaterThanOrEqual(off.snapshot().autonomy.shedEv_h);
    const a = runPast(off, 8);
    const b = runPast(on, 8);
    expect(a.grid.up).toBe(false);
    expect(b.grid.up).toBe(false);
    expect(a.ev.plugged).toBe(false);
    expect(b.ev.plugged).toBe(true);
    const card = on.slowState().decisions.find((d) => d.title === 'The car stays home');
    expect(card?.text).toMatch(/skips its 07:45 trip/);
  }, LONG);

  it('with the grid up the routine is untouched, and after the outage the car drives again', () => {
    const e = createEngine({ city: 'tallinn', dayType: 'winter', speed: 1800, startLocalHour: 20 });
    expect(e.apply({ type: 'setEv', stayHomeInOutage: true }, 'desktop').ok).toBe(true);
    expect(runPast(e, 8).ev.plugged).toBe(false); // no outage: it commutes
    expect(e.apply({ type: 'startOutage', durationH: 12, at: 'night' }, 'console').ok).toBe(true); // 20:00 → 08:00
    const next = runPast(e, 8.5);
    expect(next.ev.plugged).toBe(true); // stayed home at 07:45 while the grid was down
    expect(next.grid.up).toBe(true);
    const departs = runPast(e, 8).ev.plugged; // the next morning, grid up: routine again
    expect(departs).toBe(false);
  }, LONG);
});
