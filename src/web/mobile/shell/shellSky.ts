import type { SimSnapshot } from '../../../shared/contract';
import { skyFor, type Sky } from '../../app/brand/sky';

/** The phone's sky follows the real sun and weather, outage or not: island mode shows through the alert banner,
 *  the "Grid down" chip, the dashed service drop and the backup accent, never by darkening a daytime scene. */
export function shellSky(snap: Pick<SimSnapshot, 'env' | 'localHour' | 'weather'>): Sky {
  return skyFor(snap.env.sunElev_deg, snap.localHour, false, snap.weather);
}
