import { describe, expect, it } from 'vitest';
import {
  addDays, ANCHOR, dayOfWeek, hhmm, local, localMidnight, localToUtc, nextLocal, parseHhmm, utcOffsetMin,
} from '../../src/sim/time';

describe('time', () => {
  it('applies the EU DST rule per city', () => {
    expect(utcOffsetMin('tallinn', Date.UTC(2026, 8, 23, 12))).toBe(180);
    expect(utcOffsetMin('tallinn', Date.UTC(2025, 11, 15, 12))).toBe(120);
    expect(utcOffsetMin('valencia', Date.UTC(2026, 5, 17, 12))).toBe(120);
    expect(utcOffsetMin('valencia', Date.UTC(2025, 11, 15, 12))).toBe(60);
    expect(utcOffsetMin('lviv', Date.UTC(2026, 2, 29, 0, 59))).toBe(120);
    expect(utcOffsetMin('lviv', Date.UTC(2026, 2, 29, 1, 0))).toBe(180);
    expect(utcOffsetMin('helsinki', Date.UTC(2026, 9, 25, 0, 59))).toBe(180);
    expect(utcOffsetMin('helsinki', Date.UTC(2026, 9, 25, 1, 0))).toBe(120);
  });

  it('anchors are Wed, Wed, Mon and in the past', () => {
    expect(dayOfWeek(ANCHOR.average)).toBe(3);
    expect(dayOfWeek(ANCHOR.summer)).toBe(3);
    expect(dayOfWeek(ANCHOR.winter)).toBe(1);
    expect(localToUtc(ANCHOR.average, 0, 'tallinn')).toBeLessThan(Date.UTC(2026, 8, 24));
  });

  it('round-trips local wall-clock time', () => {
    const ts = localToUtc('2026-09-23', 17.5, 'tallinn');
    expect(ts).toBe(Date.UTC(2026, 8, 23, 14, 30));
    const l = local(ts, 'tallinn');
    expect(l.date).toBe('2026-09-23');
    expect(l.hour).toBeCloseTo(17.5, 9);
    expect(l.dow).toBe(3);
    expect(hhmm(ts, 'tallinn')).toBe('17:30');
    expect(localMidnight(ts, 'tallinn')).toBe(Date.UTC(2026, 8, 22, 21));
    expect(localToUtc('2025-12-15', 12, 'valencia')).toBe(Date.UTC(2025, 11, 15, 11));
  });

  it('finds the next local hour strictly ahead and within 24 h', () => {
    const ts = localToUtc('2026-09-23', 17.5, 'tallinn');
    expect(nextLocal(ts, 'tallinn', 20)).toBe(localToUtc('2026-09-23', 20, 'tallinn'));
    expect(nextLocal(ts, 'tallinn', 6)).toBe(localToUtc('2026-09-24', 6, 'tallinn'));
    expect(nextLocal(ts, 'tallinn', 17.5)).toBe(ts + 86_400_000);
  });

  it('handles date arithmetic and hh:mm parsing', () => {
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01');
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31');
    expect(parseHhmm('07:45')).toBeCloseTo(7.75, 9);
    expect(parseHhmm('24:00')).toBeNull();
    expect(parseHhmm('7h')).toBeNull();
  });
});
