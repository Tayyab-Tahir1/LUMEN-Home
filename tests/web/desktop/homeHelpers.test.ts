import { describe, expect, it } from 'vitest';
import type { DayTotals } from '../../../src/shared/contract';
import { FIXTURE_TS, mockSlow, mockSnapshot, tallinnAt } from '../../../src/shared/fixtures';
import { formatKwh } from '../../../src/shared/format';
import { batteryModeText, chargeWindows, dayTag, departureOptions } from '../../../src/web/components/drawers/words';
import { autonomyScale, autonomyText, hoursUntil, sunKeepsGoing } from '../../../src/web/desktop/lib/autonomyScale';
import { contribution, roundedPercents } from '../../../src/web/desktop/lib/contribution';
import { relativeTime } from '../../../src/web/desktop/lib/relativeTime';
import { stormUnderWay } from '../../../src/web/desktop/lib/storm';
import { todayEdges } from '../../../src/web/desktop/lib/todayFlows';
import { buildStrip, planBlocks } from '../../../src/web/desktop/home/dayStripData';
import { last24Compare } from '../../../src/web/desktop/home/moneyCompare';
import { nextActuals } from '../../../src/web/desktop/home/recorder';
import { flowSentence, headlineIsStale, nowLine } from '../../../src/web/desktop/home/nowLine';
import type { Decision } from '../../../src/shared/contract';

const OFF = 180;
const MIN = 60_000;
const HOUR = 60 * MIN;

describe('today contribution', () => {
  it('uses import for grid, battery out, V2H for the car and the rest for solar', () => {
    const t = mockSnapshot().today;
    const c = contribution(t);
    expect(c.kWh.grid).toBe(t.import_kWh);
    expect(c.kWh.battery).toBe(t.battOut_kWh);
    expect(c.kWh.ev).toBe(t.v2h_kWh);
    expect(c.kWh.pv).toBeCloseTo(t.home_kWh + t.ev_kWh - t.import_kWh - t.battOut_kWh - t.v2h_kWh, 6);
    expect(c.share.pv + c.share.battery + c.share.ev + c.share.grid).toBeCloseTo(1, 9);
  });

  it('clamps solar at zero when battery export makes the rest exceed use, and still sums to 100 %', () => {
    const t = { ...mockSnapshot().today, home_kWh: 5, ev_kWh: 0, import_kWh: 3, battOut_kWh: 4, v2h_kWh: 0 } satisfies DayTotals;
    const c = contribution(t);
    expect(c.kWh.pv).toBe(0);
    const p = roundedPercents(c.share, ['pv', 'battery', 'ev', 'grid'] as const);
    expect(p.pv + p.battery + p.ev + p.grid).toBe(100);
  });

  it('is all zeros before anything was used', () => {
    const t = { ...mockSnapshot().today, home_kWh: 0, ev_kWh: 0, import_kWh: 0, battOut_kWh: 0, v2h_kWh: 0 };
    const c = contribution(t);
    expect(c.total_kWh).toBe(0);
    expect(roundedPercents(c.share, ['pv', 'grid'] as const)).toEqual({ pv: 0, grid: 0 });
  });

  it('rounds shares so the labels add up to exactly 100', () => {
    expect(roundedPercents({ a: 1, b: 1, c: 1 }, ['a', 'b', 'c'] as const)).toEqual({ a: 34, b: 33, c: 33 });
  });
});

