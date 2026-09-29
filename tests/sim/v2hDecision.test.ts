import { describe, expect, it } from 'vitest';
import { createEngine } from '../../src/sim/engine';

const LONG = 120_000;
const PRESENT = 'The car is powering the house';

describe('V2H decisions say when the car powers the house (S9 fix 4)', () => {
  it('a planned V2H window reads as future, so a car that is away never "is powering the house"', () => {
    const e = createEngine({ city: 'tallinn', dayType: 'winter', speed: 60, startLocalHour: 12 });
    e.apply({ type: 'setWeather', weather: 'snow' }, 'console');
    e.apply({ type: 'jumpTo', localHour: 12 }, 'console');
    const s = e.tick(250).snap;
    expect(s.ev.mode).toBe('away');
    expect(s.headline.text).not.toBe(PRESENT);
    const v2h = e.slowState().decisions.filter((d) => d.kind === 'ev_v2h' && !d.data.stayHome);
    expect(v2h.length).toBeGreaterThan(0);
    for (const d of v2h) {
      if (d.data.later === 1) expect(d.title).toMatch(/^The car will power the house \d{2}:\d{2}–\d{2}:\d{2}$/);
      else expect(d.title).toBe(PRESENT);
    }
  }, LONG);

  it('a planned grid-charge window reads as a plan too', () => {
    const e = createEngine({ city: 'tallinn', dayType: 'average', speed: 60, startLocalHour: 22 });
    e.apply({ type: 'setWeather', weather: 'overcast' }, 'console');
    e.apply({ type: 'jumpTo', localHour: 22 }, 'console');
    e.tick(250);
    const charges = e.slowState().decisions.filter((d) => d.kind === 'grid_charge' && !d.data.refill);
    expect(charges.length).toBeGreaterThan(0);
    expect(charges.some((d) => d.data.later === 1)).toBe(true);
    for (const d of charges) {
      if (d.data.later === 1) expect(d.title).toMatch(/^Battery charging planned \d{2}:\d{2}–\d{2}:\d{2}$/);
      else expect(d.title).toBe('Charging the battery from the grid');
    }
  }, LONG);
});
