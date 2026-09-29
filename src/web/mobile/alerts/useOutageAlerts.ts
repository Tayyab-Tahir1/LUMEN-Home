// Watches the live snapshot for grid down / restored / storm-watch transitions and pushes a banner (./alertStore)
// plus, on a grid drop, a vibration. Mirrors the desktop's toast triggers (../../desktop/useLiveToasts.ts), which
// push into a zustand store from an effect the same way; that keeps this hook clear of React `useState` setters,
// so an external change (the WebSocket-driven snapshot) drives a one-shot side effect the way effects are meant to.
import { useCallback, useEffect, useRef } from 'react';
import type { SimSnapshot } from '../../../shared/contract';
import { localClock } from '../../../shared/format';
import { dismissAlert, showAlert, type OutageAlert } from './alertStore';

const AUTO_DISMISS_MS = 7000;
const VIBRATE_PATTERN: number[] = [200, 100, 200];

function vibrate(): void {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
  try {
    navigator.vibrate(VIBRATE_PATTERN);
  } catch {
    // Vibration can be blocked (no user gesture, permission, unsupported hardware); the banner still shows.
  }
}

export function useOutageAlerts(snap: SimSnapshot | null): void {
  const gridUp = useRef<boolean | null>(null);
  const stormEta = useRef<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const raise = useCallback((next: OutageAlert): void => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
    showAlert(next);
    if (!next.sticky) {
      timer.current = setTimeout(() => {
        dismissAlert();
        timer.current = null;
      }, AUTO_DISMISS_MS);
    }
  }, []);

  const up = snap?.grid.up ?? null;
  useEffect(() => {
    if (up === null) return;
    const was = gridUp.current;
    gridUp.current = up;
    if (was === null || was === up) return;
    if (!up) {
      vibrate();
      raise({ tone: 'crit', title: 'Grid is down', text: 'Running on battery and solar. Everything important stays on.', sticky: true });
    } else {
      raise({ tone: 'good', title: 'Grid restored', text: 'Back on the grid. Paused loads are coming back on.', sticky: false });
    }
  }, [up, raise]);

  const eta = snap?.grid.storm?.eta_ms ?? null;
  const offset = snap?.utcOffset_min ?? 0;
  useEffect(() => {
    const was = stormEta.current;
    stormEta.current = eta;
    if (was === null && eta !== null) {
      raise({ tone: 'warn', title: `Storm expected at ${localClock(eta, offset)}`, text: 'Storm Guard is filling the battery and the car.', sticky: false });
    }
  }, [eta, offset, raise]);

  useEffect(() => {
    const t = timer;
    return () => {
      if (t.current !== null) clearTimeout(t.current);
    };
  }, []);
}
