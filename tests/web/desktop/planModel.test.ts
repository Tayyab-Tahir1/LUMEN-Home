import { describe, expect, it } from 'vitest';
import { buildForecast, buildPlan, TALLINN_OFFSET_MIN } from '../../../src/shared/fixtureCurves';
import { FIXTURE_TS, fixtureSettings } from '../../../src/shared/fixtures';
import { boardModel, socAt } from '../../../src/web/desktop/plan/boardModel';
import {
  argMax,
  axisTicks,
  classifyPrices,
  dayBoundaries,
  evHiddenSteps,
  evLaneModes,
  localTimesOfDay,
  mergeSegments,
  niceScale,
  priceNote,
  priceWindows,
  savings,
  stepIndex,
  tickDecimals,
} from '../../../src/web/desktop/plan/planModel';

const MIN = 60_000;
const HOUR = 60 * MIN;
const OFF = TALLINN_OFFSET_MIN;
/** Wed 23 Sep 2026 18:00 local (UTC+3). */
const T0 = Date.UTC(2026, 8, 23, 15, 0);

describe('mergeSegments', () => {
  it('merges consecutive equal modes into time segments', () => {
    const segs = mergeSegments(['self', 'self', 'hold', 'charge', 'charge', 'charge'], T0, 30);
    expect(segs.map((s) => [s.mode, s.i0, s.i1])).toEqual([
      ['self', 0, 2],
      ['hold', 2, 3],
      ['charge', 3, 6],
    ]);
    expect(segs[0]?.start_ms).toBe(T0);
    expect(segs[0]?.end_ms).toBe(T0 + HOUR);
    expect(segs[2]?.end_ms).toBe(T0 + 3 * HOUR);
  });

  it('handles a single run and an empty list', () => {
    expect(mergeSegments(['away', 'away'], T0, 30)).toHaveLength(1);
    expect(mergeSegments([], T0, 30)).toEqual([]);
  });

  it('never loses a step: segment spans add up to the input length', () => {
    const modes = ['a', 'b', 'b', 'a', 'c', 'c', 'c', 'a'];
    const total = mergeSegments(modes, T0, 15).reduce((n, s) => n + (s.i1 - s.i0), 0);
    expect(total).toBe(modes.length);
  });
});

describe('cheap / peak thresholds', () => {
  it('tints the cheapest and dearest quarter of a continuous price curve', () => {
    const values = Array.from({ length: 100 }, (_, i) => i);
    const { bands } = classifyPrices(values);
    expect(bands.filter((b) => b === 'cheap')).toHaveLength(25);
    expect(bands.filter((b) => b === 'peak')).toHaveLength(25);
    expect(bands[0]).toBe('cheap');
    expect(bands[99]).toBe('peak');
    expect(bands[50]).toBe('mid');
  });

  it('marks the cheap night rate of a flat two-rate tariff but never paints the whole day as peak', () => {
    const day = Array<number>(16).fill(4.32);
    const night = Array<number>(8).fill(2.16);
    const { bands } = classifyPrices([...night, ...day]);
    expect(bands.slice(0, 8).every((b) => b === 'cheap')).toBe(true);
    expect(bands.slice(8).every((b) => b === 'mid')).toBe(true);
  });

  it('builds windows from hourly means so 15-min noise does not shred the tint', () => {
    // 8 h of 15-min prices: cheap for 2 h, noisy middle, dear for 2 h.
    const values = [
      ...Array<number>(8).fill(0.1),
      ...Array.from({ length: 16 }, (_, i) => (i % 2 === 0 ? 0.19 : 0.21)),
      ...Array<number>(8).fill(0.3),
    ];
    const w = priceWindows(values, T0, 15);
    expect(w.map((s) => s.mode)).toEqual(['cheap', 'peak']);
    expect(w[0]?.end_ms).toBe(T0 + 2 * HOUR);
    expect(w[1]?.start_ms).toBe(T0 + 6 * HOUR);
  });

  it('writes a plain footnote for the tooltip', () => {
    expect(priceNote('cheap', false)).toBe('One of the cheapest hours');
    expect(priceNote('peak', true)).toBe('One of the dearest hours, price not yet published');
    expect(priceNote('mid', true)).toBe('Price not yet published');
    expect(priceNote('mid', false)).toBeNull();
  });
});

