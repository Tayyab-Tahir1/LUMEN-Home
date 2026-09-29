import { homeStateOf, type HomeState } from './homeState';
import { useLive } from './store';

/** Current home state from the live store ("restored" lingers 60 s after the grid returns). */
export function useHomeState(): HomeState {
  return useLive((s) => homeStateOf(s.snap, s.restoredAt, s.lastSnapAt));
}
