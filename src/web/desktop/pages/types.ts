import type { SimSlowState, SimSnapshot } from '../../../shared/contract';

/** Every desktop page gets the latest snapshot (4 Hz) and slow state; the shell guarantees both exist. */
export interface PageProps {
  snap: SimSnapshot;
  slow: SimSlowState;
}
