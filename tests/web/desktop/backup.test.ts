import { describe, expect, it } from 'vitest';
import type { Autonomy, OutageEvent } from '../../../src/shared/contract';
import { mockSnapshot, tallinnAt, TALLINN_OFFSET_MIN } from '../../../src/shared/fixtures';
import { fixtureEvents } from '../../../src/shared/fixtureHistory';
import { carAvailableKwh, carBackupState, carNote, commuteFloor, kmOfRange } from '../../../src/web/desktop/backup/car';
import { goalDescription, goalLine, goalMarker } from '../../../src/web/desktop/backup/goals';
import {
  causeLabel,
  counterfactualText,
  defaultEventId,
  eventClock,
  eventDate,
  eventSpan,
  historySummary,
  markHeight,
  monthTicks,
  outageTitle,
  prettifyId,
  shedSummary,
  timelineWindow,
  withoutLumenCell,
} from '../../../src/web/desktop/backup/history';
import { joinNames, levelDetail, levelLabel, SHED_LEVELS } from '../../../src/web/desktop/backup/levels';
import { overrideOf, overrideToast } from '../../../src/web/desktop/backup/overrides';
import { buildScenarios, pickedScenario } from '../../../src/web/desktop/backup/scenarios';

const NB = ' ';
const HOUR = 3_600_000;
const TZ = 'Europe/Tallinn';
const now = tallinnAt(0, 18, 30);

function event(over: Partial<OutageEvent> = {}): OutageEvent {
  return {
    id: 'e1', start_ms: now - 10 * HOUR, end_ms: now - 8 * HOUR, duration_h: 2, cause: 'storm', label: 'Storm outage',
    fromBattery_kWh: 5, fromEv_kWh: 0, fromPv_kWh: 0, shed: [], unserved_kWh: 0, minSoc_pct: 40,
    baselineUnserved_kWh: 0, live: false, ...over,
  };
}

describe('shedding levels', () => {
  it('names every level in plain words', () => {
    expect(SHED_LEVELS.map(levelLabel)).toEqual([
      'Everything on', 'Flexible jobs wait', 'Comfort loads off', 'Essentials in eco mode', 'Heat pump turned down', 'Critical loads only',
    ]);
  });

  it('joins names the way people write lists', () => {
    expect(joinNames([])).toBe('');
    expect(joinNames(['Sauna'])).toBe('Sauna');
    expect(joinNames(['Sauna', 'TV'])).toBe('Sauna and TV');
    expect(joinNames(['A', 'B', 'C'])).toBe('A, B and C');
    expect(joinNames(['A', 'B', 'C', 'D', 'E'])).toBe('A, B, C and 2 more');
  });

  it("explains levels with the home's own appliances", () => {
    const apps = mockSnapshot().appliances;
    expect(levelDetail(1, apps)).toBe('Hot water, Dishwasher, Washing machine and 1 more wait until the grid is back.');
    expect(levelDetail(1, apps.filter((x) => x.id === 'dishwasher'))).toBe('Dishwasher waits until the grid is back.');
    expect(levelDetail(2, apps)).toBe('TV & media, Sauna and car charging switch off.');
    expect(levelDetail(3, apps)).toContain('Heating runs 2');
    expect(levelDetail(4, apps)).toBe(`The heat pump holds the house at 16${NB}°C. One cooking slot at a time.`);
    expect(levelDetail(5, apps)).toBe(`Only Fridge and Router & alarm stay on. The heat pump only guards against frost, 10${NB}°C.`);
  });

  it('drops heat-pump wording in homes without one', () => {
    const apps = mockSnapshot().appliances.filter((a) => a.id !== 'space_heat');
    expect(levelDetail(3, apps)).toBe(`Hot water only from solar, lights at 60${NB}%.`);
    expect(levelDetail(4, apps)).toBe('One cooking slot at a time.');
    expect(levelDetail(5, apps)).toBe('Only Fridge and Router & alarm stay on.');
  });
});

