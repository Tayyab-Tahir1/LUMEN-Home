import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { mockSnapshot } from '../../../src/shared/fixtures';
import { NODE_COLOR, type NodeId } from '../../../src/web/app/flowLabels';
import { Badges } from '../../../src/web/components/flow-house/Badges';

afterEach(cleanup);

const ICON: Record<NodeId, string> = {
  pv: 'lucide-sun',
  battery: 'lucide-battery-medium',
  ev: 'lucide-car-front',
  grid: 'lucide-utility-pole',
  home: 'lucide-house',
};

describe('house badges', () => {
  it('gives every device badge its lucide icon at ≥ 24 px in the source colour, on a tinted circle', () => {
    render(<Badges snap={mockSnapshot()} compact={false} onSelect={() => {}} />);
    for (const id of Object.keys(ICON) as NodeId[]) {
      const badge = screen.getByTestId(`badge-${id}`);
      const disc = badge.querySelector('.fh-badge-icon');
      expect(disc, id).toBeTruthy();
      expect((disc as HTMLElement).style.getPropertyValue('--tone'), id).toBe(NODE_COLOR[id]);
      const icon = disc!.querySelector(`svg.${ICON[id]}`);
      expect(icon, id).toBeTruthy();
      expect(Number(icon!.getAttribute('width')), id).toBeGreaterThanOrEqual(24);
      expect(icon!.getAttribute('stroke'), id).toBe(NODE_COLOR[id]);
    }
  });

  it('leads with the live kW number and puts the unit beside it', () => {
    const snap = mockSnapshot();
    render(<Badges snap={snap} compact={false} onSelect={() => {}} />);
    const value = screen.getByTestId('badge-pv').querySelector('.fh-badge-value');
    expect(value?.querySelector('.fh-badge-num')?.textContent).toBe(snap.pv.kW.toFixed(1));
    expect(value?.querySelector('.fh-badge-unit')?.textContent).toBe('kW');
  });

  it('shows how much the grid carries and which way', () => {
    const base = mockSnapshot();
    const snap = { ...base, grid: { ...base.grid, up: true, net_kW: 2.4 } };
    render(<Badges snap={snap} compact={false} onSelect={() => {}} />);
    const grid = screen.getByTestId('badge-grid');
    expect(grid.querySelector('.fh-badge-num')?.textContent).toBe('2.4');
    expect(grid.textContent).toContain('importing');
  });

  it('turns the grid badge into an alert with the pole icon in the alert colour when the grid is down', () => {
    const base = mockSnapshot();
    const snap = { ...base, grid: { ...base.grid, up: false } };
    render(<Badges snap={snap} compact={false} onSelect={() => {}} />);
    const grid = screen.getByTestId('badge-grid');
    expect(grid.className).toContain('fh-badge-alert');
    expect(grid.textContent).toContain('Grid down');
    expect(grid.querySelector('svg.lucide-utility-pole')?.getAttribute('stroke')).toBe('var(--color-crit)');
  });
});
