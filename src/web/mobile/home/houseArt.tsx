// The house figure's static art, left half of the scene: ground, grid pole, utility annex with the wall battery,
// the house itself (hip roof with a 10-cell PV array, windows, door) and the Lumen hub. Flat, front view, 2–3
// tones per surface; every coordinate comes from PARTS in houseGeometry.ts so the chip overlap test sees it.
import { LumenMark } from '../../app/brand/LumenMark';
import type { HomeState } from '../../app/homeState';
import { GROUND_Y, HOUSE_VIEWBOX, HUB_BOX, PARTS } from './houseGeometry';
import type { HousePalette } from './housePalette';

const { house, annex, battery, pole } = PARTS;

export function Ground({ p }: { p: HousePalette }) {
  const { w, h } = HOUSE_VIEWBOX;
  return (
    <g aria-hidden="true">
      <rect x={0} y={GROUND_Y} width={w} height={h - GROUND_Y} fill={p.ground} />
      <path d={`M232 ${GROUND_Y} H${w} V${h} H214 Z`} fill={p.drive} />
      <path d={`M160 ${GROUND_Y} H178 L190 ${h} H148 Z`} fill={p.drive} opacity={0.7} />
      <rect x={0} y={GROUND_Y - 1} width={w} height={3} fill={p.groundEdge} />
      {/* The buried conduit's trench, hub → wallbox. */}
      <rect x={94} y={PARTS.conduitY - 6} width={155} height={12} rx={6} fill={p.groundEdge} opacity={0.55} />
      <g fill={p.shadow}>
        <ellipse cx={169} cy={GROUND_Y + 3} rx={72} ry={5} />
        <ellipse cx={77} cy={GROUND_Y + 3} rx={44} ry={4} />
        <ellipse cx={17} cy={GROUND_Y + 2} rx={10} ry={3} />
        <ellipse cx={302} cy={GROUND_Y + 3} rx={54} ry={5} />
      </g>
    </g>
  );
}

export function GridPole({ p }: { p: HousePalette }) {
  return (
    <g aria-hidden="true">
      <path d={`M${pole.armX0 + 3} ${pole.armY} L-6 ${pole.armY + 20}`} stroke={p.metal} strokeWidth={1.5} fill="none" />
      <rect x={pole.x} y={pole.top} width={6} height={GROUND_Y - pole.top} rx={2} fill={p.wood} />
      <rect x={pole.x + 3.5} y={pole.top} width={2.5} height={GROUND_Y - pole.top} fill={p.woodDark} />
      <rect x={pole.armX0} y={pole.armY - 2} width={pole.armX1 - pole.armX0} height={5} rx={1.5} fill={p.woodDark} />
      <circle cx={pole.armX0 + 4} cy={pole.armY - 4} r={2.2} fill={p.track} />
      <circle cx={pole.armX1 - 4} cy={pole.armY - 4} r={2.2} fill={p.track} />
    </g>
  );
}

export interface AnnexProps {
  p: HousePalette;
  /** 0–1 battery fill, from SoC. */
  fill: number;
}

/** Utility annex against the house's left wall: flat roof, service mast, and the wall battery with a live level. */
export function Annex({ p, fill }: AnnexProps) {
  const win = { x: battery.x + 5, y: battery.y + 9, w: battery.w - 10, h: battery.h - 16 };
  const level = win.h * fill;
  return (
    <g aria-hidden="true">
      <rect x={annex.x0} y={annex.roofY} width={annex.x1 - annex.x0} height={GROUND_Y - annex.roofY} fill={p.annex} />
      <rect x={annex.x1 - 8} y={annex.roofY} width={8} height={GROUND_Y - annex.roofY} fill={p.wallShade} opacity={0.6} />
      <rect x={annex.x0 - 4} y={annex.roofY - 6} width={annex.x1 - annex.x0 + 6} height={8} rx={2} fill={p.annexRoof} />
      <rect x={annex.mastX - 2} y={annex.mastTop} width={4} height={annex.roofY - annex.mastTop} fill={p.metal} />
      <rect x={annex.mastX - 4} y={annex.mastTop - 3} width={8} height={4} rx={1.5} fill={p.metal} />
      <g>
        <rect x={battery.x + 1.5} y={battery.y + 2} width={battery.w} height={battery.h} rx={6} fill={p.shadow} />
        <rect x={battery.x} y={battery.y} width={battery.w} height={battery.h} rx={6} fill={p.casing} />
        <rect x={battery.x + battery.w - 5} y={battery.y + 2} width={3} height={battery.h - 4} rx={1.5} fill={p.casingShade} />
        <rect x={win.x} y={win.y} width={win.w} height={win.h} rx={3} fill="color-mix(in srgb, var(--color-battery) 16%, #FFFFFF)" />
        <rect
          data-testid="house-battery-fill"
          data-fill={fill.toFixed(3)}
          x={win.x}
          y={win.y + win.h - level}
          width={win.w}
          height={level}
          rx={3}
          fill="var(--color-battery)"
          style={{ transition: 'y 600ms var(--ease-out-expo), height 600ms var(--ease-out-expo)' }}
        />
        <circle cx={battery.x + battery.w / 2} cy={battery.y + 4.5} r={1.6} fill="var(--color-battery)" />
      </g>
    </g>
  );
}

