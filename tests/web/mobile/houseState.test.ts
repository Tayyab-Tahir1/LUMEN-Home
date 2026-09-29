import { describe, expect, it } from 'vitest';
import { mockSnapshot } from '../../../src/shared/fixtures';
import { houseState } from '../../../src/web/mobile/home/houseState';

const snap = mockSnapshot();
const at = (sunElev_deg: number) => ({ ...snap, env: { ...snap.env, sunElev_deg } });

describe('houseState', () => {
  it('picks day, dusk or night art from the sun', () => {
    expect(houseState(at(30)).tone).toBe('day');
    expect(houseState(at(2)).tone).toBe('dusk');
    expect(houseState(at(-12)).tone).toBe('night');
  });

  it('lights the windows at dusk and night, not in daylight', () => {
    expect(houseState(at(30)).windowsLit).toBe(false);
    expect(houseState(at(2)).windowsLit).toBe(true);
    expect(houseState(at(-12)).windowsLit).toBe(true);
  });

  it('keeps the windows lit on backup power while the grid is down', () => {
    const down = { ...at(-12), grid: { ...snap.grid, up: false } };
    const s = houseState(down);
    expect(s.island).toBe(true);
    expect(s.windowsLit).toBe(true);
  });

  it('whitens the roof while snow lies on the panels (env.snowOnPanels), not merely while it snows', () => {
    expect(houseState({ ...snap, env: { ...snap.env, snowOnPanels: true } }).snow).toBe(true);
    expect(houseState({ ...snap, weather: 'clear', env: { ...snap.env, snowOnPanels: true } }).snow).toBe(true);
    expect(houseState({ ...snap, weather: 'snow', env: { ...snap.env, snowOnPanels: false } }).snow).toBe(false);
  });

  it('draws the car only while it is plugged in, and flags V2H', () => {
    expect(houseState({ ...snap, ev: { ...snap.ev, plugged: false } }).carHome).toBe(false);
    expect(houseState({ ...snap, ev: { ...snap.ev, plugged: true, kW: 0 } }).carHome).toBe(true);
    expect(houseState({ ...snap, ev: { ...snap.ev, plugged: true, kW: -2 } }).v2h).toBe(true);
    expect(houseState({ ...snap, ev: { ...snap.ev, plugged: true, kW: 3 } }).v2h).toBe(false);
  });

  it('fills the battery in proportion to its SoC, clamped to 0–1', () => {
    expect(houseState({ ...snap, battery: { ...snap.battery, soc_pct: 55 } }).batteryFill).toBeCloseTo(0.55, 5);
    expect(houseState({ ...snap, battery: { ...snap.battery, soc_pct: 140 } }).batteryFill).toBe(1);
    expect(houseState({ ...snap, battery: { ...snap.battery, soc_pct: -3 } }).batteryFill).toBe(0);
  });
});
