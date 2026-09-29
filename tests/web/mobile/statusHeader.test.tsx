import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { mockSlow, mockSnapshot } from '../../../src/shared/fixtures';
import { useCollapsingHeader } from '../../../src/web/mobile/shell/useCollapsingHeader';
import { LargeTitle, StatusHeader } from '../../../src/web/mobile/StatusHeader';

afterEach(cleanup);

describe('Status header', () => {
  it('shows the mark, live clock and grid badge; the title only once compact', () => {
    render(<StatusHeader snap={mockSnapshot()} state="normal" title="Home" compact={false} />);
    expect(screen.getByTestId('lumen-mark')).toBeTruthy();
    expect(screen.getByTestId('live-clock').textContent).toMatch(/^\d{2}:\d{2}$/);
    expect(screen.getByTestId('grid-badge').textContent).toContain('Grid-connected');
    expect(screen.getByTestId('compact-bar').getAttribute('data-compact')).toBe('false');
    expect(screen.getByText('Home').getAttribute('aria-hidden')).toBe('true');
  });

  it('labels island mode', () => {
    render(<StatusHeader snap={mockSnapshot()} state="island" title="Home" compact={false} />);
    expect(screen.getByTestId('grid-badge').textContent).toContain('Island mode');
  });

  it('puts the family name under the large title', () => {
    const slow = mockSlow();
    render(<LargeTitle title="Home" subtitle={slow.household.family} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Home' })).toBeTruthy();
    expect(screen.getByText(slow.household.family)).toBeTruthy();
  });
});

function Harness({ page }: { page: string }) {
  const { compact, onScroll } = useCollapsingHeader(page);
  return (
    <>
      <StatusHeader snap={mockSnapshot()} state="normal" title={page} compact={compact} />
      <main data-testid="page" onScroll={onScroll} />
    </>
  );
}

describe('Collapsing header', () => {
  it('turns compact when the page scrolls past the large title, and back at the top', () => {
    render(<Harness page="Energy" />);
    const bar = screen.getByTestId('compact-bar');
    const page = screen.getByTestId('page');
    expect(bar.getAttribute('data-compact')).toBe('false');
    fireEvent.scroll(page, { target: { scrollTop: 120 } });
    expect(bar.getAttribute('data-compact')).toBe('true');
    expect(bar.className).toContain('is-compact');
    fireEvent.scroll(page, { target: { scrollTop: 0 } });
    expect(bar.getAttribute('data-compact')).toBe('false');
  });

  it('starts expanded again on a new page', () => {
    const { rerender } = render(<Harness page="Energy" />);
    fireEvent.scroll(screen.getByTestId('page'), { target: { scrollTop: 120 } });
    expect(screen.getByTestId('compact-bar').getAttribute('data-compact')).toBe('true');
    rerender(<Harness page="Bill" />);
    expect(screen.getByTestId('compact-bar').getAttribute('data-compact')).toBe('false');
  });
});

describe('Large title weather pill', () => {
  it('sits beside the title with the condition and temperature', async () => {
    const { WeatherPill } = await import('../../../src/web/mobile/home/WeatherPill');
    const snap = mockSnapshot();
    render(<LargeTitle title="Home" subtitle="x" aside={<WeatherPill snap={{ ...snap, weather: 'rain', env: { ...snap.env, ambient_C: 4.4 } }} />} />);
    const pill = screen.getByTestId('weather-pill');
    expect(pill.getAttribute('data-kind')).toBe('rain');
    expect(pill.textContent).toContain('4°');
    expect(pill.getAttribute('aria-label')).toBe('Rain, 4 degrees');
  });
});