interface Quad {
  d: string;
  x: number;
  y: number;
}

/** Roof-plane x at height y: the hip roof's sloped edges run from the eaves to the ridge ends. */
function roofEdgeX(y: number, side: 'left' | 'right', inset: number): number {
  const k = (house.wallTop - y) / (house.wallTop - house.ridgeY);
  return side === 'left' ? house.eaveX0 + (house.ridgeX0 - house.eaveX0) * k + inset : house.eaveX1 - (house.eaveX1 - house.ridgeX1) * k - inset;
}

const PANEL_ROWS: ReadonlyArray<[number, number]> = [
  [132, 157],
  [159.5, 184],
];
const PANEL_COLS = 5;
const PANEL_GAP = 1.6;

/** The 2 × 5 PV cells, each a trapezoid following the roof plane's perspective-free taper. */
const PANEL_CELLS: readonly Quad[] = PANEL_ROWS.flatMap(([y0, y1]) => {
  const l0 = roofEdgeX(y0, 'left', 10);
  const r0 = roofEdgeX(y0, 'right', 10);
  const l1 = roofEdgeX(y1, 'left', 10);
  const r1 = roofEdgeX(y1, 'right', 10);
  return Array.from({ length: PANEL_COLS }, (_, c) => {
    const f0 = c / PANEL_COLS;
    const f1 = (c + 1) / PANEL_COLS;
    const at = (l: number, r: number, f: number) => l + (r - l) * f;
    const tl = at(l0, r0, f0) + PANEL_GAP / 2;
    const tr = at(l0, r0, f1) - PANEL_GAP / 2;
    const bl = at(l1, r1, f0) + PANEL_GAP / 2;
    const br = at(l1, r1, f1) - PANEL_GAP / 2;
    return { d: `M${tl} ${y0} L${tr} ${y0} L${br} ${y1} L${bl} ${y1} Z`, x: tl, y: y0 };
  });
});

function Windows({ p, lit }: { p: HousePalette; lit: boolean }) {
  const panes = [
    { x: 126, y: 210 },
    { x: 188, y: 210 },
    { x: 126, y: 254 },
  ];
  const pane = lit ? 'var(--color-window-lit)' : p.windowPane;
  return (
    <g>
      {lit &&
        panes.map((w) => <circle key={`g${w.x}${w.y}`} cx={w.x + 12} cy={w.y + 13} r={26} fill="url(#house-window-glow)" />)}
      {panes.map((w) => (
        <g key={`${w.x}${w.y}`}>
          <rect x={w.x - 2} y={w.y - 2} width={28} height={30} rx={3} fill={p.trim} />
          <rect x={w.x} y={w.y} width={24} height={26} rx={2} fill={pane} data-lit={lit || undefined} />
          <path d={`M${w.x + 12} ${w.y} V${w.y + 26} M${w.x} ${w.y + 13} H${w.x + 24}`} stroke={p.trim} strokeWidth={2} />
          <rect x={w.x - 3} y={w.y + 26} width={30} height={3} rx={1} fill={p.wallShade} />
        </g>
      ))}
    </g>
  );
}

export interface HouseBodyProps {
  p: HousePalette;
  lit: boolean;
  snow: boolean;
}