describe('time axis', () => {
  it('ticks every 3 local hours and labels local midnight with the weekday', () => {
    const ticks = axisTicks(T0 - 30 * MIN, T0 + 36 * HOUR, OFF, 3);
    expect(ticks.slice(0, 4).map((t) => t.label)).toEqual(['18:00', '21:00', 'Thu', '03:00']);
    expect(ticks.find((t) => t.day)?.label).toBe('Thu');
    expect(ticks.filter((t) => t.day).map((t) => t.label)).toEqual(['Thu', 'Fri']);
  });

  it('finds local day boundaries strictly after the start', () => {
    const days = dayBoundaries(T0, T0 + 36 * HOUR, OFF);
    expect(days).toEqual([Date.UTC(2026, 8, 23, 21, 0), Date.UTC(2026, 8, 24, 21, 0)]);
    expect(dayBoundaries(Date.UTC(2026, 8, 23, 21, 0), Date.UTC(2026, 8, 24, 12, 0), OFF)).toEqual([]);
  });

  it('lists every local occurrence of a departure time within the window', () => {
    const deps = localTimesOfDay(T0, T0 + 36 * HOUR, OFF, '07:45');
    expect(deps).toEqual([Date.UTC(2026, 8, 24, 4, 45)]);
    expect(localTimesOfDay(T0, T0 + 48 * HOUR, OFF, '07:45')).toHaveLength(2);
    expect(localTimesOfDay(T0, T0 + HOUR, OFF, 'nope')).toEqual([]);
  });

  it('clamps step lookups to the series', () => {
    expect(stepIndex(T0 - HOUR, T0, 15, 144)).toBe(0);
    expect(stepIndex(T0 + 16 * MIN, T0, 15, 144)).toBe(1);
    expect(stepIndex(T0 + 99 * HOUR, T0, 15, 144)).toBe(143);
    expect(stepIndex(T0, T0, 15, 0)).toBe(-1);
  });
});

describe('scales and numbers', () => {
  it('keeps headroom and round ticks', () => {
    const kw = niceScale(0, 6.3, 3);
    expect(kw.ticks).toEqual([0, 2, 4, 6]);
    expect(kw.domain[1]).toBeGreaterThan(6.3);
    const price = niceScale(10.6, 27.9, 3);
    expect(price.ticks).toEqual([0, 10, 20, 30]);
    const negative = niceScale(-2, 8, 3);
    expect(negative.domain[0]).toBeLessThan(-2);
    expect(negative.ticks).toContain(0);
  });

  it('prints ticks with just enough decimals', () => {
    expect(tickDecimals([0, 2, 4])).toBe(0);
    expect(tickDecimals([0, 0.5, 1])).toBe(1);
    expect(tickDecimals([0, 0.25])).toBe(2);
  });

  it('finds the peak index above a floor', () => {
    expect(argMax([0, 3, 5, 5, 1])).toBe(2);
    expect(argMax([0, 0.01], 0.05)).toBe(-1);
  });

  it('computes savings and their share of the baseline', () => {
    expect(savings(3.16, 6.6).amount).toBeCloseTo(3.44);
    expect(savings(3.16, 6.6).share).toBeCloseTo(0.521, 3);
    expect(savings(8, 5).amount).toBeCloseTo(-3);
    expect(savings(-1, 0).share).toBeNull();
  });
});

describe('car lane', () => {
  it('hides car charge while away but keeps the value it leaves with', () => {
    expect(evHiddenSteps(['off', 'away', 'away', 'away', 'off'])).toEqual([false, false, true, true, false]);
    expect(evHiddenSteps(['away', 'away', 'off'])).toEqual([true, true, false]);
  });

  it('shows solar-only charging with no sun as plugged in and waiting', () => {
    const pv = [0, 0, 0, 0, 2, 2, 3, 3];
    const lane = evLaneModes(['solar', 'solar', 'solar', 'solar'], pv, { t0_ms: T0, step_min: 15 }, { t0_ms: T0, step_min: 30 });
    expect(lane).toEqual(['off', 'off', 'solar', 'solar']);
  });
});

describe('boardModel', () => {
  const settings = fixtureSettings();
  const fc = buildForecast(FIXTURE_TS);
  const plan = buildPlan(FIXTURE_TS, fc, settings);
  const model = boardModel(fc, plan, settings, OFF);

  it('spans the forecast horizon with 3-hourly ticks and two day boundaries', () => {
    expect(model.t1 - model.t0).toBe(36 * HOUR);
    expect(model.ticks.length).toBe(12);
    expect(model.days).toHaveLength(2);
  });

  it('covers every plan step with a lane segment', () => {
    const steps = (segs: ReadonlyArray<{ i0: number; i1: number }>): number => segs.reduce((n, s) => n + s.i1 - s.i0, 0);
    expect(steps(model.batt)).toBe(plan.battMode.length);
    expect(steps(model.ev)).toBe(plan.evMode.length);
  });

  it('interpolates SoC between plan steps and returns null inside the away gap', () => {
    const mid = plan.t0_ms + 15 * MIN;
    const a = plan.soc_pct[0] ?? 0;
    const b = plan.soc_pct[1] ?? 0;
    expect(socAt(model.batterySoc, mid)).toBeCloseTo((a + b) / 2);
    const k = plan.evMode.indexOf('away');
    expect(k).toBeGreaterThan(0);
    expect(socAt(model.carSoc, plan.t0_ms + (k + 2) * 30 * MIN)).toBeNull();
  });
});