describe('today card money comparison (H1: rolling last 24 h, not the calendar day)', () => {
  it('is null while the engine has not seeded last24, so the card shows cost only', () => {
    const snap = mockSnapshot();
    expect(snap.last24).toBeUndefined();
    expect(last24Compare(snap)).toBeNull();
  });

  it('reads "Last 24 h" with the saving vs without Lumen when last24 is present', () => {
    const snap = { ...mockSnapshot(), last24: { from_ms: 0, cost: 1.2, baselineCost: 2.6, savings: 1.4, unserved_kWh: 0, baselineUnserved_kWh: 0 } };
    const c = last24Compare(snap);
    expect(c).not.toBeNull();
    expect(c!.label).toBe('Last 24 h');
    expect(c!.value).toBe('€1.20');
    expect(c!.note).toBe('saved €1.40 vs without Lumen');
    expect(c!.saved).toBe(true);
    expect(c!.note).not.toContain('Extra with Lumen');
  });

  it('never says "Extra with Lumen" when Lumen cost more over the last 24 h', () => {
    const snap = { ...mockSnapshot(), last24: { from_ms: 0, cost: 3.1, baselineCost: 2.6, savings: -0.5, unserved_kWh: 0, baselineUnserved_kWh: 0 } };
    const c = last24Compare(snap)!;
    expect(c.saved).toBe(false);
    expect(c.note).toBe('€0.50 more than without Lumen');
    expect(c.note).not.toContain('Extra with Lumen');
  });

  it('adds what Lumen kept on when the baseline would have gone dark', () => {
    const snap = { ...mockSnapshot(), last24: { from_ms: 0, cost: 1.2, baselineCost: 2.6, savings: 1.4, unserved_kWh: 0.1, baselineUnserved_kWh: 2.3 } };
    expect(last24Compare(snap)!.note).toBe(`saved €1.40 vs without Lumen · kept ${formatKwh(2.2)} on that would have gone dark`);
  });

  it('ignores an unserved gap that rounds to nothing', () => {
    const snap = { ...mockSnapshot(), last24: { from_ms: 0, cost: 1.2, baselineCost: 2.6, savings: 1.4, unserved_kWh: 0, baselineUnserved_kWh: 0.05 } };
    expect(last24Compare(snap)!.note).toBe('saved €1.40 vs without Lumen');
  });
});

describe('today per-edge energy', () => {
  it('balances every source and sink from the day totals', () => {
    const t = mockSnapshot().today;
    const e = todayEdges(t);
    expect(e['pv>grid']).toBeCloseTo(t.export_kWh, 6);
    expect(e['pv>home'] + e['battery>home'] + e['grid>home'] + e['ev>home']).toBeCloseTo(t.home_kWh, 6);
    expect(e['grid>home'] + e['grid>ev'] + e['grid>battery']).toBeCloseTo(t.import_kWh, 6);
  });
});

describe('decision relative time', () => {
  const now = FIXTURE_TS;
  it('reads naturally from seconds to days', () => {
    expect(relativeTime(now - 20_000, now, OFF)).toBe('just now');
    expect(relativeTime(now - 12 * MIN, now, OFF)).toBe('12 min ago');
    expect(relativeTime(now - 3 * HOUR, now, OFF)).toBe('3 h ago');
    expect(relativeTime(now - 21.5 * HOUR, now, OFF)).toBe('Yesterday 21:00');
    expect(relativeTime(now - 12 * 24 * HOUR, now, OFF)).toBe('11 Sep 18:30');
    expect(relativeTime(now + 25 * MIN, now, OFF)).toBe('in 25 min');
  });

  it('dates a card from before local midnight even when it is under an hour old (warm-up day cards)', () => {
    // 23:35 the previous local day, read at 00:20 the next local day: 45 min old, but already "yesterday".
    const yesterday2335 = tallinnAt(0, 23, 35);
    const today0020 = tallinnAt(1, 0, 20);
    expect(today0020 - yesterday2335).toBe(45 * MIN);
    expect(relativeTime(yesterday2335, today0020, OFF)).toBe('Yesterday 23:35');
  });
});

describe('storm badge/copy (grid.storm stays set through the window; a past eta means it is under way)', () => {
  it('is under way once its eta has passed, not before', () => {
    const now = FIXTURE_TS;
    expect(stormUnderWay(now - 1, now)).toBe(true);
    expect(stormUnderWay(now, now)).toBe(true);
    expect(stormUnderWay(now + 1, now)).toBe(false);
  });
});

