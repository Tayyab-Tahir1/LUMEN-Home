import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { mockSlow, mockSnapshot } from '../../../src/shared/fixtures';
import { EnergyTab } from '../../../src/web/mobile/energy/EnergyTab';

const BANNED = /\b(demo|mock|synthetic|simulated|illustrative|fake|sample)\b/i;

afterEach(cleanup);

describe('Energy tab', () => {
  it('shows the 30-day summary by default and switches to 12 months', () => {
    render(<EnergyTab snap={mockSnapshot()} slow={mockSlow()} />);
    expect(screen.getByTestId('tab-energy-content')).toBeTruthy();
    expect(screen.getByTestId('energy-summary')).toBeTruthy();
    expect(screen.getByTestId('mobile-energy-supply').textContent).toContain('Last 30 days');
    expect(screen.getByTestId('energy-today-flows')).toBeTruthy();

    fireEvent.click(screen.getByRole('radio', { name: '12 months' }));
    expect(screen.getByTestId('mobile-energy-supply').textContent).toContain('Last 12 months');
    expect(document.body.textContent ?? '').not.toMatch(BANNED);
  });
});