describe('backup goal copy', () => {
  const sunrise = tallinnAt(1, 8, 6);

  it('says the tile reaches sunrise with the time', () => {
    expect(goalLine('sunrise', sunrise, true, 20, now, TALLINN_OFFSET_MIN)).toEqual({ reached: true, text: 'Lasts until solar takes over, 08:06' });
  });

  it('says by how much a tile falls short', () => {
    const line = goalLine('sunrise', sunrise, false, 7.4, now, TALLINN_OFFSET_MIN);
    expect(line?.reached).toBe(false);
    expect(line?.text).toBe('Runs out 6 h 12 min before solar takes over');
  });

  it("names the grid's restore time for the restore goal", () => {
    const eta = tallinnAt(0, 22, 40);
    expect(goalLine('restore', eta, true, 9, now, TALLINN_OFFSET_MIN)?.text).toBe('Lasts until the grid is back, 22:40');
  });

  it('has no goal line or marker for "as long as possible"', () => {
    expect(goalLine('max', now + 72 * HOUR, false, 30, now, TALLINN_OFFSET_MIN)).toBeNull();
    expect(goalMarker('max', now + 72 * HOUR, now, TALLINN_OFFSET_MIN)).toBeNull();
  });

  it('adds the weekday when the goal is more than a day away', () => {
    expect(goalMarker('sunrise', tallinnAt(2, 8, 30), now, TALLINN_OFFSET_MIN)).toEqual({ name: 'Solar takes over', at: 'Fri 08:30' });
  });

  it('explains the selected goal, including the missing restore time', () => {
    expect(goalDescription('sunrise', 'sunrise', sunrise, now, TALLINN_OFFSET_MIN)).toContain('until solar can carry it again, around 08:06');
    expect(goalDescription('restore', 'sunrise', sunrise, now, TALLINN_OFFSET_MIN)).toBe(
      'No restore time is announced yet, so Lumen aims for sunrise until the grid operator gives one.',
    );
    expect(goalDescription('restore', 'restore', tallinnAt(0, 22, 40), now, TALLINN_OFFSET_MIN)).toContain('restore time, 22:40');
    expect(goalDescription('max', 'max', null, now, TALLINN_OFFSET_MIN)).toContain('as long as possible');
  });
});

describe('car as backup', () => {
  it('turns the floor into kilometres of range, rounded to 5 km', () => {
    expect(kmOfRange(30, 77, 0.17)).toBe(135); // 23.1 kWh / 0.17 = 135.9 km
    expect(kmOfRange(90, 77, 0.17)).toBe(410);
    expect(kmOfRange(10, 77, 0)).toBe(0);
    expect(kmOfRange(-5, 77, 0.17)).toBe(0);
  });

  it('knows how much the house may draw above the floor', () => {
    expect(carAvailableKwh(62, 30, 77)).toBeCloseTo(24.64, 2);
    expect(carAvailableKwh(20, 30, 77)).toBe(0);
  });

  it("mirrors the engine's rule for counting the car", () => {
    const ev = mockSnapshot().ev;
    expect(carBackupState(ev)).toBe('ready');
    expect(carBackupState({ ...ev, v2hEnabled: false })).toBe('off');
    expect(carBackupState({ ...ev, plugged: false })).toBe('away');
    expect(carBackupState({ ...ev, soc_pct: 30.5 })).toBe('atFloor');
    expect(carNote('ready', 30)).toBeNull();
    expect(carNote('atFloor', 30)).toBe(`The car is at its 30${NB}% floor.`);
  });

  // INT-C item 3: the commute line under "Never below" — km the effective floor itself keeps, tomorrow's trip
  // distance, and whether the commute guard lifted the floor above the owner's slider setting.
  describe('commuteFloor (the commute line under "Never below")', () => {
    it('is not guarded when the effective floor equals the owner floor, and passes the trip distance through', () => {
      const snap = mockSnapshot(); // September (non-winter): ev.v2hFloorEffective_pct 30 === v2hFloor_pct 30, nextTrip_km 45
      const c = commuteFloor(snap, 77, 0.17);
      expect(c.effectivePct).toBe(30);
      expect(c.guarded).toBe(false);
      expect(c.km).toBe(kmOfRange(30, 77, 0.17));
      expect(c.tripKm).toBe(45);
    });

    it('is guarded when the commute guard lifted the effective floor above the owner’s slider setting', () => {
      const snap = { ...mockSnapshot(), ev: { ...mockSnapshot().ev, v2hFloor_pct: 30, v2hFloorEffective_pct: 40 } };
      const c = commuteFloor(snap, 77, 0.17);
      expect(c.guarded).toBe(true);
      expect(c.effectivePct).toBe(40);
      expect(c.km).toBe(kmOfRange(40, 77, 0.17));
    });

    it('derates km/kWh by the winter margin (1.3×) when the snapshot’s local month is winter', () => {
      const winterTs = Date.UTC(2026, 11, 15, 12, 0); // 15 Dec, well clear of any month boundary
      const snap = { ...mockSnapshot(), ts_ms: winterTs, ev: { ...mockSnapshot().ev, v2hFloorEffective_pct: 40 } };
      const c = commuteFloor(snap, 77, 0.17);
      expect(c.km).toBe(kmOfRange(40, 77, 0.17 * 1.3));
      expect(c.km).toBeLessThan(kmOfRange(40, 77, 0.17)); // less range than the nominal (non-winter) figure
    });

    it('passes a null trip through unchanged (weekend, no drive within 24 h)', () => {
      const snap = { ...mockSnapshot(), ev: { ...mockSnapshot().ev, nextTrip_km: null } };
      expect(commuteFloor(snap, 77, 0.17).tripKm).toBeNull();
    });
  });
});

