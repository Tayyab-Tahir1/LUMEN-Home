import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SimSnapshot } from '../../../src/shared/contract';
import { mockSnapshot } from '../../../src/shared/fixtures';
import { HeroNotice } from '../../../src/web/desktop/home/HeroNotice';
import { baseNotice, eventBetween, factsOf, NOTICE_OPEN_MS, STORY_OPEN_MS } from '../../../src/web/desktop/home/noticeContent';
import { useNoticeTimer } from '../../../src/web/desktop/home/useHeroNotice';

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const advance = (ms: number): void => {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
};

describe('notice timer', () => {
  it('opens on an event and folds after 6 s', () => {
    const { result } = renderHook(() => useNoticeTimer(0, NOTICE_OPEN_MS, false));
    expect(result.current.expanded).toBe(true);
    advance(NOTICE_OPEN_MS - 1);
    expect(result.current.expanded).toBe(true);
    advance(1);
    expect(result.current.expanded).toBe(false);
  });

  it('a click reopens it, and it folds again by itself', () => {
    const { result } = renderHook(() => useNoticeTimer(0, NOTICE_OPEN_MS, false));
    advance(NOTICE_OPEN_MS);
    act(() => result.current.toggle());
    expect(result.current.expanded).toBe(true);
    advance(NOTICE_OPEN_MS);
    expect(result.current.expanded).toBe(false);
  });

  it('hover pauses the fold; leaving restarts the countdown', () => {
    const { result } = renderHook(() => useNoticeTimer(0, NOTICE_OPEN_MS, false));
    advance(3_000);
    act(() => result.current.pause());
    advance(20_000);
    expect(result.current.expanded).toBe(true);
    act(() => result.current.resume());
    advance(NOTICE_OPEN_MS - 1);
    expect(result.current.expanded).toBe(true);
    advance(1);
    expect(result.current.expanded).toBe(false);
  });

  it('a new event reopens a folded notice and restarts the countdown', () => {
    const { result, rerender } = renderHook(({ id }) => useNoticeTimer(id, NOTICE_OPEN_MS, false), { initialProps: { id: 0 } });
    advance(NOTICE_OPEN_MS);
    expect(result.current.expanded).toBe(false);
    rerender({ id: 1 });
    expect(result.current.expanded).toBe(true);
    advance(NOTICE_OPEN_MS);
    expect(result.current.expanded).toBe(false);
  });

  it('stays open with the hold flag', () => {
    const { result } = renderHook(() => useNoticeTimer(0, NOTICE_OPEN_MS, true));
    advance(60_000);
    expect(result.current.expanded).toBe(true);
  });
});

function island(snap: SimSnapshot): SimSnapshot {
  return { ...snap, grid: { ...snap.grid, up: false, outage: { id: 'o1', start_ms: snap.ts_ms, restoreEta_ms: snap.ts_ms + 4 * 3_600_000, cause: 'manual' } } };
}

describe('what counts as news', () => {
  const snap = mockSnapshot();
  const facts = (s: SimSnapshot, caption = '') => factsOf(baseNotice(s, []), s, caption ? { story: 'tallinn_winter_blackout', step: 2, total: 9, caption } : null);

  it('the grid going down opens the island notice; coming back is a one-off "Grid restored"', () => {
    const down = island(snap);
    const e = eventBetween(facts(snap), facts(down), baseNotice(down, []), down, null);
    expect(e?.notice.kind).toBe('island');
    expect(e?.notice.eyebrow).toMatch(/^Island mode since \d\d:\d\d · grid back at \d\d:\d\d$/);
    const back = eventBetween(facts(down), facts(snap), baseNotice(snap, []), snap, null);
    expect(back?.notice.kind).toBe('restored');
    expect(back?.transient).toBe(true);
  });

  it('a weather change and a story caption are news; the flow sentence changing is not', () => {
    const rain = { ...snap, weather: 'rain' as const };
    expect(eventBetween(facts(snap), facts(rain), baseNotice(rain, []), rain, null)?.notice.eyebrow).toBe('Weather · Rain');
    const story = { story: 'tallinn_winter_blackout' as const, step: 2, total: 9, caption: 'The storm arrives' };
    const e = eventBetween(facts(snap), facts(snap, story.caption), baseNotice(snap, []), snap, story);
    expect(e).toMatchObject({ notice: { kind: 'story', text: 'The storm arrives' }, openMs: STORY_OPEN_MS });
    const same = { ...facts(snap), baseKey: 'normal' };
    expect(eventBetween(same, same, baseNotice(snap, []), snap, null)).toBeNull();
  });
});

describe('HeroNotice', () => {
  it('opens with the message, folds into a pill after 6 s, reopens on click and folds on Escape', () => {
    render(<HeroNotice snap={island(mockSnapshot())} decisions={[]} />);
    const notice = screen.getByTestId('hero-notice');
    expect(notice.getAttribute('data-state')).toBe('expanded');
    expect(screen.getByTestId('hero-status').textContent).toMatch(/Island mode since/);
    expect(screen.getByTestId('hero-notice-live').getAttribute('aria-live')).toBe('polite');
    advance(NOTICE_OPEN_MS);
    expect(notice.getAttribute('data-state')).toBe('collapsed');
    const pill = screen.getByTestId('hero-notice-pill');
    expect(pill.textContent).toBe('Island mode');
    expect(pill.className).toContain('hero-notice-pill-island');
    expect(pill.getAttribute('aria-expanded')).toBe('false');
    expect(pill.getAttribute('aria-label')).toMatch(/^Island mode since .*: On battery and solar/);
    fireEvent.click(pill);
    expect(notice.getAttribute('data-state')).toBe('expanded');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(notice.getAttribute('data-state')).toBe('collapsed');
  });
});
