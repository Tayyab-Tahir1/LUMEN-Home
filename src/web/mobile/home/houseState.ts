// Maps a live snapshot to the house figure's visual state: day/dusk/night art, lit windows, island glow, snow on
// the roof, the car on the driveway (or not), V2H, and the wall battery's fill level.
import type { SimSnapshot } from '../../../shared/contract';
import { MIN_FLOW_KW } from './flowGeometry';

export type HouseTone = 'day' | 'dusk' | 'night';

export interface HouseState {
  tone: HouseTone;
  windowsLit: boolean;
  island: boolean;
  snow: boolean;
  carHome: boolean;
  v2h: boolean;
  /** Wall-battery fill, 0–1, straight from SoC. */
  batteryFill: number;
}

/** Sun elevations (degrees) bounding twilight — the same ±6° band the ambient sky blends across. */
const DAY_ABOVE = 6;
const NIGHT_BELOW = -6;
/** Windows light up a little before the sun actually sets, as people switch lamps on. */
const LAMPS_BELOW = 4;

export function houseState(snap: SimSnapshot): HouseState {
  const elev = snap.env.sunElev_deg;
  const tone: HouseTone = elev >= DAY_ABOVE ? 'day' : elev <= NIGHT_BELOW ? 'night' : 'dusk';
  return {
    tone,
    windowsLit: elev < LAMPS_BELOW,
    island: !snap.grid.up,
    // Snow lying on the panels (the engine's own flag), which can outlast the snowfall itself.
    snow: snap.env.snowOnPanels,
    carHome: snap.ev.plugged,
    v2h: snap.ev.plugged && snap.ev.kW < -MIN_FLOW_KW,
    batteryFill: Math.max(0, Math.min(1, snap.battery.soc_pct / 100)),
  };
}
