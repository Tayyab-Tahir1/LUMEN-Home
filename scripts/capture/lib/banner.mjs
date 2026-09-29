// Builds the self-contained HTML for the README banner (1280×640 CSS px; screens.mjs renders it at 1× and 2×).
//
// The scene is the phone app's illustrated house, redrawn as static SVG: every shape, coordinate and colour below
// is copied from src/web/mobile/home/houseGeometry.ts (PARTS, HUB_BOX, CABLES), houseArt.tsx, yardArt.tsx,
// housePalette.ts (DAY), HouseCables.tsx and src/web/components/weather/{Clouds,SkyBodies}.tsx +
// weatherScene.ts (clear-sky tones). If the app's art changes, change it here too.
//
// State drawn: a clear midday. Solar feeds the home, the wall battery and the car; the grid is idle. Every
// energised cable runs part → Lumen hub → part along the app's cable routes, in the SOURCE colour (brand rule), with
// static dots and arrowheads for direction. The idle service drop is the grid's graphite wire.
//
// Fonts are inlined as data URIs from the project's @fontsource packages, so nothing reaches the network.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..');
const fontFile = (pkg, weight) =>
  readFileSync(path.join(root, `node_modules/@fontsource/${pkg}/files/${pkg}-latin-${weight}-normal.woff2`)).toString('base64');

export const BANNER = { w: 1280, h: 640 };

// --- Brand colours (docs/brand-guidelines.md §1, src/web/app/brand/tokens.css) ---
const C = {
  pv: '#C98500',
  battery: '#199E70',
  ev: '#3987E5',
  grid: '#6B7280',
  home: '#D95926',
  crit: '#E0474A',
  ink: '#1D1A17',
  ink2: '#5E5750',
  markCore: '#8AD6EA',
  skyTop: '#DCEBF2',
  skyBottom: '#FAF7F2',
};

// --- housePalette.ts, DAY ---
const P = {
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

// --- houseGeometry.ts ---
const VIEW = { w: 356, h: 412 };
const GROUND_Y = 300;
const HUB = { x: 78, y: 230, w: 28, h: 32 };
const PARTS = {
  pole: { x: 14, top: 112, armY: 126, armX0: 4, armX1: 40 },
  annex: { x0: 38, x1: 116, roofY: 214, mastX: 84, mastTop: 194 },
  battery: { x: 46, y: 234, w: 24, h: 60 },
  house: { x0: 116, x1: 222, wallTop: 194, eaveX0: 108, eaveX1: 230, ridgeY: 124, ridgeX0: 138, ridgeX1: 200 },
  heatPump: { x: 186, y: 268, w: 36, h: 32 },
  charger: { x: 238, y: 256, w: 10, h: 44 },
  conduitY: 308,
  homeSocket: { x: 152, y: 246 },
};

function sampleQuad(a, c, b, steps) {
  const out = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    out.push({ x: u * u * a.x + 2 * u * t * c.x + t * t * b.x, y: u * u * a.y + 2 * u * t * c.y + t * t * b.y });
  }
  return out;
}

const hubTop = HUB.y;
const hubBottom = HUB.y + HUB.h;
const hubRight = HUB.x + HUB.w;

/** Cable routes, part end first, hub end last (houseGeometry.ts CABLES). */
const CABLES = {
  grid: [...sampleQuad({ x: 36, y: 128 }, { x: 56, y: 190 }, { x: PARTS.annex.mastX, y: 198 }, 16), { x: PARTS.annex.mastX, y: hubTop }],
  pv: [
    { x: 126, y: 188 },
    { x: 100, y: 188 },
    { x: 100, y: hubTop },
  ],
  battery: [
    { x: PARTS.battery.x + PARTS.battery.w, y: 280 },
    { x: 86, y: 280 },
    { x: 86, y: hubBottom },
  ],
  ev: [
    { x: 243, y: 276 },
    { x: 243, y: PARTS.conduitY },
    { x: 100, y: PARTS.conduitY },
    { x: 100, y: hubBottom },
  ],
  home: [
    { x: PARTS.homeSocket.x, y: PARTS.homeSocket.y },
    { x: hubRight, y: PARTS.homeSocket.y },
  ],
};

