import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SimSnapshot } from '../../../src/shared/contract';
import { mockSnapshot } from '../../../src/shared/fixtures';
import { useAlertStore } from '../../../src/web/mobile/alerts/alertStore';
import { useOutageAlerts } from '../../../src/web/mobile/alerts/useOutageAlerts';

function withGrid(up: boolean, storm: SimSnapshot['grid']['storm'] = null): SimSnapshot {
  const snap = mockSnapshot();
  return { ...snap, grid: { ...snap.grid, up, storm } };
}

beforeEach(() => {
  useAlertStore.setState({ alert: null });
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('useOutageAlerts', () => {
  it('raises nothing on the first snapshot (no transition witnessed yet)', () => {
    renderHook(({ snap }: { snap: SimSnapshot }) => useOutageAlerts(snap), { initialProps: { snap: withGrid(true) } });
    expect(useAlertStore.getState().alert).toBeNull();
  });

  it('raises a sticky crit alert and vibrates when the grid drops', () => {
    const vibrate = vi.fn();
    Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true });
    const { rerender } = renderHook(({ snap }: { snap: SimSnapshot }) => useOutageAlerts(snap), { initialProps: { snap: withGrid(true) } });
    rerender({ snap: withGrid(false) });
    const alert = useAlertStore.getState().alert;
    expect(alert?.tone).toBe('crit');
    expect(alert?.sticky).toBe(true);
    expect(vibrate).toHaveBeenCalledWith([200, 100, 200]);
  });

  it('raises a non-sticky good alert that auto-dismisses when the grid returns', () => {
    const { rerender } = renderHook(({ snap }: { snap: SimSnapshot }) => useOutageAlerts(snap), { initialProps: { snap: withGrid(false) } });
    rerender({ snap: withGrid(true) });
    expect(useAlertStore.getState().alert?.tone).toBe('good');
    act(() => {
      vi.advanceTimersByTime(8000);
    });
    expect(useAlertStore.getState().alert).toBeNull();
  });

  it('raises a storm-watch alert once a storm appears on the forecast', () => {
    const base = withGrid(true);
    const { rerender } = renderHook(({ snap }: { snap: SimSnapshot }) => useOutageAlerts(snap), { initialProps: { snap: base } });
    rerender({ snap: withGrid(true, { eta_ms: base.ts_ms + 3_600_000, guard: 'idle' }) });
    expect(useAlertStore.getState().alert?.tone).toBe('warn');
  });
});
