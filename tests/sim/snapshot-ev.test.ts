import { describe, expect, it } from 'vitest';
import { CITIES } from '../../src/sim/cities';
import { createEngine } from '../../src/sim/engine';
import { defaultSettings } from '../../src/sim/history';
import { nextDeparture, v2hFloorE } from '../../src/sim/evsched';
import { HOUR_MS, localToUtc } from '../../src/sim/time';

const tallinn = CITIES.tallinn;
const LONG = 30_000; // four `jumpTo` fast-forwards under a loaded test run can outrun the default 5 s timeout

describe('snapshot exposes the commute guard fields on ev (INT-C item 2)', () => {
  it('v2hFloorEffective_pct is v2hFloorE as a percentage of the pack, and lifts above the owner floor when a trip is near', () => {
    // Monday 20:00 in December: the owner's 10 % floor (7.7 kWh) is well below Tuesday's winter trip × 1.3 (≈ 12.9 kWh),
    // so the effective floor the snapshot reports must be the lifted (guarded) one, not the raw 10 %.
    const e = createEngine({ city: 'tallinn', dayType: 'winter', speed: 1, startLocalHour: 20, assert: true });
    expect(e.apply({ type: 'setEv', v2hFloor_pct: 10 }, 'desktop').ok).toBe(true);
    const snap = e.snapshot();
    const cap = tallinn.household.ev.cap_kWh;
    const settings = { ...defaultSettings('tallinn'), v2hFloor_pct: 10 };
    const expectedFloorE = v2hFloorE(settings, tallinn, snap.ts_ms);
    expect(snap.ev.v2hFloorEffective_pct).toBeCloseTo((100 * expectedFloorE) / cap, 6);
    expect(snap.ev.v2hFloorEffective_pct).toBeGreaterThan(snap.ev.v2hFloor_pct); // the guard lifted it above 10 %
  });

  it('v2hFloorEffective_pct equals the owner floor when the owner percentage already covers the next trip', () => {
    // The default 30 % floor (23.1 kWh) already covers the guarded trip, so nothing is lifted.
    const e = createEngine({ city: 'tallinn', dayType: 'winter', speed: 1, startLocalHour: 20, assert: true });
    const snap = e.snapshot();
    expect(snap.ev.v2hFloorEffective_pct).toBeCloseTo(snap.ev.v2hFloor_pct, 6);
  });

  it('nextTrip_km is the city’s weekday commute distance when the next departure starts within 24 h', () => {
    const e = createEngine({ city: 'tallinn', dayType: 'winter', speed: 1, startLocalHour: 20, assert: true });
    const snap = e.snapshot();
    // Monday 20:00 → Tuesday's 07:45 departure is well within 24 h.
    const dep = nextDeparture(tallinn, defaultSettings('tallinn').evDeparture_hhmm, snap.ts_ms);
    expect(dep - snap.ts_ms).toBeLessThanOrEqual(24 * HOUR_MS);
    expect(snap.ev.nextTrip_km).toBe(tallinn.ev.kmPerWeekday);
  });

  it('nextTrip_km is null on a weekend evening with no trip inside 24 h', () => {
    // Winter anchor is Monday 2025-12-15 20:00 (startLocalHour). Four `jumpTo(20)` calls each land on the very
    // next day's 20:00 (`nextLocal`), reaching Friday 2025-12-19 20:00 — the next departure is Monday, far beyond 24 h.
    const e = createEngine({ city: 'tallinn', dayType: 'winter', speed: 1, startLocalHour: 20, assert: true });
    for (let i = 0; i < 4; i++) expect(e.apply({ type: 'jumpTo', localHour: 20 }, 'console').ok).toBe(true);
    const snap = e.snapshot();
    expect(snap.ts_ms).toBe(localToUtc('2025-12-19', 20, 'tallinn'));
    const dep = nextDeparture(tallinn, defaultSettings('tallinn').evDeparture_hhmm, snap.ts_ms);
    expect(dep - snap.ts_ms).toBeGreaterThan(24 * HOUR_MS);
    expect(snap.ev.nextTrip_km).toBeNull();
  }, LONG);
});