const f = (n) => Number(n.toFixed(2));
const toD = (pts) => pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${f(p.x)} ${f(p.y)}`).join(' ');

function polyLength(pts) {
  let len = 0;
  for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  return len;
}

/** Point and unit direction `dist` units along a polyline. */
function along(pts, dist) {
  let left = Math.max(0, dist);
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const seg = Math.hypot(b.x - a.x, b.y - a.y);
    if (left <= seg || i === pts.length - 1) {
      const k = seg === 0 ? 0 : Math.min(1, left / seg);
      return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, ux: (b.x - a.x) / (seg || 1), uy: (b.y - a.y) / (seg || 1) };
    }
    left -= seg;
  }
  const a = pts[pts.length - 2];
  const b = pts[pts.length - 1];
  const seg = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  return { x: b.x, y: b.y, ux: (b.x - a.x) / seg, uy: (b.y - a.y) / seg };
}

// --- The midday state (kW) and how it is drawn ---
const FLOW = { 'pv>home': 1.4, 'pv>battery': 3.2, 'pv>ev': 2.6 };
const SOC = { battery: 0.72 };
/** Energised cables, oriented in the direction power moves (source part → hub, hub → sink part). */
const LIVE = [
  { id: 'pv', pts: CABLES.pv, kW: FLOW['pv>home'] + FLOW['pv>battery'] + FLOW['pv>ev'] },
  { id: 'battery', pts: [...CABLES.battery].reverse(), kW: FLOW['pv>battery'] },
  { id: 'ev', pts: [...CABLES.ev].reverse(), kW: FLOW['pv>ev'] },
  { id: 'home', pts: [...CABLES.home].reverse(), kW: FLOW['pv>home'] },
];
/** HouseCables.edgeWidth, a touch thinner: the banner scales the art up ~1.75×. */
const edgeWidth = (kW) => Math.min(7.5, 5 + kW * 0.35);

function arrowHead(x, y, ux, uy, size, color) {
  const bx = x - ux * size;
  const by = y - uy * size;
  const w = size * 0.62;
  return `<path d="M${f(x)} ${f(y)} L${f(bx - uy * w)} ${f(by + ux * w)} L${f(bx + uy * w)} ${f(by - ux * w)} Z" fill="${color}" stroke="#FFFFFF" stroke-width="1.1" stroke-linejoin="round"/>`;
}

/** Static direction marks on one live cable: evenly spaced dots, and an arrowhead just past the middle. The hub
 *  box covers the cable's hub end, so marks stay clear of it. */
function flowMarks(c) {
  const len = polyLength(c.pts);
  const hubAtStart = c.id !== 'pv';
  const clearHub = 13;
  const clearPart = 7;
  const start = hubAtStart ? clearHub : clearPart;
  const end = len - (hubAtStart ? clearPart : clearHub);
  const out = [];
  const arrowAt = start + (end - start) * 0.58;
  const n = Math.max(2, Math.round((end - start) / 22));
  for (let i = 0; i <= n; i++) {
    const d = start + ((end - start) * i) / n;
    if (Math.abs(d - arrowAt) < 9) continue;
    const p = along(c.pts, d);
    out.push(`<circle cx="${f(p.x)}" cy="${f(p.y)}" r="2.6" fill="#FFFFFF" opacity="0.92"/>`);
  }
  const a = along(c.pts, arrowAt + 5);
  out.push(arrowHead(a.x, a.y, a.ux, a.uy, 9, C.pv));
  return out.join('');
}

// --- Art (houseArt.tsx / yardArt.tsx) ---
const { house, annex, battery, pole, heatPump: hp, charger } = PARTS;

function ground() {
  const { w, h } = VIEW;
  return `
  <rect x="-400" y="${GROUND_Y}" width="${w + 800}" height="${h - GROUND_Y + 60}" fill="${P.ground}"/>
  <path d="M232 ${GROUND_Y} H${w + 400} V${h + 60} H214 Z" fill="${P.drive}"/>
  <path d="M160 ${GROUND_Y} H178 L190 ${h + 60} H148 Z" fill="${P.drive}" opacity="0.7"/>
  <rect x="-400" y="${GROUND_Y - 1}" width="${w + 800}" height="3" fill="${P.groundEdge}"/>
  <rect x="94" y="${PARTS.conduitY - 6}" width="155" height="12" rx="6" fill="${P.groundEdge}" opacity="0.55"/>
  <g fill="${P.shadow}">
    <ellipse cx="169" cy="${GROUND_Y + 3}" rx="72" ry="5"/>
    <ellipse cx="77" cy="${GROUND_Y + 3}" rx="44" ry="4"/>
    <ellipse cx="17" cy="${GROUND_Y + 2}" rx="10" ry="3"/>
    <ellipse cx="302" cy="${GROUND_Y + 3}" rx="54" ry="5"/>
  </g>`;
}

/** The pole with its crossarm, insulators and a guy wire; the street's line runs along the arm, into the picture. */
function gridPole() {
  return `
  <path d="M${pole.armX0 + 3} ${pole.armY} L-8 ${GROUND_Y}" stroke="${P.metal}" stroke-width="1.5" fill="none"/>
  <rect x="-11" y="${GROUND_Y - 3}" width="6" height="4" rx="1.5" fill="${P.metal}"/>
  <rect x="${pole.x}" y="${pole.top}" width="6" height="${GROUND_Y - pole.top}" rx="2" fill="${P.wood}"/>
  <rect x="${pole.x + 3.5}" y="${pole.top}" width="2.5" height="${GROUND_Y - pole.top}" fill="${P.woodDark}"/>
  <rect x="${pole.armX0}" y="${pole.armY - 2}" width="${pole.armX1 - pole.armX0}" height="5" rx="1.5" fill="${P.woodDark}"/>
  <circle cx="${pole.armX0 + 4}" cy="${pole.armY - 4}" r="2.2" fill="${P.track}"/>
  <circle cx="${pole.armX1 - 4}" cy="${pole.armY - 4}" r="2.2" fill="${P.track}"/>
  <rect x="${pole.x - 5}" y="${pole.armY + 14}" width="16" height="22" rx="4" fill="${P.metal}"/>
  <rect x="${pole.x + 5}" y="${pole.armY + 15}" width="4" height="20" rx="2" fill="#777B81"/>
  <path d="M${pole.x + 3} ${pole.armY + 14} V${pole.armY - 1}" stroke="${C.grid}" stroke-width="1.4"/>`;
}

function annexArt(fill) {
  const win = { x: battery.x + 5, y: battery.y + 9, w: battery.w - 10, h: battery.h - 16 };
  const level = win.h * fill;
  return `
  <rect x="${annex.x0}" y="${annex.roofY}" width="${annex.x1 - annex.x0}" height="${GROUND_Y - annex.roofY}" fill="${P.annex}"/>
  <rect x="${annex.x1 - 8}" y="${annex.roofY}" width="8" height="${GROUND_Y - annex.roofY}" fill="${P.wallShade}" opacity="0.6"/>
  <rect x="${annex.x0 - 4}" y="${annex.roofY - 6}" width="${annex.x1 - annex.x0 + 6}" height="8" rx="2" fill="${P.annexRoof}"/>
  <rect x="${annex.mastX - 2}" y="${annex.mastTop}" width="4" height="${annex.roofY - annex.mastTop}" fill="${P.metal}"/>
  <rect x="${annex.mastX - 4}" y="${annex.mastTop - 3}" width="8" height="4" rx="1.5" fill="${P.metal}"/>
  <rect x="${battery.x + 1.5}" y="${battery.y + 2}" width="${battery.w}" height="${battery.h}" rx="6" fill="${P.shadow}"/>
  <rect x="${battery.x}" y="${battery.y}" width="${battery.w}" height="${battery.h}" rx="6" fill="${P.casing}"/>
  <rect x="${battery.x + battery.w - 5}" y="${battery.y + 2}" width="3" height="${battery.h - 4}" rx="1.5" fill="${P.casingShade}"/>
  <rect x="${win.x}" y="${win.y}" width="${win.w}" height="${win.h}" rx="3" fill="#DCF0E9"/>
  <rect x="${win.x}" y="${f(win.y + win.h - level)}" width="${win.w}" height="${f(level)}" rx="3" fill="${C.battery}"/>
  <circle cx="${battery.x + battery.w / 2}" cy="${battery.y + 4.5}" r="1.6" fill="${C.battery}"/>`;
}

function roofEdgeX(y, side, inset) {
  const k = (house.wallTop - y) / (house.wallTop - house.ridgeY);
  return side === 'left'
    ? house.eaveX0 + (house.ridgeX0 - house.eaveX0) * k + inset
    : house.eaveX1 - (house.eaveX1 - house.ridgeX1) * k - inset;
}

/** The 2 × 5 PV cells on the roof plane (houseArt.tsx PANEL_CELLS). */
function panelCells() {
  const rows = [
    [132, 157],
    [159.5, 184],
  ];
  const cols = 5;
  const gap = 1.6;
  const at = (l, r, t) => l + (r - l) * t;
  return rows.flatMap(([y0, y1]) => {
    const l0 = roofEdgeX(y0, 'left', 10);
    const r0 = roofEdgeX(y0, 'right', 10);
    const l1 = roofEdgeX(y1, 'left', 10);
    const r1 = roofEdgeX(y1, 'right', 10);
    return Array.from({ length: cols }, (_, c) => {
      const tl = at(l0, r0, c / cols) + gap / 2;
      const tr = at(l0, r0, (c + 1) / cols) - gap / 2;
      const bl = at(l1, r1, c / cols) + gap / 2;
      const br = at(l1, r1, (c + 1) / cols) - gap / 2;
      return `M${f(tl)} ${y0} L${f(tr)} ${y0} L${f(br)} ${y1} L${f(bl)} ${y1} Z`;
    });
  });
}

function houseBody() {
  const roof = `M${house.eaveX0} ${house.wallTop} L${house.ridgeX0} ${house.ridgeY} L${house.ridgeX1} ${house.ridgeY} L${house.eaveX1} ${house.wallTop} Z`;
  const cells = panelCells()
    .map((d) => `<path d="${d}" fill="${P.panel}"/><path d="${d}" fill="none" stroke="${P.panelLine}" stroke-width="0.8"/>`)
    .join('');
  const panes = [
    { x: 126, y: 210 },
    { x: 188, y: 210 },
    { x: 126, y: 254 },
  ];
  const windows = panes
    .map(
      (w) => `
    <rect x="${w.x - 2}" y="${w.y - 2}" width="28" height="30" rx="3" fill="${P.trim}"/>
    <rect x="${w.x}" y="${w.y}" width="24" height="26" rx="2" fill="${P.windowPane}"/>
    <path d="M${w.x + 12} ${w.y} V${w.y + 26} M${w.x} ${w.y + 13} H${w.x + 24}" stroke="${P.trim}" stroke-width="2"/>
    <rect x="${w.x - 3}" y="${w.y + 26}" width="30" height="3" rx="1" fill="${P.wallShade}"/>`,
    )
    .join('');
  return `
  <rect x="204" y="112" width="11" height="40" fill="${P.roofEdge}"/>
  <rect x="202" y="108" width="15" height="6" rx="1.5" fill="${P.roof}"/>
  <rect x="${house.x0}" y="${house.wallTop}" width="${house.x1 - house.x0}" height="${GROUND_Y - house.wallTop}" fill="${P.wall}"/>
  <rect x="${house.x1 - 10}" y="${house.wallTop}" width="10" height="${GROUND_Y - house.wallTop}" fill="${P.wallShade}" opacity="0.7"/>
  <rect x="${house.x0}" y="${GROUND_Y - 8}" width="${house.x1 - house.x0}" height="8" fill="${P.wallShade}"/>
  <path d="${roof}" fill="${P.roof}"/>
  <path d="M${house.ridgeX0} ${house.ridgeY} H${house.ridgeX1}" stroke="${P.roofEdge}" stroke-width="3" stroke-linecap="round"/>
  ${cells}
  <path d="M150 132 L170 132 L150 184 L132 184 Z" fill="#FFFFFF" opacity="0.12"/>
  <path d="M178 132 L186 132 L170 184 L162 184 Z" fill="#FFFFFF" opacity="0.08"/>
  <rect x="${house.eaveX0 - 2}" y="${house.wallTop - 3}" width="${house.eaveX1 - house.eaveX0 + 4}" height="6" rx="2" fill="${P.roofEdge}"/>
  <rect x="122" y="184" width="8" height="6" rx="1.5" fill="${P.metal}"/>
  ${windows}
  <rect x="154" y="244" width="30" height="4" rx="1.5" fill="${P.roofEdge}"/>
  <rect x="158" y="250" width="22" height="${GROUND_Y - 250}" rx="2" fill="${P.door}"/>
  <rect x="172" y="250" width="8" height="${GROUND_Y - 250}" fill="${P.doorShade}"/>
  <circle cx="175" cy="277" r="1.6" fill="${P.trim}"/>`;
}

function heatPumpArt() {
  const cx = hp.x + 12;
  const cy = hp.y + 16;
  return `
  <ellipse cx="${hp.x + hp.w / 2}" cy="${GROUND_Y + 2}" rx="${hp.w / 2 + 2}" ry="3" fill="${P.shadow}"/>
  <rect x="${hp.x + 3}" y="${GROUND_Y - 4}" width="4" height="4" fill="${P.heatPumpGrille}"/>
  <rect x="${hp.x + hp.w - 7}" y="${GROUND_Y - 4}" width="4" height="4" fill="${P.heatPumpGrille}"/>
  <rect x="${hp.x}" y="${hp.y}" width="${hp.w}" height="${hp.h - 4}" rx="4" fill="${P.heatPump}"/>
  <rect x="${hp.x}" y="${hp.y + hp.h - 10}" width="${hp.w}" height="6" rx="2" fill="${P.heatPumpGrille}" opacity="0.45"/>
  <circle cx="${cx}" cy="${cy - 2}" r="9" fill="${P.heatPumpGrille}" opacity="0.35"/>
  <circle cx="${cx}" cy="${cy - 2}" r="9" fill="none" stroke="${P.heatPumpGrille}" stroke-width="1.5"/>
  <path d="M${cx} ${cy - 2} l0 -7 M${cx} ${cy - 2} l6 3.5 M${cx} ${cy - 2} l-6 3.5" stroke="${P.heatPumpGrille}" stroke-width="2" stroke-linecap="round"/>
  <path d="M${hp.x + 26} ${hp.y + 7} h6 M${hp.x + 26} ${hp.y + 12} h6 M${hp.x + 26} ${hp.y + 17} h6" stroke="${P.heatPumpGrille}" stroke-width="1.6" stroke-linecap="round"/>`;
}

function chargerArt() {
  return `
  <rect x="${charger.x}" y="${charger.y}" width="${charger.w}" height="${charger.h}" rx="3" fill="${P.casing}"/>
  <rect x="${charger.x + charger.w - 3}" y="${charger.y + 2}" width="2" height="${charger.h - 4}" rx="1" fill="${P.casingShade}"/>
  <rect x="${charger.x + 2.5}" y="${charger.y + 5}" width="4" height="8" rx="1.5" fill="${C.ev}"/>
  <circle cx="${charger.x + 5}" cy="272" r="2.4" fill="${P.carShade}"/>`;
}

const CAR_BODY =
  'M254 290 V277 C254 273 256 271 260 270 L272 266.5 L286 255 C288.5 253 291 252 294 252 H322 C325.5 252 328.5 253.5 330.5 256 L341.5 267 L347 269 C350.5 270.5 352 273 352 277 V290 Z';

function carArt() {
  const wheel = (cx) => `
    <circle cx="${cx}" cy="290" r="10" fill="${P.tyre}"/>
    <circle cx="${cx}" cy="290" r="5" fill="${P.rim}"/>
    <circle cx="${cx}" cy="290" r="1.8" fill="${P.tyre}"/>`;
  return `
  <path d="M${charger.x + 5} 272 C ${charger.x + 8} 286, 252 286, 256 279" fill="none" stroke="${P.carShade}" stroke-width="2.6" stroke-linecap="round"/>
  <path d="${CAR_BODY}" fill="${P.carBody}"/>
  <path d="M254 282 H352 V290 H254 Z" fill="${P.carShade}"/>
  <path d="M287 266 L294.5 257 H307 V266 Z M310 257 H321.5 C323.5 257 325 258 326 259.5 L331.5 266 H310 Z" fill="${P.carGlass}"/>
  <rect x="345" y="271" width="6" height="3.5" rx="1.5" fill="#FFE6B3"/>
  <rect x="254.5" y="271" width="4" height="3.5" rx="1.5" fill="${C.crit}" opacity="0.85"/>
  <rect x="262" y="276" width="6" height="3" rx="1.2" fill="${C.ev}"/>
  ${wheel(274)}${wheel(331)}`;
}

/** The Cell mark: hexagon outline with an energised core (LumenMark.tsx). */
function cellMark(size, ink, core) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24"><path d="M12 2.5 20.2 7.25v9.5L12 21.5 3.8 16.75v-9.5L12 2.5Z" fill="none" stroke="${ink}" stroke-width="1.8" stroke-linejoin="round"/><circle cx="12" cy="12" r="3.6" fill="${core}"/></svg>`;
}

