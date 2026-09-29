import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { mockSlow, mockSnapshot } from '../../../src/shared/fixtures';
import { EvDrawer } from '../../../src/web/components/drawers/StorageDrawers';

afterEach(cleanup);

describe('EV drawer boost button (the engine now rejects boostEv once the car is at its target)', () => {
  it('offers the boost when the car has room to gain', () => {
    const snap = { ...mockSnapshot(), ev: { ...mockSnapshot().ev, soc_pct: 62, target_pct: 80, plugged: true } };
    render(<EvDrawer snap={snap} slow={mockSlow()} onClose={() => {}} />);
    const btn = screen.getByRole('button', { name: /charge now at full power/i }) as HTMLButtonElement;
    expect(btn.disabled).toBe(false);
    expect(screen.queryByText('The car is already at its charge target.')).toBeNull();
  });

  it('disables and explains the boost once the car has reached its target', () => {
    const snap = { ...mockSnapshot(), ev: { ...mockSnapshot().ev, soc_pct: 80, target_pct: 80, plugged: true } };
    render(<EvDrawer snap={snap} slow={mockSlow()} onClose={() => {}} />);
    const btn = screen.getByRole('button', { name: /charge now at full power/i }) as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    expect(screen.getByText('The car is already at its charge target.')).toBeTruthy();
  });

  it('still disables while away, even below the target', () => {
    const snap = { ...mockSnapshot(), ev: { ...mockSnapshot().ev, soc_pct: 40, target_pct: 80, mode: 'away' as const, plugged: false } };
    render(<EvDrawer snap={snap} slow={mockSlow()} onClose={() => {}} />);
    const btn = screen.getByRole('button', { name: /charge now at full power/i }) as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
  });
});

// INT-C item 3/4: the commute line under "Never below" and the "keep the car home during an outage" toggle, also
// wired into the EV drawer (shared by the desktop and phone bottom-sheet hosts, `DrawerHost.tsx`).
describe('EV drawer: commute line and stay-home toggle', () => {
  it('shows the commute line under "Never below", reflecting the effective floor and the next trip', () => {
    render(<EvDrawer snap={mockSnapshot()} slow={mockSlow()} onClose={() => {}} />);
    // Fixture: v2hFloorEffective_pct 30 (77 kWh, 0.17 kWh/km) → 135 km; nextTrip_km 45.
    const line = screen.getByText(/Keeps ≈/);
    expect(line.textContent).toContain('135');
    expect(line.textContent).toContain('45');
  });

  it('renders "keep the car home during an outage" reflecting settings.evStayHomeInOutage', () => {
    const slow = { ...mockSlow(), settings: { ...mockSlow().settings, evStayHomeInOutage: true } };
    render(<EvDrawer snap={mockSnapshot()} slow={slow} onClose={() => {}} />);
    const toggle = screen.getByRole('switch', { name: 'Keep the car home during an outage' });
    expect(toggle.getAttribute('aria-checked')).toBe('true');
    expect(screen.getByText('Skips the commute while the grid is down, so the house can use the car for longer.')).toBeTruthy();
  });
});
