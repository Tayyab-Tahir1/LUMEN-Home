// Home state drives the mark core, the header badge and the ambient skin (brand-guidelines "Home State").
import type { SimSnapshot } from '../../shared/contract';

export type HomeState = 'normal' | 'watch' | 'island' | 'restored';

export const HOME_STATE_CORE: Record<HomeState, string> = {
  normal: '#8AD6EA',
  watch: '#FAB219',
  island: '#E0474A',
  restored: '#2FA84F',
};

export const HOME_STATE_LABEL: Record<HomeState, string> = {
  normal: 'Grid-connected',
  watch: 'Storm watch',
  island: 'Island mode',
  restored: 'Grid restored',
};

/** How long the "restored" state lingers after the grid returns (wall time). */
export const RESTORED_HOLD_MS = 60_000;

export function homeStateOf(snap: SimSnapshot | null, restoredAtWall_ms: number | null, nowWall_ms: number): HomeState {
  if (!snap) return 'normal';
  if (!snap.grid.up) return 'island';
  if (restoredAtWall_ms !== null && nowWall_ms - restoredAtWall_ms < RESTORED_HOLD_MS) return 'restored';
  if (snap.grid.storm) return 'watch';
  return 'normal';
}