function hubBox() {
  const mark = 18;
  const mx = HUB.x + (HUB.w - mark) / 2;
  const my = HUB.y + (HUB.h - mark) / 2;
  return `
  <rect x="${HUB.x + 1.5}" y="${HUB.y + 2.5}" width="${HUB.w}" height="${HUB.h}" rx="7" fill="${P.shadow}"/>
  <rect x="${HUB.x}" y="${HUB.y}" width="${HUB.w}" height="${HUB.h}" rx="7" fill="#FFFFFF" stroke="#D9D2C7" stroke-width="1.5"/>
  <g transform="translate(${mx} ${my}) scale(${mark / 24})">
    <path d="M12 2.5 20.2 7.25v9.5L12 21.5 3.8 16.75v-9.5L12 2.5Z" fill="none" stroke="${C.ink}" stroke-width="1.8" stroke-linejoin="round"/>
    <circle cx="12" cy="12" r="3.6" fill="${C.markCore}"/>
  </g>`;
}

/** The array's junction box under the bottom row of cells, where the PV cable starts (drawn over the cable). */
function pvJunction() {
  return `<rect x="119" y="183" width="11" height="9" rx="2" fill="${P.metal}"/><rect x="121" y="185" width="7" height="2" rx="1" fill="#B9BDC2"/>`;
}