export function HouseBody({ p, lit, snow }: HouseBodyProps) {
  const roof = `M${house.eaveX0} ${house.wallTop} L${house.ridgeX0} ${house.ridgeY} L${house.ridgeX1} ${house.ridgeY} L${house.eaveX1} ${house.wallTop} Z`;
  return (
    <g aria-hidden="true">
      <rect x={204} y={112} width={11} height={40} fill={p.roofEdge} />
      <rect x={202} y={108} width={15} height={6} rx={1.5} fill={p.roof} />
      <rect x={house.x0} y={house.wallTop} width={house.x1 - house.x0} height={GROUND_Y - house.wallTop} fill={p.wall} />
      <rect x={house.x1 - 10} y={house.wallTop} width={10} height={GROUND_Y - house.wallTop} fill={p.wallShade} opacity={0.7} />
      <rect x={house.x0} y={GROUND_Y - 8} width={house.x1 - house.x0} height={8} fill={p.wallShade} />
      <path d={roof} fill={p.roof} data-testid="house-roof" data-snow={snow || undefined} />
      <path d={`M${house.ridgeX0} ${house.ridgeY} H${house.ridgeX1}`} stroke={p.roofEdge} strokeWidth={3} strokeLinecap="round" />
      <g data-testid="house-panels" data-snow={snow || undefined}>
        {PANEL_CELLS.map((c) => (
          <g key={c.d}>
            <path d={c.d} fill={p.panel} />
            <path d={c.d} fill="none" stroke={p.panelLine} strokeWidth={0.8} />
          </g>
        ))}
        {!snow && <path d="M150 132 L170 132 L150 184 L132 184 Z" fill="#FFFFFF" opacity={0.12} />}
        {!snow && <path d="M178 132 L186 132 L170 184 L162 184 Z" fill="#FFFFFF" opacity={0.08} />}
      </g>
      <rect x={house.eaveX0 - 2} y={house.wallTop - 3} width={house.eaveX1 - house.eaveX0 + 4} height={6} rx={2} fill={p.roofEdge} />
      <rect x={122} y={184} width={8} height={6} rx={1.5} fill={p.metal} />
      <Windows p={p} lit={lit} />
      <rect x={154} y={244} width={30} height={4} rx={1.5} fill={p.roofEdge} />
      <rect x={158} y={250} width={22} height={GROUND_Y - 250} rx={2} fill={p.door} />
      <rect x={172} y={250} width={8} height={GROUND_Y - 250} fill={p.doorShade} />
      <circle cx={175} cy={277} r={1.6} fill={p.trim} />
      {lit && <circle cx={188} cy={255} r={9} fill="url(#house-window-glow)" />}
    </g>
  );
}

/** The Lumen hub on the annex wall — every cable meets here. Drawn after the cables so their joints sit under it. */
export function HubBox({ state, p }: { state: HomeState; p: HousePalette }) {
  const mark = 18;
  return (
    <g aria-hidden="true">
      <rect x={HUB_BOX.x + 1.5} y={HUB_BOX.y + 2.5} width={HUB_BOX.w} height={HUB_BOX.h} rx={7} fill={p.shadow} />
      <rect x={HUB_BOX.x} y={HUB_BOX.y} width={HUB_BOX.w} height={HUB_BOX.h} rx={7} fill="#FFFFFF" stroke="#D9D2C7" strokeWidth={1.5} />
      <g transform={`translate(${HUB_BOX.x + (HUB_BOX.w - mark) / 2}, ${HUB_BOX.y + (HUB_BOX.h - mark) / 2})`}>
        <LumenMark size={mark} ink="#1D1A17" state={state} title="Lumen hub" />
      </g>
    </g>
  );
}

/** Where the house draws its power: a warm socket on the facade at the end of the home cable. */
export function HomeSocket({ p }: { p: HousePalette }) {
  const { x, y } = PARTS.homeSocket;
  return (
    <g aria-hidden="true">
      <circle cx={x} cy={y} r={6.5} fill={p.trim} stroke="var(--color-home)" strokeWidth={2.2} />
      <circle cx={x - 1.8} cy={y} r={1} fill="var(--color-home)" />
      <circle cx={x + 1.8} cy={y} r={1} fill="var(--color-home)" />
    </g>
  );
}
