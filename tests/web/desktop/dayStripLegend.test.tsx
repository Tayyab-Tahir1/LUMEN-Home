import { cleanup, render, screen, within } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { FIXTURE_TS, mockSlow } from '../../../src/shared/fixtures';
import { DayStrip } from '../../../src/web/desktop/home/DayStrip';
import { STRIP_LEGEND } from '../../../src/web/desktop/home/dayStripLegend';

afterEach(cleanup);
beforeAll(() => vi.stubGlobal('ResizeObserver', class { observe(): void {} disconnect(): void {} unobserve(): void {} }));
afterAll(() => vi.unstubAllGlobals());

// Series first, then bands, then plan blocks, then Now.
const EXPECTED: Array<[string, string]> = [
  ['Solar forecast', 'line'],
  ['Solar measured', 'thick'],
  ['Home use forecast', 'dash'],
  ['Home use measured', 'line'],
  ['Price', 'line'],
  ['Solar range', 'band'],
  ['Cheap hours', 'square'],
  ['Peak hours', 'square'],
  ['Battery charging plan', 'block'],
  ['Battery sells', 'square'],
  ['Car charging plan', 'block'],
  ['Car on solar', 'square'],
  ['Car powers home', 'square'],
  ['Now', 'hairline'],
];

function renderStrip(currency: 'EUR' | 'UAH' = 'EUR') {
  const slow = mockSlow();
  return render(<DayStrip now={FIXTURE_TS} offset={180} currency={currency} forecast={slow.forecast} plan={slow.plan} actual={[]} />);
}

describe('DayStrip legend', () => {
  it('lists every series with the swatch shape that matches its mark', () => {
    expect(STRIP_LEGEND.map((i) => [i.label, i.shape ?? 'square'])).toEqual(EXPECTED);
    renderStrip();
    const legend = screen.getByRole('list', { name: 'Legend' });
    const items = within(legend).getAllByRole('listitem');
    expect(items.map((li) => li.textContent)).toEqual(EXPECTED.map(([label]) => label));
    for (const [i, li] of items.entries()) {
      expect(li.querySelector('[data-shape]')?.getAttribute('data-shape'), li.textContent ?? '').toBe(EXPECTED[i]?.[1]);
    }
  });

});

describe('DayStrip with a measured width', () => {
  const sizes = { clientWidth: 900 };
  beforeAll(() => {
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => sizes.clientWidth });
  });
  afterAll(() => {
    Reflect.deleteProperty(HTMLElement.prototype, 'clientWidth');
  });

  it('draws plan blocks with the solid top edge their swatch shows, unlike the pale price washes', () => {
    renderStrip();
    const chart = screen.getByTestId('day-strip-chart');
    const edges = chart.querySelectorAll('[data-testid="plan-edge"]');
    expect(edges.length).toBeGreaterThan(0);
    const battery = STRIP_LEGEND.find((i) => i.key === 'battPlan');
    const cheap = STRIP_LEGEND.find((i) => i.key === 'cheap');
    expect(battery?.edge).toBe('var(--color-battery)');
    expect(cheap?.edge).toBeUndefined();
    expect(battery?.color).not.toBe(cheap?.color);
  });

  it('sits below the chart, not in the card header', () => {
    renderStrip();
    const card = screen.getByTestId('day-strip');
    const legend = within(card).getByRole('list', { name: 'Legend' });
    const chart = within(card).getByTestId('day-strip-chart');
    expect(chart.compareDocumentPosition(legend) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('labels the price lane with ticks and the local unit', () => {
    renderStrip('EUR');
    const chart = screen.getByTestId('day-strip-chart');
    expect(chart.textContent).toMatch(/c\/kWh/);
    expect(chart.querySelectorAll('[data-testid="price-tick"]').length).toBeGreaterThanOrEqual(2);
    cleanup();
    renderStrip('UAH');
    expect(screen.getByTestId('day-strip-chart').textContent).toMatch(/₴\/kWh/);
  });
});
