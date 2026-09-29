import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { mockSlow, mockSnapshot } from '../../../src/shared/fixtures';
import { PlanPage } from '../../../src/web/desktop/pages/PlanPage';
import { PlanStats } from '../../../src/web/desktop/plan/PlanStats';

const BANNED = /\b(demo|mock|synthetic|simulated|illustrative|fake|sample)\b/i;

class FixedResizeObserver {
  constructor(private readonly cb: ResizeObserverCallback) {}
  observe(el: Element): void {
    this.cb([{ contentRect: { width: 1200 } as DOMRectReadOnly, target: el } as ResizeObserverEntry], this as unknown as ResizeObserver);
  }
  unobserve(): void {}
  disconnect(): void {}
}

beforeAll(() => {
  globalThis.ResizeObserver = FixedResizeObserver as unknown as typeof ResizeObserver;
});
afterEach(cleanup);

describe('PlanPage', () => {
  it('shows the strategy, the cost row and every board row', () => {
    const snap = mockSnapshot();
    const slow = mockSlow();
    render(<PlanPage snap={snap} slow={slow} />);
    expect(screen.getByTestId('page-plan')).toBeTruthy();
    expect(screen.getByTestId('plan-strategy-note').textContent).toContain('Buys cheap, uses solar first');
    expect(screen.getByRole('radio', { name: 'Smart' }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByTestId('plan-stats').textContent).toContain('You save');
    expect(screen.getByTestId('plan-solve').textContent).toMatch(/Plan recalculated at \d\d:\d\d in \d+ ms/);
    const board = screen.getByTestId('plan-board');
    for (const label of ['Solar', 'Home use', 'Price', 'Battery', 'Car', 'Charge level']) expect(board.textContent).toContain(label);
    expect(board.textContent).toContain('Estimated after');
    expect(board.textContent).toContain('Reserve');
    expect(screen.queryByTestId('plan-island-banner')).toBeNull();
    expect(document.body.textContent ?? '').not.toMatch(BANNED);
  });

  it('shows the island banner while the grid is down', () => {
    const snap = mockSnapshot();
    render(<PlanPage snap={{ ...snap, grid: { ...snap.grid, up: false } }} slow={mockSlow()} />);
    expect(screen.getByTestId('plan-island-banner').textContent).toContain('The grid is down');
  });

  it('opens one readout for every row when the keyboard steps through time', () => {
    render(<PlanPage snap={mockSnapshot()} slow={mockSlow()} />);
    const chart = screen.getByRole('img', { name: /Forecast and plan from/ });
    act(() => {
      fireEvent.keyDown(chart, { key: 'ArrowRight' });
    });
    const tip = document.querySelector('.plan-tooltip');
    expect(tip?.textContent).toMatch(/Solar.*Home use.*Price.*Battery.*Car/);
  });
});

describe('PlanStats "Cost compared" bars (M3: label the zero line when a bar earns money)', () => {
  afterEach(cleanup);

  it('adds a "€0" zero-line label once the plan or the baseline goes negative', () => {
    const plan = { ...mockSlow().plan, cost: -1.2, baselineCost: 0.8 };
    render(<PlanStats plan={plan} strategy="smart" currency="EUR" utcOffset={180} />);
    expect(screen.getByTestId('plan-cost-bars-zero').textContent).toBe('€0.00');
  });

  it('omits the zero line when both bars stay on the same side of zero', () => {
    const plan = { ...mockSlow().plan, cost: 1.2, baselineCost: 2.4 };
    render(<PlanStats plan={plan} strategy="smart" currency="EUR" utcOffset={180} />);
    expect(screen.queryByTestId('plan-cost-bars-zero')).toBeNull();
  });
});