describe('autonomy bar scaling', () => {
  it('snaps to a readable maximum that fits the longest level and the goal', () => {
    const s = autonomyScale([7.4, 14.2, 51.5], 13.6);
    expect(s.max_h).toBe(72);
    expect(s.fraction(36)).toBeCloseTo(0.5, 6);
    expect(s.fraction(500)).toBe(1);
    expect(s.ticks).toEqual([0, 24, 48, 72]);
  });
  it('zooms in for short durations and keeps the goal on the axis', () => {
    const s = autonomyScale([2, 3.5, 5], 9);
    expect(s.max_h).toBe(12);
    expect(s.fraction(9)).toBeCloseTo(0.75, 6);
    expect(autonomyScale([0, 0, 0], null).max_h).toBe(6);
  });
  it('writes the 72 h look-ahead as "3 d+" only when the goal is reached, never "72 h 0 min"', () => {
    expect(autonomyText(72, true)).toBe('3 d+');
    expect(sunKeepsGoing(72, true, 'sunrise')).toBe(true);
    expect(autonomyText(72, false)).toBe('3 d');
    expect(sunKeepsGoing(72, false, 'sunrise')).toBe(false);
    expect(autonomyText(62, true)).toBe('2 d 14 h');
    expect(autonomyText(31, true)).toBe('1 d 7 h');
  });

  it('never says "sun keeps it going" when the goal is not sunrise, even at the 72 h cap (e.g. snow fell back to the cap)', () => {
    expect(sunKeepsGoing(72, true, 'restore')).toBe(false);
    expect(sunKeepsGoing(72, true, 'max')).toBe(false);
    // The number still reads "3 d+" — only the sunrise narrative note is gated by the goal.
    expect(autonomyText(72, true)).toBe('3 d+');
  });
  it('measures hours until the goal', () => {
    expect(hoursUntil(null, 0)).toBeNull();
    expect(hoursUntil(3 * HOUR, 0)).toBe(3);
    expect(hoursUntil(0, HOUR)).toBe(0);
  });
});

describe('24 h strip', () => {
  const slow = mockSlow();
  it('merges plan steps into charge blocks', () => {
    const blocks = planBlocks(slow.plan, FIXTURE_TS, FIXTURE_TS + 24 * HOUR);
    expect(blocks.some((b) => b.kind === 'evCharge')).toBe(true);
    for (const b of blocks) expect(b.t1).toBeGreaterThan(b.t0);
  });
  it('starts at now without history and moves now right as history accumulates', () => {
    const empty = buildStrip(FIXTURE_TS, [], slow.forecast, slow.plan);
    expect(empty.start).toBe(FIXTURE_TS);
    expect(empty.end - empty.start).toBe(24 * HOUR);
    const past = [{ t: FIXTURE_TS - 8 * HOUR, pv: 0, load: 1 }, { t: FIXTURE_TS - 2 * HOUR, pv: 1, load: 1 }];
    expect(buildStrip(FIXTURE_TS, past, slow.forecast, slow.plan).start).toBe(FIXTURE_TS - 2 * HOUR);
    expect(empty.cheapBelow).toBeLessThanOrEqual(empty.peakAbove);
  });
  it('records one sample per 5 minutes and restarts after a jump back', () => {
    const snap = mockSnapshot();
    let st = nextActuals({ city: null, samples: [] }, snap);
    expect(st.samples).toHaveLength(1);
    expect(nextActuals(st, { ...snap, ts_ms: snap.ts_ms + MIN })).toBe(st);
    st = nextActuals(st, { ...snap, ts_ms: snap.ts_ms + 6 * MIN });
    expect(st.samples).toHaveLength(2);
    expect(nextActuals(st, { ...snap, ts_ms: snap.ts_ms - HOUR }).samples).toHaveLength(1);
  });
});

describe('battery drawer mode text (M1: a full idle battery is not "covering" anything)', () => {
  it('reads the plain mode text when charging, discharging or holding', () => {
    expect(batteryModeText('self', 1.2, 60, true)).toBe('Covering the house');
    expect(batteryModeText('charge', 0, 60, true)).toBe('Charging from the grid while it is cheap');
    expect(batteryModeText('hold', 0, 99.5, true)).toBe('Holding charge for later');
  });

  it('says "Full · ready for the evening" once self-mode is full and idle, grid-connected', () => {
    expect(batteryModeText('self', 0, 99.5, true)).toBe('Full · ready for the evening');
    expect(batteryModeText('self', -0.02, 100, true)).toBe('Full · ready for the evening');
  });

  it('says just "Full" in island mode', () => {
    expect(batteryModeText('self', 0, 100, false)).toBe('Full');
  });

  it('does not trigger below the full threshold or above the idle threshold', () => {
    expect(batteryModeText('self', 0, 98.9, true)).toBe('Covering the house');
    expect(batteryModeText('self', 0.3, 99.5, true)).toBe('Covering the house');
  });
});

describe('car drawer helpers', () => {
  it('lists upcoming charging windows from the plan', () => {
    const w = chargeWindows(mockSlow().plan, FIXTURE_TS);
    expect(w.length).toBeGreaterThan(0);
    expect(w[0]!.t1).toBeGreaterThan(w[0]!.t0);
  });
  it('offers 24-hour departure times and tags days', () => {
    const opts = departureOptions('07:45');
    expect(opts).toContain('07:45');
    expect(opts[0]).toBe('05:00');
    expect(departureOptions('12:10')).toContain('12:10');
    expect(dayTag(FIXTURE_TS + HOUR, FIXTURE_TS, OFF)).toBe('Today');
    expect(dayTag(FIXTURE_TS + 8 * HOUR, FIXTURE_TS, OFF)).toBe('Tomorrow');
  });
});

