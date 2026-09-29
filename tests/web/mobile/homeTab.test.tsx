import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { mockSlow, mockSnapshot } from '../../../src/shared/fixtures';
import { HomeTab } from '../../../src/web/mobile/home/HomeTab';

const BANNED = /\b(demo|mock|synthetic|simulated|illustrative|fake|sample)\b/i;

afterEach(cleanup);

describe('Home tab', () => {
  it('shows the headline, the compact house, autonomy, today and the latest decisions', () => {
    const snap = mockSnapshot();
    const slow = mockSlow();
    render(<HomeTab snap={snap} slow={slow} />);
    expect(screen.getByTestId('tab-home-content')).toBeTruthy();
    expect(screen.getByTestId('home-headline').textContent?.length ?? 0).toBeGreaterThan(5);
    expect(screen.getByTestId('flow-diagram')).toBeTruthy();
    expect(screen.getByTestId('flow-node-battery')).toBeTruthy();
    expect(screen.getByTestId('flow-legend')).toBeTruthy();

    const autonomy = screen.getByTestId('mobile-autonomy-card');
    expect(within(autonomy).getByTestId('mobile-autonomy-asIs')).toBeTruthy();
    expect(within(autonomy).getByTestId('mobile-autonomy-shed')).toBeTruthy();
    expect(within(autonomy).getByTestId('mobile-autonomy-car')).toBeTruthy();

    expect(screen.getByTestId('today-card')).toBeTruthy();

    const decisions = screen.getAllByTestId('decision');
    expect(decisions.length).toBeGreaterThan(0);
    expect(decisions.length).toBeLessThanOrEqual(3);
    expect(document.body.textContent ?? '').not.toMatch(BANNED);
  });
});
