import { describe, expect, it } from 'vitest';
import { mockSnapshot } from '../../../src/shared/fixtures';
import { formatKw, formatPercent } from '../../../src/shared/format';
import { chipReadout } from '../../../src/web/mobile/home/chipText';

const snap = mockSnapshot();

describe('chipReadout', () => {
  it('shows solar as live output "of 10 kWp"', () => {
    const r = chipReadout('pv', { ...snap, pv: { ...snap.pv, kW: 3.4 } });
    expect(r.value).toBe(formatKw(3.4, { unit: false }));
    expect(r.unit).toBe('kW');
    expect(r.sub).toBe('of 10 kWp');
    expect(r.aria).toBe(`Solar, ${formatKw(3.4)} of 10 kWp`);
  });

  it('shows the battery as SoC with charging / discharging / idle and ±kW', () => {
    const charging = chipReadout('battery', { ...snap, battery: { ...snap.battery, soc_pct: 55, kW: 1.2 } });
    expect(charging.value).toBe('55');
    expect(charging.unit).toBe('%');
    expect(charging.sub).toBe('charging');
    expect(charging.detail).toBe(`+${formatKw(1.2)}`);
    expect(charging.aria).toBe(`Battery, ${formatPercent(55)}, charging ${formatKw(1.2)}`);

    const discharging = chipReadout('battery', { ...snap, battery: { ...snap.battery, soc_pct: 55, kW: -0.6 } });
    expect(discharging.sub).toBe('discharging');
    expect(discharging.detail).toBe(`−${formatKw(0.6)}`);

    const idle = chipReadout('battery', { ...snap, battery: { ...snap.battery, soc_pct: 55, kW: 0.01 } });
    expect(idle.sub).toBe('idle');
    expect(idle.detail).toBe('');
    expect(idle.aria).toBe(`Battery, ${formatPercent(55)}, idle`);
  });

  it('shows the car as away when it is not plugged in', () => {
    const r = chipReadout('ev', { ...snap, ev: { ...snap.ev, plugged: false } });
    expect(r.value).toBe('—');
    expect(r.sub).toBe('away');
    expect(r.aria).toBe('Car, away');
  });

  it('shows a plugged-in car as SoC and kW, and V2H as "powering home"', () => {
    const charging = chipReadout('ev', { ...snap, ev: { ...snap.ev, plugged: true, soc_pct: 62, kW: 7.4 } });
    expect(charging.value).toBe('62');
    expect(charging.sub).toBe('charging');
    expect(charging.detail).toBe(`+${formatKw(7.4)}`);

    const v2h = chipReadout('ev', { ...snap, ev: { ...snap.ev, plugged: true, soc_pct: 62, kW: -2 } });
    expect(v2h.sub).toBe('powering home');
    expect(v2h.aria).toBe(`Car, ${formatPercent(62)}, powering home ${formatKw(2)}`);
  });

  it('shows the grid as importing / exporting / idle, or "Grid down"', () => {
    expect(chipReadout('grid', { ...snap, grid: { ...snap.grid, up: true, net_kW: 0.4 } }).sub).toBe('importing');
    expect(chipReadout('grid', { ...snap, grid: { ...snap.grid, up: true, net_kW: -0.8 } }).sub).toBe('exporting');
    expect(chipReadout('grid', { ...snap, grid: { ...snap.grid, up: true, net_kW: 0 } }).sub).toBe('idle');
    const down = chipReadout('grid', { ...snap, grid: { ...snap.grid, up: false } });
    expect(down.sub).toBe('Grid down');
    expect(down.aria).toBe('Grid down');
    expect(down.value).toBe('—');
  });

  it('shows home as kW "using now"', () => {
    const r = chipReadout('home', snap);
    expect(r.sub).toBe('using now');
    expect(r.unit).toBe('kW');
    expect(r.aria).toBe(`Home, using ${formatKw(snap.home.served_kW)} now`);
  });

  it('gives every chip a label that starts with its part name (or "Grid down")', () => {
    for (const [id, name] of [['pv', 'Solar'], ['battery', 'Battery'], ['ev', 'Car'], ['grid', 'Grid'], ['home', 'Home']] as const) {
      expect(chipReadout(id, snap).aria.startsWith(name)).toBe(true);
    }
  });
});
