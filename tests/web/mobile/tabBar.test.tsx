import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { memoryLocation } from 'wouter/memory-location';
import { Router } from 'wouter';
import { TabBar } from '../../../src/web/mobile/TabBar';

afterEach(cleanup);

function renderAt(path: string) {
  const { hook } = memoryLocation({ path });
  render(
    <Router hook={hook}>
      <TabBar />
    </Router>,
  );
}

describe('Tab bar', () => {
  it('renders all five tabs and marks Home active on the nested root', () => {
    render(<TabBar />);
    for (const label of ['home', 'energy', 'bill', 'backup', 'ask']) {
      expect(screen.getByTestId(`tab-${label}`)).toBeTruthy();
    }
    expect(screen.getByTestId('tab-home').getAttribute('aria-current')).toBe('page');
    expect(screen.getByTestId('tab-energy').getAttribute('aria-current')).toBeNull();
    expect(screen.getByTestId('tab-ask').getAttribute('href')).toBe('/ask');
  });

  it('draws the filled pill and filled icon only behind the active tab', () => {
    renderAt('/bill');
    expect(screen.getAllByTestId('tab-pill')).toHaveLength(1);
    const bill = screen.getByTestId('tab-bill');
    expect(within(bill).getByTestId('tab-pill')).toBeTruthy();
    expect(bill.querySelector('svg')?.getAttribute('data-variant')).toBe('filled');
    expect(screen.getByTestId('tab-home').querySelector('svg')?.getAttribute('data-variant')).toBe('duo');
  });
});
