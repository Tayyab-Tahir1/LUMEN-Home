// Scene colours. Building = warm neutrals, three tones per surface (light top, mid front, shade side), 1 px darker edges.
// Energy objects carry their source colour. Dusk and night tint the neutrals; energy objects stay readable. A grid
// outage does not change the scene's light: only the grid parts show it (Cables, GridPoleArt, MeterArt, HubArt).
import type { Weather } from '../../../shared/contract';
import { mixHex } from '../../app/brand/sky';

export type SceneMode = 'day' | 'dusk' | 'night';

const DAY = {
  // Garden: grass kept a step below the source colours in saturation, so solar gold and battery green still pop.
  lawn: '#8DBF6A', lawnEdgeL: '#7BAE5B', lawnEdgeR: '#8C7258', lawnLine: '#84B763', grassShade: '#6A9B4E', tuft: '#5E8C45',
  soil: '#8A6B52', soilEdge: '#6E5440', gravel: '#DCD5C8', stone: '#C4BAAB', stoneEdge: '#A39888',
  hedge: '#6E9A55', hedgeTop: '#83AE66', hedgeShade: '#557D42', bloomA: '#E8B7C3', bloomB: '#F3DFA0', bloomC: '#C7B8E2',
  paving: '#ECE6DB', pavingEdge: '#D6CCBC', street: '#CFC9BE', streetEdgeL: '#B9B1A4', streetLine: '#F4F0E8', curb: '#E3DCD0',
  wallFront: '#F1EADF', wallSide: '#DED3C3', wallEdge: '#B8AC9A', plinth: '#D2C7B6', band: '#E4DBCD',
  garageFront: '#E9E1D4', garageTop: '#CFC5B6', garageEdge: '#B3A796', garageDoor: '#DCD3C5', garageDoorLine: '#C4B8A7',
  roofFront: '#8F877D', roofBack: '#7C746B', roofFascia: '#5E5750', roofEdge: '#4E4842', ridge: '#6E675F',
  trim: '#FBF8F3', glass: '#B7CAD4', glassHi: '#D9E6EC', door: '#9C7458', doorEdge: '#7A5A44',
  foliage: '#A3C080', foliageMid: '#8BAA6C', foliageShade: '#6E8D58', trunk: '#8A735E',
  pole: '#9A8F82', poleShade: '#7D7368', wire: '#6F6862',
  unit: '#F3F1ED', unitSide: '#DDD9D1', unitEdge: '#B9B3A8', grille: '#8E887E',
  conduit: '#BDB2A3', conduitEdge: '#857A6D',
  snow: '#F4F7FA', snowShade: '#D3DDE7', snowEdge: '#B7C3D0',
  // Piled snow, three tones: sunlit top, mid face, blue-grey shadow side; plus the soft shadow it casts.
  snowLit: '#FFFFFF', snowMid: '#EEF3F8', snowShadow: '#CBD8E6', snowCast: '#9FB0C4',
  shadow: 'rgba(60, 48, 32, 0.14)',
};

export type ScenePalette = typeof DAY;

const TINT: Record<Exclude<SceneMode, 'day'>, { color: string; k: number }> = {
  dusk: { color: '#8C5A4A', k: 0.16 },
  night: { color: '#182236', k: 0.62 },
};

function tint(p: ScenePalette, color: string, k: number): ScenePalette {
  const out = { ...p };
  for (const key of Object.keys(p) as Array<keyof ScenePalette>) {
    const v = p[key];
    if (v.startsWith('#')) out[key] = mixHex(v, color, k);
  }
  return out;
}

/** Snow stays a step brighter than the other surfaces after dark: it catches what light there is. */
type SnowKey = 'snow' | 'snowShade' | 'snowEdge' | 'snowLit' | 'snowMid' | 'snowShadow' | 'snowCast';
function moonlitSnow(color: string, k: number): Pick<ScenePalette, SnowKey> {
  return {
    snow: mixHex(DAY.snow, color, k), snowShade: mixHex(DAY.snowShade, color, k + 0.08), snowEdge: mixHex(DAY.snowEdge, color, k + 0.12),
    snowLit: mixHex(DAY.snowLit, color, k), snowMid: mixHex(DAY.snowMid, color, k + 0.06), snowShadow: mixHex(DAY.snowShadow, color, k + 0.12),
    snowCast: mixHex(DAY.snowCast, color, k + 0.16),
  };
}