describe('hero "right now" line', () => {
  const snap = mockSnapshot();
  const outage: Decision = { id: 'd-out', ts_ms: FIXTURE_TS - HOUR, kind: 'outage', severity: 'alert', title: 'Grid is down since 17:52', text: '', impact: null, data: {} };
  const stale = { ...snap, headline: { text: outage.title, decisionId: outage.id } };

  it('drops an outage headline once the grid is back and describes the live flows instead', () => {
    expect(headlineIsStale(stale, [outage])).toBe(true);
    const line = nowLine(stale, [outage]);
    expect(line.fromDecision).toBe(false);
    expect(line.text).not.toContain('Grid is down');
  });

  it('keeps a live headline and one whose decision is no longer listed, but not one hours old', () => {
    const down = { ...stale, grid: { ...stale.grid, up: false } };
    expect(headlineIsStale(down, [outage])).toBe(false);
    expect(headlineIsStale(stale, [])).toBe(false);
    const plan: Decision = { ...outage, id: 'd-plan', kind: 'ev_schedule', severity: 'action', title: 'Car charging planned 01:30–03:30' };
    const planned = { ...snap, headline: { text: plan.title, decisionId: plan.id } };
    expect(headlineIsStale(planned, [plan])).toBe(false);
    expect(headlineIsStale({ ...planned, ts_ms: FIXTURE_TS + 4 * HOUR }, [plan])).toBe(true);
  });

  it('never says the car is powering the house unless it is plugged in and discharging', () => {
    const v2h: Decision = { ...outage, id: 'd-v2h', kind: 'ev_v2h', severity: 'action', title: 'The car will power the house 17:45–18:15', data: { later: 1 } };
    const head = { headline: { text: v2h.title, decisionId: v2h.id } };
    const away = { ...snap, ...head, ev: { ...snap.ev, mode: 'away' as const, plugged: false, kW: 0 } };
    expect(headlineIsStale(away, [v2h])).toBe(true);
    expect(nowLine(away, [v2h]).text).not.toMatch(/car/i);
    const idle = { ...away, ev: { ...away.ev, mode: 'v2h' as const, plugged: true, kW: 0 } };
    expect(headlineIsStale(idle, [v2h])).toBe(true);
    const powering = { ...idle, ev: { ...idle.ev, kW: -2.1 } };
    expect(headlineIsStale(powering, [v2h])).toBe(false);
  });

  it('drops a "charging from the grid" headline while the grid is not charging the battery', () => {
    const charge: Decision = { ...outage, id: 'd-gc', kind: 'grid_charge', severity: 'action', title: 'Charging the battery from the grid', data: { later: 0 } };
    const head = { ...snap, headline: { text: charge.title, decisionId: charge.id } };
    expect(headlineIsStale({ ...head, flows_kW: { ...snap.flows_kW, 'grid>battery': 0 } }, [charge])).toBe(true);
    expect(headlineIsStale({ ...head, flows_kW: { ...snap.flows_kW, 'grid>battery': 2.5 } }, [charge])).toBe(false);
    const planned = { ...charge, title: 'Battery charging planned 02:00–04:00', data: { later: 1 } };
    expect(headlineIsStale({ ...head, headline: { text: planned.title, decisionId: planned.id }, flows_kW: { ...snap.flows_kW, 'grid>battery': 0 } }, [planned])).toBe(false);
  });

  it('names the two largest solar uses, then falls back to battery, car and grid', () => {
    const f = { ...snap.flows_kW, 'pv>home': 0.2, 'pv>battery': 4.6, 'pv>ev': 0, 'pv>grid': 0.05 };
    expect(flowSentence(f)).toBe('Solar is charging the battery and running the house.');
    const night = Object.fromEntries(Object.keys(snap.flows_kW).map((k) => [k, 0])) as typeof snap.flows_kW;
    expect(flowSentence({ ...night, 'battery>home': 1.2 })).toBe('The battery is running the house.');
    expect(flowSentence(night)).toBe('The house is running on the grid.');
  });
});
