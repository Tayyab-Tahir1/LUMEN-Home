import { describe, expect, it } from 'vitest';
import { mockSnapshot } from '../../../src/shared/fixtures';
import { backoffDelayMs } from '../../../src/web/app/backoff';
import { INK_DARK, INK_LIGHT, SKY, luminance, mixHex, skyFor } from '../../../src/web/app/brand/sky';
import { homeStateOf } from '../../../src/web/app/homeState';
import { initialLiveState, reduceServerMessage } from '../../../src/web/app/store';

describe('backoff', () => {
  it('doubles from 0.5 s and caps at 8 s', () => {
    expect([0, 1, 2, 3, 4, 5, 9].map(backoffDelayMs)).toEqual([500, 1000, 2000, 4000, 8000, 8000, 8000]);
  });
});

describe('sky', () => {
  it('uses the day and night palettes away from twilight', () => {
    expect(skyFor(30, 13, false)).toMatchObject({ phase: 'day', top: SKY.day.top, ink: INK_DARK });
    expect(skyFor(-20, 1, false)).toMatchObject({ phase: 'night', top: SKY.night.top, ink: INK_LIGHT });
  });
  it('blends dawn in the morning and dusk in the evening', () => {
    expect(skyFor(0, 7, false)).toMatchObject({ phase: 'dawn', top: SKY.dawn.top });
    expect(skyFor(0, 19, false)).toMatchObject({ phase: 'dusk', top: SKY.dusk.top });
  });
  it('keeps the real day or night sky when the grid is down', () => {
    expect(skyFor(40, 12, true)).toMatchObject({ phase: 'day', top: SKY.day.top, ink: INK_DARK });
    expect(skyFor(-20, 1, true)).toMatchObject({ phase: 'night', top: SKY.night.top, ink: INK_LIGHT });
  });
  it('mixes colours and computes luminance', () => {
    expect(mixHex('#000000', '#FFFFFF', 0.5)).toBe('#808080');
    expect(luminance('#FFFFFF')).toBeCloseTo(1, 5);
    expect(luminance('#000000')).toBe(0);
  });
});

describe('home state', () => {
  it('derives island, watch, restored and normal', () => {
    const snap = mockSnapshot();
    expect(homeStateOf(null, null, 0)).toBe('normal');
    expect(homeStateOf(snap, null, 0)).toBe('normal');
    expect(homeStateOf({ ...snap, grid: { ...snap.grid, up: false } }, null, 0)).toBe('island');
    expect(homeStateOf({ ...snap, grid: { ...snap.grid, storm: { eta_ms: 1, guard: 'ready' } } }, null, 0)).toBe('watch');
    expect(homeStateOf(snap, 1000, 30_000)).toBe('restored');
    expect(homeStateOf(snap, 1000, 70_000)).toBe('normal');
  });
});

describe('store reducer', () => {
  it('records when the grid comes back', () => {
    const down = mockSnapshot();
    const s1 = { ...initialLiveState, snap: { ...down, grid: { ...down.grid, up: false } } };
    const patch = reduceServerMessage(s1, { t: 'snap', snap: mockSnapshot() }, 42);
    expect(patch.restoredAt).toBe(42);
    expect(patch.lastSnapAt).toBe(42);
  });
  it('ignores slow parts before the first welcome', () => {
    expect(reduceServerMessage(initialLiveState, { t: 'slow', rev: 3, parts: {} }, 0)).toEqual({});
  });
  it('keeps the last error with its id', () => {
    const patch = reduceServerMessage(initialLiveState, { t: 'error', id: 'a', code: 'forbidden', message: 'no' }, 7);
    expect(patch.lastError).toEqual({ id: 'a', code: 'forbidden', message: 'no', at: 7 });
  });
});
