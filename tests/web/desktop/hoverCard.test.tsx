import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { mockSnapshot } from '../../../src/shared/fixtures';
import { houseHoverInfo } from '../../../src/web/components/flow-house/hoverInfo';
import { FlowHouse } from '../../../src/web/components/flow-house/FlowHouse';
import { placeCard } from '../../../src/web/components/ui/placeCard';
import { WeatherChip } from '../../../src/web/desktop/WeatherChip';

afterEach(cleanup);

describe('placeCard', () => {
  const bounds = { width: 800, height: 500 };
  const size = { width: 260, height: 110 };
  it('sits above the anchor, centred, when there is room', () => {
    expect(placeCard({ x: 400, y: 300 }, size, bounds)).toEqual({ left: 270, top: 178, below: false });
  });
  it('flips below near the top and stays inside the bounds', () => {
    const p = placeCard({ x: 790, y: 40, bottom: 80 }, size, bounds);
    expect(p.below).toBe(true);
    expect(p.top).toBe(92);
    expect(p.left + size.width).toBeLessThanOrEqual(bounds.width - 8);
    expect(placeCard({ x: 5, y: 300 }, size, bounds).left).toBe(8);
  });
  it('sits below-right of a cursor and flips at the right and bottom edges', () => {
    expect(placeCard({ x: 100, y: 100, pointer: true }, size, bounds)).toEqual({ left: 116, top: 120, below: true });
    const corner = placeCard({ x: 780, y: 480, pointer: true }, size, bounds);
    expect(corner).toEqual({ left: 780 - 16 - 260, top: 480 - 12 - 110, below: false });
  });
});

describe('houseHoverInfo', () => {
  it('describes the battery with its live value and meaning', () => {
    const snap = mockSnapshot();
    const info = houseHoverInfo('battery', snap);
    expect(info?.title).toBe('Battery');
    expect(info?.value).toMatch(/%/);
    expect(info?.meaning.length).toBeGreaterThan(10);
    expect(info?.action).toBe('Click for details');
  });
  it('covers every source, the hub and a room, and nothing for unknown ids', () => {
    const snap = mockSnapshot();
    for (const id of ['pv', 'battery', 'ev', 'grid', 'home', 'hub']) expect(houseHoverInfo(id, snap), id).not.toBeNull();
    expect(houseHoverInfo('hub', snap)?.action).toBeUndefined();
    expect(houseHoverInfo('nope', snap)).toBeNull();
  });
  it('says so when snow is on the panels', () => {
    const snap = mockSnapshot();
    const snowy = { ...snap, env: { ...snap.env, snowOnPanels: true } };
    expect(houseHoverInfo('pv', snowy)?.meaning).toMatch(/snow/i);
  });
});

describe('hover cards in the house', () => {
  const sizes = { clientWidth: 1100, clientHeight: 620 };
  beforeAll(() => {
    for (const [k, v] of Object.entries(sizes)) Object.defineProperty(HTMLElement.prototype, k, { configurable: true, get: () => v });
    vi.stubGlobal('ResizeObserver', class { observe(): void {} disconnect(): void {} unobserve(): void {} });
  });
  afterAll(() => {
    for (const k of Object.keys(sizes)) Reflect.deleteProperty(HTMLElement.prototype, k);
    vi.unstubAllGlobals();
  });

  it('shows the battery card on pointer hover and hides it on leave', () => {
    render(<FlowHouse snap={mockSnapshot()} onSelect={() => {}} variant="full" />);
    const battery = screen.getByTestId('house-battery');
    expect(battery.querySelector('title')).toBeNull();
    expect(battery.getAttribute('aria-label')).toMatch(/Battery/);
    act(() => fireEvent.pointerEnter(battery));
    expect(screen.getByTestId('hover-card').textContent).toMatch(/Battery/);
    act(() => fireEvent.pointerLeave(battery));
    expect(screen.queryByTestId('hover-card')).toBeNull();
  });

  /** jsdom never matches :focus-visible; stand in for the browser's keyboard-vs-mouse heuristic. */
  const focusVisible = (visible: boolean) =>
    vi.spyOn(Element.prototype, 'matches').mockImplementation(function (this: Element, sel: string) {
      return sel === ':focus-visible' ? visible : false;
    });

  it('shows the card on keyboard focus, and Escape dismisses it', () => {
    const spy = focusVisible(true);
    render(<FlowHouse snap={mockSnapshot()} onSelect={() => {}} variant="full" />);
    fireEvent.keyDown(document, { key: 'Tab' });
    act(() => screen.getByTestId('house-pv').dispatchEvent(new FocusEvent('focusin', { bubbles: true })));
    expect(screen.getByTestId('hover-card').textContent).toMatch(/Solar/);
    act(() => fireEvent.keyDown(document, { key: 'Escape' }));
    expect(screen.queryByTestId('hover-card')).toBeNull();
    spy.mockRestore();
  });

  it('does not show a card for the focus a mouse click or a closing drawer leaves behind', () => {
    const spy = focusVisible(false);
    render(<FlowHouse snap={mockSnapshot()} onSelect={() => {}} variant="full" />);
    act(() => screen.getByTestId('house-battery').dispatchEvent(new FocusEvent('focusin', { bubbles: true })));
    expect(screen.queryByTestId('hover-card')).toBeNull();
    spy.mockRestore();
    // Escape closes a drawer and the browser restores focus with :focus-visible set; that is not navigation either.
    const visible = focusVisible(true);
    fireEvent.keyDown(document, { key: 'Escape' });
    act(() => screen.getByTestId('house-battery').dispatchEvent(new FocusEvent('focusin', { bubbles: true })));
    expect(screen.queryByTestId('hover-card')).toBeNull();
    visible.mockRestore();
  });

  it('badges show their card on hover', () => {
    render(<FlowHouse snap={mockSnapshot()} onSelect={() => {}} variant="full" />);
    act(() => fireEvent.pointerEnter(screen.getByTestId('badge-grid')));
    expect(screen.getByTestId('hover-card').textContent).toMatch(/Grid/);
  });
});

describe('header weather chip', () => {
  it('shows condition, temperature and solar share on hover and focus, without a native title', () => {
    const snap = mockSnapshot();
    render(<WeatherChip snap={{ ...snap, weather: 'rain', env: { ...snap.env, clearness: 0.31 } }} />);
    const chip = screen.getByTestId('weather-chip');
    expect(chip.getAttribute('title')).toBeNull();
    act(() => fireEvent.pointerEnter(chip));
    const card = screen.getByTestId('hover-card');
    expect(card.textContent).toMatch(/Rain/);
    expect(card.textContent).toMatch(/31\s?%/);
    act(() => fireEvent.pointerLeave(chip));
    expect(screen.queryByTestId('hover-card')).toBeNull();
    const spy = vi.spyOn(Element.prototype, 'matches').mockImplementation((sel: string) => sel === ':focus-visible');
    fireEvent.keyDown(document, { key: 'Tab' });
    act(() => chip.focus());
    expect(screen.getByTestId('hover-card')).toBeTruthy();
    act(() => fireEvent.keyDown(chip, { key: 'Escape' }));
    expect(screen.queryByTestId('hover-card')).toBeNull();
    spy.mockRestore();
  });
});