describe('autonomy scenarios', () => {
  const a: Autonomy = mockSnapshot().autonomy;

  it('lists as-is, shedding and car with what each step adds', () => {
    const s = buildScenarios(a, 'ready', 30);
    expect(s.map((x) => x.key)).toEqual(['asIs', 'shed', 'car']);
    expect(s[0]?.gain_h).toBeNull();
    expect(s[1]?.gain_h).toBeCloseTo(a.shed_h - a.asIs_h, 6);
    expect(s[2]?.gain_h).toBeCloseTo(a.shedEv_h - a.shed_h, 6);
    expect(s[2]?.blurb).toBe(`Smart shedding plus the car, down to 30${NB}%.`);
  });

  it("picks the car when it can help, else smart shedding", () => {
    expect(pickedScenario('ready')).toBe('car');
    expect(pickedScenario('away')).toBe('shed');
    expect(buildScenarios(a, 'away', 30)[2]?.blurb).toBe('The car is away. It joins when plugged in.');
  });

  it('flags numbers at the 72 h look-ahead only when the goal is reached', () => {
    const s = buildScenarios({ ...a, shedEv_h: 72, reaches: [a.reaches[0], a.reaches[1], true] }, 'ready', 30);
    expect(s[2]?.capped).toBe(true);
    expect(s[1]?.capped).toBe(false);
    expect(buildScenarios({ ...a, shedEv_h: 72, reaches: [false, false, false] }, 'ready', 30)[2]?.capped).toBe(false);
  });
});

