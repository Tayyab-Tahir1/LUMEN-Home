import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { mockSlow, mockSnapshot } from '../../../src/shared/fixtures';
import { BillPage } from '../../../src/web/desktop/pages/BillPage';

const BANNED = /\b(demo|mock|synthetic|simulated|illustrative|fake|sample)\b/i;

afterEach(cleanup);

describe('Bill page', () => {
  it('shows the projection, the ledger and the 12-month history', () => {
    const { container } = render(<BillPage snap={mockSnapshot()} slow={mockSlow()} />);
    expect(screen.getByTestId('page-bill')).toBeTruthy();
    expect(screen.getByText('September so far, and where the month is heading.')).toBeTruthy();
    expect(screen.getByTestId('bill-projected').getAttribute('aria-label')).toBe('€41.90');
    expect(within(screen.getByTestId('bill-saving')).getByLabelText('€23.40')).toBeTruthy();
    expect(within(screen.getByTestId('bill-line-energy')).getByLabelText('€48.50')).toBeTruthy();
    expect(within(screen.getByTestId('bill-line-fixed')).getByLabelText('€9.20')).toBeTruthy();
    expect(within(screen.getByTestId('bill-line-export')).getByLabelText('−€26.10')).toBeTruthy();
    expect(within(screen.getByTestId('bill-line-mtd')).getByLabelText('€31.60')).toBeTruthy();
    expect(container.querySelectorAll('[data-testid="bill-history"] svg path').length).toBe(12);
    expect(container.textContent ?? '').not.toMatch(BANNED);
  });

  it('uses the household currency', () => {
    const snap = { ...mockSnapshot(), currency: 'UAH' as const };
    render(<BillPage snap={snap} slow={mockSlow()} />);
    expect(screen.getByTestId('bill-projected').getAttribute('aria-label')).toBe('₴42');
  });
});
