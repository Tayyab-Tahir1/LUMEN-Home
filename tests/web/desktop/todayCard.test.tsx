import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { mockSnapshot } from '../../../src/shared/fixtures';
import { TodayCard } from '../../../src/web/desktop/home/TodayCard';

afterEach(cleanup);

describe('Today card — Last 24 h saving', () => {
  it('shows no hint when the engine has not seeded last24 yet', () => {
    render(<TodayCard snap={mockSnapshot()} />);
    expect(screen.queryByTestId('last24-hint')).toBeNull();
  });

  it('explains the saving includes energy left in the battery and car once last24 is present', () => {
    const snap = { ...mockSnapshot(), last24: { from_ms: 0, cost: 1.2, baselineCost: 2.6, savings: 1.4, unserved_kWh: 0, baselineUnserved_kWh: 0 } };
    render(<TodayCard snap={snap} />);
    const hint = screen.getByTestId('last24-hint');
    expect(hint.getAttribute('title')).toBe('Includes energy left in the battery and car.');
  });

  it('shows a negative Last 24 h cost as money earned, in the good colour, never crit', () => {
    const snap = { ...mockSnapshot(), last24: { from_ms: 0, cost: -0.29, baselineCost: 1.0, savings: 1.29, unserved_kWh: 0, baselineUnserved_kWh: 0 } };
    render(<TodayCard snap={snap} />);
    const value = screen.getByLabelText('earned €0.29');
    expect(value.className).toContain('text-good');
    expect(value.className).not.toMatch(/crit/);
  });

  it('shows a positive Last 24 h cost as a plain amount, not "earned"', () => {
    const snap = { ...mockSnapshot(), last24: { from_ms: 0, cost: 0.29, baselineCost: 1.0, savings: 0.71, unserved_kWh: 0, baselineUnserved_kWh: 0 } };
    render(<TodayCard snap={snap} />);
    expect(screen.getByLabelText('€0.29')).toBeTruthy();
    expect(screen.queryByText(/earned/)).toBeNull();
  });
});

describe('Today card — today\'s cost', () => {
  it('shows a negative today cost as money earned, in the good colour, never crit', () => {
    const base = mockSnapshot();
    const snap = { ...base, today: { ...base.today, cost: -0.29 } };
    render(<TodayCard snap={snap} />);
    const value = screen.getByLabelText('earned €0.29');
    expect(value.className).toContain('text-good');
    expect(value.className).not.toMatch(/crit/);
  });

  it('shows a positive today cost as a plain amount, not "earned"', () => {
    const base = mockSnapshot();
    const snap = { ...base, today: { ...base.today, cost: 1.09 } };
    render(<TodayCard snap={snap} />);
    expect(screen.getByLabelText('€1.09')).toBeTruthy();
  });
});
