import { describe, expect, it } from 'vitest';
import {
  formatDuration,
  formatKw,
  formatKwh,
  formatMoney,
  formatPercent,
  formatPrice,
  gridVerb,
  localClock,
  localDate,
  localParts,
} from '../../src/shared/format';

const NB = ' ';

describe('formatKw', () => {
  it('always shows one decimal', () => {
    expect(formatKw(3.44)).toBe(`3.4${NB}kW`);
    expect(formatKw(0)).toBe(`0.0${NB}kW`);
    expect(formatKw(12)).toBe(`12.0${NB}kW`);
  });
  it('signs values when asked and never prints negative zero', () => {
    expect(formatKw(2.4, { signed: true })).toBe(`+2.4${NB}kW`);
    expect(formatKw(-1.8, { signed: true })).toBe(`−1.8${NB}kW`);
    expect(formatKw(-0.01, { signed: true })).toBe(`0.0${NB}kW`);
    expect(formatKw(-0.01)).toBe(`0.0${NB}kW`);
  });
  it('can omit the unit for split number/unit rendering', () => {
    expect(formatKw(3.44, { unit: false })).toBe('3.4');
  });
});

describe('formatKwh', () => {
  it('uses one decimal below 100 and none above, grouping thousands', () => {
    expect(formatKwh(8.26)).toBe(`8.3${NB}kWh`);
    expect(formatKwh(254.4)).toBe(`254${NB}kWh`);
    expect(formatKwh(9550)).toBe(`9,550${NB}kWh`);
  });
});

describe('formatMoney', () => {
  it('formats euros with two decimals and a leading symbol', () => {
    expect(formatMoney(12.4, 'EUR')).toBe('€12.40');
    expect(formatMoney(-3.1, 'EUR')).toBe('−€3.10');
    expect(formatMoney(1240.5, 'EUR')).toBe('€1,240.50');
  });
  it('formats hryvnia as whole units', () => {
    expect(formatMoney(312.4, 'UAH')).toBe('₴312');
    expect(formatMoney(1312, 'UAH')).toBe('₴1,312');
  });
  it('honours explicit decimals and signed output', () => {
    expect(formatMoney(2.4, 'EUR', { decimals: 0 })).toBe('€2');
    expect(formatMoney(2.4, 'EUR', { signed: true })).toBe('+€2.40');
  });
});

describe('formatPrice', () => {
  it('shows euro prices in cents per kWh and hryvnia per kWh', () => {
    expect(formatPrice(0.0312, 'EUR')).toBe(`3.1${NB}c/kWh`);
    expect(formatPrice(4.32, 'UAH')).toBe(`4.32${NB}₴/kWh`);
  });
});

describe('formatPercent', () => {
  it('rounds to whole percent by default', () => {
    expect(formatPercent(55.4)).toBe(`55${NB}%`);
    expect(formatPercent(41.06, 1)).toBe(`41.1${NB}%`);
  });
});

describe('formatDuration', () => {
  it('formats sub-hour values in minutes', () => {
    expect(formatDuration(0.75)).toBe('45 min');
    expect(formatDuration(0)).toBe('0 min');
  });
  it('formats hours with minutes', () => {
    expect(formatDuration(14 + 20 / 60)).toBe('14 h 20 min');
    expect(formatDuration(9)).toBe('9 h');
  });
  it('formats days with hours and drops minutes', () => {
    expect(formatDuration(38.4)).toBe('1 d 14 h');
    expect(formatDuration(72)).toBe('3 d');
    expect(formatDuration(78.2)).toBe('3 d 6 h');
  });
  it('never shows 60 min after rounding', () => {
    expect(formatDuration(1.9999)).toBe('2 h');
  });
});

describe('local time helpers', () => {
  // Wed 2026-09-23 18:30 EEST (UTC+3) = 15:30 UTC
  const ts = Date.UTC(2026, 8, 23, 15, 30, 5);
  it('builds a 24-hour clock from ts + offset', () => {
    expect(localClock(ts, 180)).toBe('18:30');
    expect(localClock(ts, 180, { seconds: true })).toBe('18:30:05');
    expect(localClock(ts, 120)).toBe('17:30');
  });
  it('rolls over midnight correctly', () => {
    expect(localClock(Date.UTC(2026, 8, 23, 22, 5), 180)).toBe('01:05');
  });
  it('exposes local calendar parts and a short date', () => {
    const p = localParts(ts, 180);
    expect(p).toMatchObject({ year: 2026, month: 9, day: 23, hour: 18, minute: 30, weekday: 3 });
    expect(localDate(ts, 180)).toBe('Wed 23 Sep');
  });
});

describe('gridVerb', () => {
  it('describes grid direction in plain language', () => {
    expect(gridVerb(2.14)).toBe(`importing 2.1${NB}kW`);
    expect(gridVerb(-0.7)).toBe(`exporting 0.7${NB}kW`);
    expect(gridVerb(0.02)).toBe('balanced');
  });
});
