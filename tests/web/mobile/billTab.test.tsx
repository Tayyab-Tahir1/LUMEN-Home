import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { mockSlow, mockSnapshot } from '../../../src/shared/fixtures';
import { BillTab } from '../../../src/web/mobile/bill/BillTab';

const BANNED = /\b(demo|mock|synthetic|simulated|illustrative|fake|sample)\b/i;

afterEach(cleanup);

describe('Bill tab', () => {
  it('shows the projection, savings vs without Lumen, and 12 months of history', () => {
    render(<BillTab snap={mockSnapshot()} slow={mockSlow()} />);
    expect(screen.getByTestId('tab-bill-content')).toBeTruthy();
    expect(screen.getByTestId('bill-hero')).toBeTruthy();
    expect(screen.getByTestId('bill-breakdown')).toBeTruthy();
    expect(screen.getByTestId('bill-history')).toBeTruthy();
    expect(screen.getByTestId('bill-projected').getAttribute('aria-label')).toBe('€41.90');
    expect(screen.getByTestId('bill-saving').textContent).toContain('€23.40');
    expect(document.body.textContent ?? '').not.toMatch(BANNED);
  });
});
