import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { mockSlow, mockSnapshot } from '../../../src/shared/fixtures';
import { EnergyPage } from '../../../src/web/desktop/pages/EnergyPage';

const BANNED = /\b(demo|mock|synthetic|simulated|illustrative|fake|sample)\b/i;

afterEach(cleanup);

describe('Energy page', () => {
  it('shows the 30-day totals, the supply chart and today’s flows', () => {
    const { container } = render(<EnergyPage snap={mockSnapshot()} slow={mockSlow()} />);
    expect(screen.getByTestId('page-energy')).toBeTruthy();
    expect(within(screen.getByTestId('energy-stat-saved')).getByText('Saved with Lumen')).toBeTruthy();
    expect(screen.getByText('Where your energy came from, day by day')).toBeTruthy();
    expect(screen.getByTestId('energy-today-flows').querySelectorAll('path').length).toBeGreaterThan(3);
    expect(container.querySelectorAll('[data-testid="energy-supply"] svg path').length).toBeGreaterThan(30);
    expect(container.textContent ?? '').not.toMatch(BANNED);
  });

  it('switches to 12 months', () => {
    render(<EnergyPage snap={mockSnapshot()} slow={mockSlow()} />);
    fireEvent.click(screen.getByRole('radio', { name: '12 months' }));
    expect(screen.getByText('Where your energy came from, month by month')).toBeTruthy();
    expect(screen.getByText(/Last 12 months · Sep 2025 – Aug 2026/)).toBeTruthy();
    expect(within(screen.getByTestId('energy-stat-pv')).getByText(/a month/)).toBeTruthy();
  });
});