export const PALETTES: Record<SceneMode, ScenePalette> = {
  day: DAY,
  dusk: tint(DAY, TINT.dusk.color, TINT.dusk.k),
  // Conduits stay a step lighter than the darkened walls so the wiring still reads after dark.
  night: { ...tint(DAY, TINT.night.color, TINT.night.k), ...moonlitSnow(TINT.night.color, 0.42), conduit: '#8F8982', conduitEdge: '#3B3E46', shadow: 'rgba(0, 0, 0, 0.22)' },
};

/** Energy-object tones (light / mid / shade / edge). Fixed source hues; never decorative. */
export const ENERGY = {
  battery: { light: '#5ED3A6', mid: '#199E70', shade: '#12795A', edge: '#0C5A42' },
  ev: { light: '#86B8F2', mid: '#3987E5', shade: '#2A69BA', edge: '#1D4E8C', glass: '#26344A', glassHi: '#3B4D69' },
  // Graphite, not violet — CIEDE2000 vs EV blue was 1.9 for protanopes (docs/briefs/S3-fixes.md H2, tokens.css).
  grid: { light: '#A2AAB9', mid: '#6B7280', shade: '#4D5460', edge: '#353B45', off: '#8E8A9A', offEdge: '#5C5966' },
  pv: { frame: '#C98500', cell: '#2E3C54', cellHi: '#46597A', sheen: '#E3C766', snow: '#F1F4F7', snowShade: '#D5DDE6' },
  hub: { light: '#FFFFFF', mid: '#EEF2F4', shade: '#D5DCE1', edge: '#9AA6B0', led: '#8AD6EA' },
  window: { lit: '#FFD9A0', litHi: '#FFE9C6', dark: '#1E2633', dim: '#E8C590' },
};

/** Heavier weather dims the whole scene a little, so a sunlit house never sits under a storm sky. */
const WEATHER_DIM: Partial<Record<Weather, { color: string; k: number }>> = {
  overcast: { color: '#5A6570', k: 0.06 },
  rain: { color: '#3E4B5A', k: 0.16 },
  storm: { color: '#252D38', k: 0.3 },
};

const GARDEN_KEYS = ['lawn', 'lawnEdgeL', 'lawnLine', 'grassShade', 'tuft', 'hedge', 'hedgeTop', 'hedgeShade', 'foliage', 'foliageMid', 'foliageShade', 'bloomA', 'bloomB', 'bloomC'] as const;
/** Under a grey sky the garden loses colour first. */
const GARDEN_DULL: Partial<Record<Weather, number>> = { overcast: 0.14, rain: 0.26, storm: 0.3 };
const DULL_GREY = '#8E948A';

export function withWeather(p: ScenePalette, weather: Weather): ScenePalette {
  const dim = WEATHER_DIM[weather];
  const dimmed = dim ? tint(p, dim.color, dim.k) : p;
  const dull = GARDEN_DULL[weather];
  if (!dull) return dimmed;
  const out = { ...dimmed };
  for (const key of GARDEN_KEYS) out[key] = mixHex(dimmed[key], DULL_GREY, dull);
  return out;
}

/** Snow on the ground: the lawn and beds under a white field (the piles themselves are drawn by the snow layers). */
export function withSnow(p: ScenePalette): ScenePalette {
  return {
    ...p,
    lawn: p.snowMid, lawnLine: p.snowLit, lawnEdgeL: p.snowShadow, grassShade: p.snowShadow, tuft: mixHex(p.tuft, p.snowShadow, 0.45),
    curb: p.snowLit, soil: p.snowMid, soilEdge: p.snowShadow, gravel: p.snowMid,
  };
}

/** Scene mode from the sun alone: a grid outage keeps the real time of day. */
export function sceneMode(sunElev_deg: number): SceneMode {
  if (sunElev_deg <= -4) return 'night';
  if (sunElev_deg < 4) return 'dusk';
  return 'day';
}