describe('outage history', () => {
  it('labels every cause', () => {
    expect(causeLabel('storm')).toBe('Storm');
    expect(causeLabel('scheduled')).toBe('Scheduled outage');
    expect(causeLabel('emergency')).toBe('Emergency cut');
    expect(causeLabel('fault')).toBe('Line fault');
    expect(causeLabel('maintenance')).toBe('Planned works');
    expect(causeLabel('system')).toBe('Grid event');
    expect(causeLabel('manual')).toBe('Unplanned');
  });

  it('titles a console-started outage "Grid outage" even if the engine sent a stale/scripted label (M5)', () => {
    expect(outageTitle(event({ cause: 'manual', label: 'Storm outage' }))).toBe('Grid outage');
    expect(outageTitle(event({ cause: 'manual', label: 'Grid outage' }))).toBe('Grid outage');
    expect(outageTitle(event({ cause: 'storm', label: 'Storm outage' }))).toBe('Storm outage');
    expect(outageTitle(event({ cause: 'fault', label: 'Local grid fault' }))).toBe('Local grid fault');
  });

  it('writes the counterfactual headline', () => {
    expect(counterfactualText(event({ baselineUnserved_kWh: 14.8 }))).toBe(
      `Without Lumen, 14.8${NB}kWh of your home's needs would have gone unserved`,
    );
    expect(counterfactualText(event())).toBe('Without Lumen: the same outcome — the battery alone covered it.');
    expect(counterfactualText(event({ baselineUnserved_kWh: 0.01 }))).toBe('Without Lumen: the same outcome — the battery alone covered it.');
    expect(counterfactualText(event({ live: true }))).toContain('So far');
    expect(withoutLumenCell(event({ baselineUnserved_kWh: 14.8 }))).toBe(`14.8${NB}kWh unserved`);
    expect(withoutLumenCell(event())).toBe('Same outcome');
  });

  it('names what was switched off, compactly', () => {
    const names = new Map([['sauna', 'Sauna'], ['tv', 'TV & media'], ['dishwasher', 'Dishwasher']]);
    expect(shedSummary([], names)).toBe('Nothing');
    expect(shedSummary(['sauna'], names)).toBe('Sauna');
    expect(shedSummary(['sauna', 'tv', 'dishwasher', 'washer_dryer'], names)).toBe('Sauna, TV & media +2');
    expect(prettifyId('washer_dryer')).toBe('Washer dryer');
  });

  it('selects the live outage first, then the one where Lumen mattered most', () => {
    const events = fixtureEvents();
    expect(defaultEventId(events)).toBe('o-2026-01-18');
    expect(defaultEventId([event({ id: 'live', live: true, end_ms: null }), ...events])).toBe('live');
    expect(defaultEventId([event({ id: 'a' }), event({ id: 'b' })])).toBe('a');
    expect(defaultEventId([])).toBeNull();
  });

  it('adds up the history', () => {
    const s = historySummary(fixtureEvents());
    expect(s.count).toBe(6);
    expect(s.hours).toBeCloseTo(15.1, 6);
    expect(s.baselineUnserved_kWh).toBeCloseTo(14.8, 6);
  });

  it('prints dates in the household time zone across DST', () => {
    const winter = Date.UTC(2026, 0, 18, 19, 40); // 21:40 EET
    const summer = Date.UTC(2026, 8, 11, 11, 2); // 14:02 EEST
    expect(eventDate(winter, TZ)).toBe('18 Jan 2026');
    expect(eventClock(winter, TZ)).toBe('21:40');
    expect(eventDate(summer, TZ)).toBe('11 Sep 2026');
    expect(eventClock(summer, TZ)).toBe('14:02');
    expect(eventSpan({ start_ms: winter, end_ms: winter + 7.1 * HOUR }, TZ)).toBe('21:40 – 04:46');
    expect(eventSpan({ start_ms: winter, end_ms: null }, TZ)).toBe('21:40 – now');
  });

  it('spans 24 months plus the current one, with a tick per month', () => {
    const win = timelineWindow(now, TALLINN_OFFSET_MIN);
    const ticks = monthTicks(win.from_ms, win.to_ms, TALLINN_OFFSET_MIN);
    expect(ticks).toHaveLength(26);
    expect(ticks[0]).toMatchObject({ year: 2024, month: 9 });
    expect(ticks[ticks.length - 1]).toMatchObject({ year: 2026, month: 10 });
  });

  it('scales mark height with duration and keeps short faults visible', () => {
    expect(markHeight(0.3, 7, 7, 56)).toBeGreaterThan(7);
    expect(markHeight(7, 7, 7, 56)).toBe(56);
    expect(markHeight(0, 7, 7, 56)).toBe(7);
    expect(markHeight(12, 7, 7, 56)).toBe(56);
  });
});

describe('appliance overrides', () => {
  it('defaults to auto and toasts in plain words', () => {
    expect(overrideOf({}, 'sauna')).toBe('auto');
    expect(overrideOf({ sauna: 'protect' }, 'sauna')).toBe('protect');
    expect(overrideToast('Sauna', 'protect')).toBe('Sauna: stays on through outages');
  });
});
