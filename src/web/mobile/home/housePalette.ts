// Colours for the illustrated house, per time of day. Flat and warm: two or three tones per surface, drawn from
// the brand's warm neutrals (#FAF7F2 / #1D1A17 family), the copper door and the fixed source colours only where
// a part IS that source (battery fill, charger light). Night art is darker, never inverted.
import type { HouseTone } from './houseState';

export interface HousePalette {
  ground: string;
  groundEdge: string;
  drive: string;
  wall: string;
  wallShade: string;
  trim: string;
  roof: string;
  roofEdge: string;
  panel: string;
  panelLine: string;
  door: string;
  doorShade: string;
  windowPane: string;
  annex: string;
  annexRoof: string;
  wood: string;
  woodDark: string;
  metal: string;
  casing: string;
  casingShade: string;
  carBody: string;
  carShade: string;
  carGlass: string;
  tyre: string;
  rim: string;
  heatPump: string;
  heatPumpGrille: string;
  track: string;
  shadow: string;
}

const DAY: HousePalette = {
  ground: '#E9E1D3',
  groundEdge: '#D6C9B5',
  drive: '#DCD3C5',
  wall: '#F7ECDF',
  wallShade: '#E8D6C1',
  trim: '#FFFFFF',
  roof: '#4B403A',
  roofEdge: '#3A312C',
  panel: '#1F3A5C',
  panelLine: '#3D6594',
  door: '#C9622A',
  doorShade: '#A64E1F',
  windowPane: '#CFE2EC',
  annex: '#EBDFD0',
  annexRoof: '#6A5D54',
  wood: '#8A6D52',
  woodDark: '#6E5541',
  metal: '#8B8F95',
  casing: '#FFFFFF',
  casingShade: '#E4E7EA',
  carBody: '#46505E',
  carShade: '#353D49',
  carGlass: '#A9BED2',
  tyre: '#1D1A17',
  rim: '#BCC2CA',
  heatPump: '#F4F3F0',
  heatPumpGrille: '#B7B1A8',
  track: '#D9D2C7',
  shadow: 'rgb(29 26 23 / 0.14)',
};

const DUSK: HousePalette = {
  ...DAY,
  ground: '#DDC7B2',
  groundEdge: '#C7AE97',
  drive: '#D2BCA7',
  wall: '#EFD6BF',
  wallShade: '#DDBFA4',
  roof: '#3C322E',
  roofEdge: '#2E2623',
  panel: '#1B3150',
  annex: '#E0C8B2',
  windowPane: '#B9C6D0',
  carGlass: '#8FA2B6',
  track: '#CDBFB0',
  shadow: 'rgb(29 26 23 / 0.18)',
};

const NIGHT: HousePalette = {
  ground: '#1E2634',
  groundEdge: '#161D29',
  drive: '#232C3B',
  wall: '#3C4455',
  wallShade: '#323949',
  trim: '#4E5668',
  roof: '#1A1F29',
  roofEdge: '#12161E',
  panel: '#13243B',
  panelLine: '#2A4467',
  door: '#8E4827',
  doorShade: '#733A1F',
  windowPane: '#1E2633',
  annex: '#353D4D',
  annexRoof: '#232936',
  wood: '#51453A',
  woodDark: '#40372F',
  metal: '#626874',
  casing: '#C9CED6',
  casingShade: '#A9B0BA',
  carBody: '#2C343F',
  carShade: '#232933',
  carGlass: '#44536A',
  tyre: '#0E1117',
  rim: '#6F7783',
  heatPump: '#8C929C',
  heatPumpGrille: '#636A75',
  track: '#465064',
  shadow: 'rgb(0 0 0 / 0.3)',
};

/** Snow whitens the roof, the panels and the ground whatever the hour. */
const SNOW_DAY = { roof: '#F3F6F9', roofEdge: '#D5DEE7', panel: '#E9EEF3', panelLine: '#CBD6E1', ground: '#EEF1F4', groundEdge: '#D3DBE3', drive: '#E4E9EE' };
const SNOW_NIGHT = { roof: '#C9D3DE', roofEdge: '#A7B4C3', panel: '#BCC7D3', panelLine: '#A2AFBE', ground: '#8E9AAB', groundEdge: '#768396', drive: '#7F8B9C' };

export function housePalette(tone: HouseTone, snow: boolean): HousePalette {
  const base = tone === 'day' ? DAY : tone === 'dusk' ? DUSK : NIGHT;
  if (!snow) return base;
  return { ...base, ...(tone === 'night' ? SNOW_NIGHT : SNOW_DAY) };
}