function homeSocket() {
  const { x, y } = PARTS.homeSocket;
  return `
  <circle cx="${x}" cy="${y}" r="6.5" fill="${P.trim}" stroke="${C.home}" stroke-width="2.2"/>
  <circle cx="${x - 1.8}" cy="${y}" r="1" fill="${C.home}"/>
  <circle cx="${x + 1.8}" cy="${y}" r="1" fill="${C.home}"/>`;
}

/** Neutral tracks under every route (HouseCables.CableTracks); the idle grid drop is its own graphite wire. */
function cables() {
  const tracks = ['pv', 'home', 'battery', 'ev']
    .map((id) => `<path d="${toD(CABLES[id])}" stroke="${P.track}" stroke-width="5"/>`)
    .join('');
  const gridWire = `<path d="${toD(CABLES.grid)}" stroke="${C.grid}" stroke-width="2.2"/>`;
  const live = LIVE.map((c) => `<path d="${toD(c.pts)}" stroke="${C.pv}" stroke-width="${f(edgeWidth(c.kW))}"/>`).join('');
  return `<g fill="none" stroke-linecap="round" stroke-linejoin="round">${tracks}${gridWire}${live}</g>${LIVE.map(flowMarks).join('')}`;
}

// --- Sky (SkyBodies.tsx Sun, Clouds.tsx with the clear-weather tones) ---
function sun(x, y, r) {
  return `
  <defs>
    <radialGradient id="sun-glow">
      <stop offset="0" stop-color="#FFF2C6" stop-opacity="0.85"/>
      <stop offset="0.35" stop-color="#FFE39A" stop-opacity="0.35"/>
      <stop offset="1" stop-color="#FFE39A" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="sun-disc" cx="0.42" cy="0.4">
      <stop offset="0" stop-color="#FFFBEA"/>
      <stop offset="0.7" stop-color="#FFE7A3"/>
      <stop offset="1" stop-color="#F9D57A"/>
    </radialGradient>
  </defs>
  <circle cx="${x}" cy="${y}" r="${r * 4.2}" fill="url(#sun-glow)"/>
  <circle cx="${x}" cy="${y}" r="${r}" fill="url(#sun-disc)"/>`;
}

