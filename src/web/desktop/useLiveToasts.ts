// Toasts for things the household should notice: new alert decisions, grid down / restored, storm warnings.
// A grid change waits briefly so it does not duplicate the engine's own outage / restore alert.
import { useEffect, useRef } from 'react';
import type { SimSlowState, SimSnapshot } from '../../shared/contract';
import { localClock } from '../../shared/format';
import { pushToast } from '../components/ui/toast';
import { stormUnderWay } from './lib/storm';

const GRID_TOAST_DELAY_MS = 1500;

export function useLiveToasts(snap: SimSnapshot | null, slow: SimSlowState | null): void {
  const seen = useRef<Set<string> | null>(null);
  const lastGridAlert = useRef(0);
  const gridUp = useRef<boolean | null>(null);
  const storm = useRef<boolean | null>(null);

  const decisions = slow?.decisions;
  useEffect(() => {
    if (!decisions) return;
    if (seen.current === null) {
      seen.current = new Set(decisions.map((d) => d.id));
      return;
    }
    for (const d of [...decisions].reverse()) {
      if (seen.current.has(d.id)) continue;
      seen.current.add(d.id);
      if (d.severity !== 'alert' && d.kind !== 'grid_restored') continue;
      if (d.kind === 'outage' || d.kind === 'grid_restored') lastGridAlert.current = Date.now();
      pushToast({ tone: d.kind === 'grid_restored' ? 'good' : 'crit', title: d.title, text: d.text });
    }
  }, [decisions]);

  const up = snap?.grid.up;
  useEffect(() => {
    if (up === undefined) return;
    const changed = gridUp.current !== null && gridUp.current !== up;
    gridUp.current = up;
    if (!changed) return;
    const t = setTimeout(() => {
      if (Date.now() - lastGridAlert.current < GRID_TOAST_DELAY_MS * 2) return;
      if (up) pushToast({ tone: 'good', title: 'Grid restored', text: 'Back on the grid. Loads that were paused are coming back on.' });
      else pushToast({ tone: 'crit', title: 'Grid is down — island mode', text: 'Your home is running on its own power. Everything important stays on.' });
    }, GRID_TOAST_DELAY_MS);
    return () => clearTimeout(t);
  }, [up]);

  const stormEta = snap?.grid.storm?.eta_ms ?? null;
  const offset = snap?.utcOffset_min ?? 0;
  const simNow = snap?.ts_ms ?? 0;
  useEffect(() => {
    if (up === undefined) return;
    const now = stormEta !== null;
    if (storm.current === false && stormEta !== null) {
      const title = stormUnderWay(stormEta, simNow) ? 'Storm under way' : `Storm expected at ${localClock(stormEta, offset)}`;
      pushToast({ tone: 'warn', title, text: 'Storm Guard is filling the battery and the car now.' });
    }
    storm.current = now;
  }, [stormEta, up, offset, simNow]);
}
