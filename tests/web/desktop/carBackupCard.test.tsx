// No jest-dom in this repo — assert on plain DOM properties instead of custom matchers.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fixtureHousehold, fixtureSettings, mockSnapshot } from '../../../src/shared/fixtures';
import { CarBackupCard } from '../../../src/web/desktop/backup/CarBackupCard';

const sendCommand = vi.fn();
vi.mock('../../../src/web/app/ws', () => ({ sendCommand: (...args: unknown[]) => sendCommand(...args) }));

const NB = ' '; // formatPercent joins the number and "%" with a non-breaking space

afterEach(() => {
  cleanup();
  sendCommand.mockReset();
});

// INT-C item 3/4: the commute line under "Never below" and the "keep the car home during an outage" toggle.
describe('CarBackupCard: commute line and stay-home toggle', () => {
  it('shows the km the effective floor keeps and tomorrow’s trip distance, with no amber warning when the guard has not lifted the floor', () => {
    render(<CarBackupCard snap={mockSnapshot()} settings={fixtureSettings()} household={fixtureHousehold()} />);
    // Fixture: v2hFloorEffective_pct 30 === v2hFloor_pct 30 (77 kWh cap, 0.17 kWh/km) → 135 km; nextTrip_km 45.
    expect(screen.getByText(/Keeps ≈/).textContent).toContain('135');
    expect(screen.getByText(/Keeps ≈/).textContent).toContain('45');
    expect(screen.queryByText(/Lumen keeps/)).toBeNull();
  });

  it('adds the amber line naming the lifted percentage when the commute guard raises the floor above the slider', () => {
    const snap = { ...mockSnapshot(), ev: { ...mockSnapshot().ev, v2hFloor_pct: 30, v2hFloorEffective_pct: 40 } };
    render(<CarBackupCard snap={snap} settings={fixtureSettings()} household={fixtureHousehold()} />);
    const warning = screen.getByText(/Lumen keeps/);
    expect(warning.textContent).toBe(`Lumen keeps 40${NB}% for tomorrow's drive`);
  });

  it('renders the "keep the car home during an outage" toggle reflecting the setting, off by default', () => {
    render(<CarBackupCard snap={mockSnapshot()} settings={fixtureSettings()} household={fixtureHousehold()} />);
    const toggle = screen.getByRole('switch', { name: 'Keep the car home during an outage' });
    expect(toggle.getAttribute('aria-checked')).toBe('false');
    expect(screen.getByText('Skips the commute while the grid is down, so the house can use the car for longer.')).toBeTruthy();
  });

  it('sends setEv {stayHomeInOutage: true} when the toggle is switched on', async () => {
    sendCommand.mockReturnValue(Promise.resolve());
    render(<CarBackupCard snap={mockSnapshot()} settings={fixtureSettings()} household={fixtureHousehold()} />);
    const toggle = screen.getByRole('switch', { name: 'Keep the car home during an outage' });
    fireEvent.click(toggle);
    await waitFor(() => expect(sendCommand).toHaveBeenCalledWith({ type: 'setEv', stayHomeInOutage: true }));
  });
});