const CLOUD_TONES = { shadow: '#B9C5D1', body: '#F7F9FB', highlight: '#FFFFFF' };
const LOBES = [
  [-78, 4, 54],
  [-22, -20, 72],
  [46, -8, 60],
  [100, 12, 42],
];
const HIGHLIGHTS = [
  [-30, -36, 44],
  [38, -26, 34],
];

function cloudDefs() {
  const soft = (id, color, core) => `
    <radialGradient id="${id}">
      <stop offset="0" stop-color="${color}" stop-opacity="1"/>
      <stop offset="${core}" stop-color="${color}" stop-opacity="0.94"/>
      <stop offset="1" stop-color="${color}" stop-opacity="0"/>
    </radialGradient>`;
  return `<defs>${soft('c-shadow', CLOUD_TONES.shadow, 0.45)}${soft('c-body', CLOUD_TONES.body, 0.58)}${soft('c-highlight', CLOUD_TONES.highlight, 0.35)}</defs>`;
}

function cloud(x, y, scale, opacity = 1) {
  return `
  <g transform="translate(${x} ${y}) scale(${scale})" opacity="${opacity}">
    <ellipse cx="6" cy="30" rx="150" ry="40" fill="url(#c-shadow)"/>
    ${LOBES.map(([cx, cy, r]) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#c-body)"/>`).join('')}
    <ellipse cx="0" cy="16" rx="140" ry="34" fill="url(#c-body)"/>
    ${HIGHLIGHTS.map(([cx, cy, r]) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#c-highlight)" opacity="0.8"/>`).join('')}
  </g>`;
}

// --- Page layout ---
/** Where the house art sits on the banner: art units × SCALE, ground line at GROUND_PX. */
const SCALE = 1.88;
const GROUND_PX = 558;
const ART_X = BANNER.w - VIEW.w * SCALE - 30;
const ART_Y = GROUND_PX - GROUND_Y * SCALE;

export function buildBannerHtml() {
  const sans400 = fontFile('ibm-plex-sans', 400);
  const sans600 = fontFile('ibm-plex-sans', 600);
  const mono500 = fontFile('ibm-plex-mono', 500);
  const { w, h } = BANNER;
  const groundPct = ((GROUND_PX / h) * 100).toFixed(1);

  const scene = `
  <svg class="scene" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg">
    ${cloudDefs()}
    ${sun(1150, 96, 34)}
    ${cloud(800, 110, 0.56, 0.96)}
    ${cloud(1186, 250, 0.36, 0.9)}
    <g transform="translate(${f(ART_X)} ${f(ART_Y)}) scale(${SCALE})">
      ${ground()}
      ${gridPole()}
      ${annexArt(SOC.battery)}
      ${houseBody()}
      ${heatPumpArt()}
      ${chargerArt()}
      ${carArt()}
      ${cables()}
      ${pvJunction()}
      ${hubBox()}
      ${homeSocket()}
    </g>
  </svg>`;

  const chip = (cls, label, sub) =>
    `<div class="chip ${cls}"><span class="swatch"><i></i></span><span class="lbl">${label}</span><span class="sub">${sub}</span></div>`;

  return `<!doctype html>
<html><head><meta charset="utf-8"><style>
@font-face { font-family: 'IBM Plex Sans'; font-weight: 400; src: url(data:font/woff2;base64,${sans400}) format('woff2'); }
@font-face { font-family: 'IBM Plex Sans'; font-weight: 600; src: url(data:font/woff2;base64,${sans600}) format('woff2'); }
@font-face { font-family: 'IBM Plex Mono'; font-weight: 500; src: url(data:font/woff2;base64,${mono500}) format('woff2'); }
* { margin: 0; padding: 0; box-sizing: border-box; }
html, body { width: ${w}px; height: ${h}px; overflow: hidden; background: transparent; font-family: 'IBM Plex Sans', sans-serif; }
.stage {
  position: relative; width: ${w}px; height: ${h}px; overflow: hidden; border-radius: 28px;
  background: linear-gradient(180deg, ${C.skyTop} 0%, ${C.skyBottom} ${groundPct}%);
}
.scene { position: absolute; inset: 0; }
.copy { position: absolute; left: 72px; top: 128px; width: 470px; }
.wordmark { display: flex; align-items: center; gap: 16px; }
.name { font-size: 56px; line-height: 1; font-weight: 600; letter-spacing: -0.015em; color: ${C.ink}; }
.name b { font-weight: 400; color: ${C.ink2}; }
.tagline { margin-top: 26px; font-size: 21px; line-height: 1.45; color: ${C.ink2}; }
.tagline strong { color: ${C.ink}; font-weight: 600; }
.legend { margin-top: 34px; display: grid; grid-template-columns: repeat(2, max-content); gap: 10px 12px; }
.chip {
  display: flex; align-items: center; gap: 9px; height: 38px; padding: 0 14px 0 10px; border-radius: 999px;
  background: rgba(255,255,255,0.82); border: 1px solid #E4DDD2; box-shadow: 0 1px 2px rgba(29,26,23,0.05);
  font-size: 15px; color: ${C.ink};
}
.swatch { position: relative; width: 26px; height: 6px; border-radius: 3px; background: var(--c); }
.swatch i { position: absolute; left: 9px; top: -1px; width: 8px; height: 8px; border-radius: 50%; background: #fff; box-shadow: 0 0 0 1.5px var(--c); }
.chip.idle .swatch { height: 2.5px; top: 0; }
.chip.idle .swatch i { display: none; }
.lbl { font-weight: 600; }
.sub { font-family: 'IBM Plex Mono', monospace; font-size: 13px; color: ${C.ink2}; }
.pv { --c: ${C.pv}; } .batt { --c: ${C.battery}; } .ev { --c: ${C.ev}; } .grid { --c: ${C.grid}; }
</style></head>
<body>
<div class="stage">
  ${scene}
  <div class="copy">
    <div class="wordmark">${cellMark(60, C.ink, C.markCore)}<div class="name">Lumen <b>Home</b></div></div>
    <div class="tagline"><strong>A live physics twin</strong> of a solar + battery + EV home: power flows, a 36 h plan, the bill and blackout autonomy.</div>
    <div class="legend">
      ${chip('pv', 'Solar', `${(FLOW['pv>home'] + FLOW['pv>battery'] + FLOW['pv>ev']).toFixed(1)} kW`)}
      ${chip('batt', 'Battery', `+${FLOW['pv>battery'].toFixed(1)} kW · ${Math.round(SOC.battery * 100)}%`)}
      ${chip('ev', 'EV', `+${FLOW['pv>ev'].toFixed(1)} kW`)}
      ${chip('grid idle', 'Grid', 'idle')}
    </div>
  </div>
</div>
</body></html>`;
}
