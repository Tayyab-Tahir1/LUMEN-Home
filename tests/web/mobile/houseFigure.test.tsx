import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SimSnapshot } from '../../../src/shared/contract';
import { emptyFlows, mockSnapshot } from '../../../src/shared/fixtures';
import { NODE_COLOR } from '../../../src/web/app/flowLabels';
import { HouseFigure } from '../../../src/web/mobile/home/HouseFigure';
import { CABLES } from '../../../src/web/mobile/home/houseGeometry';
import { houseState } from '../../../src/web/mobile/home/houseState';

const BANNED = /\b(demo|mock|synthetic|simulated|illustrative|fake|sample)\b/i;

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function preferReducedMotion(): void {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('prefers-reduced-motion: reduce'),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

function draw(snap: SimSnapshot, onSelect = vi.fn()) {
  render(<HouseFigure snap={snap} homeState={snap.grid.up ? 'normal' : 'island'} onSelect={onSelect} />);
  return onSelect;
}

function islandOf(snap: SimSnapshot): SimSnapshot {
  return {
    ...snap,
    grid: { ...snap.grid, up: false, outage: { id: 'o1', start_ms: snap.ts_ms - 3_600_000, restoreEta_ms: null, cause: 'storm' } },
  };
}

describe('HouseFigure', () => {
  it('renders five chip buttons with readable aria-labels and no banned wording', () => {
    draw(mockSnapshot());
    for (const [id, name] of [['pv', 'Solar'], ['grid', 'Grid'], ['home', 'Home'], ['battery', 'Battery'], ['ev', 'Car']] as const) {
      const chip = screen.getByTestId(`flow-node-${id}`);
      expect(chip.tagName).toBe('BUTTON');
      expect(chip.getAttribute('aria-label')?.startsWith(name)).toBe(true);
    }
    expect(screen.getByTestId('flow-node-battery').getAttribute('aria-label')).toMatch(/^Battery, \d/);
    expect(document.body.textContent ?? '').not.toMatch(BANNED);
  });

  it('opens the same drawer id when a chip is tapped', () => {
    const onSelect = draw(mockSnapshot());
    fireEvent.click(screen.getByTestId('flow-node-battery'));
    expect(onSelect).toHaveBeenCalledWith('battery');
    fireEvent.click(screen.getByTestId('flow-node-pv'));
    expect(onSelect).toHaveBeenCalledWith('pv');
  });

  it('draws active flows in the source colour and hides flows at or below 0.05 kW', () => {
    const snap = mockSnapshot();
    const flows = emptyFlows();
    flows['pv>battery'] = 2;
    flows['grid>home'] = 0.04;
    draw({ ...snap, flows_kW: flows });
    expect(screen.getByTestId('flow-spoke-active-pv').getAttribute('data-color')).toBe(NODE_COLOR.pv);
    expect(screen.getByTestId('flow-spoke-active-battery').getAttribute('data-color')).toBe(NODE_COLOR.pv);
    expect(screen.queryByTestId('flow-spoke-active-grid')).toBeNull();
    expect(screen.queryByTestId('flow-spoke-active-home')).toBeNull();
  });

  it('in island mode: no grid flow, a dashed grid wire, a "Grid down" chip and an "On backup" tag, no scene tint', () => {
    const snap = mockSnapshot();
    draw(islandOf(snap));
    expect(screen.queryByTestId('flow-spoke-active-grid')).toBeNull();
    expect(screen.getByTestId('flow-spoke-active-pv')).toBeTruthy();
    expect(screen.getByTestId('house-grid-wire').getAttribute('stroke-dasharray')).toBeTruthy();
    const chip = screen.getByTestId('flow-node-grid');
    expect(chip.getAttribute('aria-label')).toBe('Grid down');
    expect(chip.textContent).toContain('Grid down');
    expect(screen.getByTestId('house-backup-tag').textContent).toContain('On backup');
    expect(screen.queryByTestId('house-island-glow')).toBeNull();
    expect(screen.getByTestId('flow-diagram').getAttribute('data-tone')).toBe(houseState(snap).tone);
  });

  it('shows no backup tag while the grid is up', () => {
    draw(mockSnapshot());
    expect(screen.queryByTestId('house-backup-tag')).toBeNull();
  });

  it('draws the car only while it is plugged in, with a "Car away" tag otherwise', () => {
    const snap = mockSnapshot();
    draw({ ...snap, ev: { ...snap.ev, plugged: true } });
    expect(screen.getByTestId('house-car')).toBeTruthy();
    expect(screen.queryByTestId('house-car-away')).toBeNull();
    cleanup();
    draw({ ...snap, ev: { ...snap.ev, plugged: false, kW: 0 } });
    expect(screen.queryByTestId('house-car')).toBeNull();
    expect(screen.getByTestId('house-car-away').textContent).toContain('Car away');
    expect(screen.getByTestId('flow-node-ev').getAttribute('aria-label')).toBe('Car, away');
  });

  it('shows V2H as a car → home flow in the car colour', () => {
    const snap = mockSnapshot();
    const flows = emptyFlows();
    flows['ev>home'] = 3;
    draw({ ...snap, flows_kW: flows, ev: { ...snap.ev, plugged: true, kW: -3 } });
    const car = screen.getByTestId('flow-spoke-active-ev');
    expect(car.getAttribute('data-color')).toBe(NODE_COLOR.ev);
    // Power leaves the car: its cable is drawn car → hub, so the path starts at the car's end.
    const [carEnd] = CABLES.ev.points;
    expect(car.getAttribute('d')?.startsWith(`M ${carEnd!.x} ${carEnd!.y}`)).toBe(true);
    const home = screen.getByTestId('flow-spoke-active-home');
    expect(home.getAttribute('data-color')).toBe(NODE_COLOR.ev);
    // …and arrives at home: the home cable is drawn hub → socket, ending at the socket.
    const [socket] = CABLES.home.points;
    expect(home.getAttribute('d')?.endsWith(`L ${socket!.x} ${socket!.y}`)).toBe(true);
    expect(screen.getByTestId('flow-node-ev').getAttribute('aria-label')).toMatch(/powering home/);
  });

  it('whitens the roof and panels while snow lies on them', () => {
    const snap = mockSnapshot();
    draw({ ...snap, weather: 'clear', env: { ...snap.env, snowOnPanels: false } });
    const clearFill = screen.getByTestId('house-roof').getAttribute('fill');
    expect(screen.getByTestId('house-panels').hasAttribute('data-snow')).toBe(false);
    cleanup();
    draw({ ...snap, weather: 'snow', env: { ...snap.env, snowOnPanels: true } });
    expect(screen.getByTestId('house-panels').getAttribute('data-snow')).toBe('true');
    expect(screen.getByTestId('house-roof').getAttribute('fill')).not.toBe(clearFill);
    expect(screen.getByTestId('flow-diagram').getAttribute('data-snow')).toBe('true');
  });

  it('fills the wall battery in proportion to SoC', () => {
    const snap = mockSnapshot();
    draw({ ...snap, battery: { ...snap.battery, soc_pct: 25 } });
    const quarter = Number(screen.getByTestId('house-battery-fill').getAttribute('height'));
    cleanup();
    draw({ ...snap, battery: { ...snap.battery, soc_pct: 100 } });
    const full = Number(screen.getByTestId('house-battery-fill').getAttribute('height'));
    expect(quarter / full).toBeCloseTo(0.25, 5);
  });

  it('lights the windows at night and not at noon', () => {
    const snap = mockSnapshot();
    draw({ ...snap, env: { ...snap.env, sunElev_deg: -15 } });
    expect(document.querySelectorAll('[data-lit]').length).toBeGreaterThan(0);
    expect(screen.getByTestId('flow-diagram').getAttribute('data-tone')).toBe('night');
    cleanup();
    draw({ ...snap, env: { ...snap.env, sunElev_deg: 40 } });
    expect(document.querySelectorAll('[data-lit]').length).toBe(0);
  });

  it('mounts the weather sky behind the art and the precipitation over it', () => {
    const snap = mockSnapshot();
    draw({ ...snap, weather: 'rain' });
    const sky = screen.getByTestId('house-sky-slot').querySelector('[data-wx-layer="sky"]');
    const precip = screen.getByTestId('house-precip-slot').querySelector('[data-wx-layer="precip"]');
    expect(sky).toBeTruthy();
    expect(precip).toBeTruthy();
    const figure = screen.getByTestId('flow-diagram');
    const order = [...figure.children].map((el) => el.getAttribute('data-testid') ?? el.tagName.toLowerCase());
    expect(order.indexOf('house-sky-slot')).toBeLessThan(order.indexOf('svg'));
    expect(order.indexOf('house-precip-slot')).toBeGreaterThan(order.indexOf('svg'));
    expect(order.indexOf('house-precip-slot')).toBeLessThan(order.indexOf('flow-node-grid'));
  });

  it('shows static arrowheads instead of moving dots under reduced motion', () => {
    preferReducedMotion();
    const snap = mockSnapshot();
    const flows = emptyFlows();
    flows['pv>home'] = 2;
    draw({ ...snap, flows_kW: flows });
    expect(screen.queryByTestId('house-dots')).toBeNull();
    expect(screen.getByTestId('flow-arrow-pv')).toBeTruthy();
    expect(screen.getByTestId('flow-arrow-home')).toBeTruthy();
  });

  it('animates dots and draws no arrowheads with motion allowed', () => {
    draw(mockSnapshot());
    expect(screen.getByTestId('house-dots')).toBeTruthy();
    expect(screen.queryByTestId('flow-arrow-pv')).toBeNull();
  });
});
