// Wall and garden equipment, drawn larger than life for a projector: home battery (three modules with a level gauge),
// EV wallbox, Lumen hub, outdoor heat-pump unit, grid meter cabinet.
import { box, iso, line, onFront, onSide, poly, type V3 } from '../iso';
import { ENERGY, type ScenePalette } from '../palette';
import { CONDUIT } from '../particles';
import { BATTERY, HEAT_PUMP, HUB, METER, WALL, WALLBOX } from '../scene';

const LIT = '#E9FFF6';

export function BatteryArt({ soc_pct, active }: { soc_pct: number; active: boolean }) {
  const { x0, x1, z0, z1, d } = BATTERY;
  const b = box(x0, x1, WALL, WALL + d, z0, z1);
  const feet = box(x0 + 0.1, x1 - 0.1, WALL, WALL + d - 0.06, 0, z0);
  const C = ENERGY.battery;
  const face = WALL + d + 0.005;
  const side = x1 + 0.005;
  const modH = (z1 - z0) / 3;
  const seams = [1, 2].map((k) => z0 + k * modH);
  const segs = 5;
  const lit = Math.max(0, Math.min(segs, Math.ceil((soc_pct / 100) * segs - 0.001)));
  const gx0 = x0 + 0.4;
  const gx1 = x1 - 0.4;
  const wz0 = z0 + 0.28;
  const wz1 = z1 - 0.32;
  const gap = 0.06;
  const segH = (wz1 - wz0 - gap * (segs + 1)) / segs;
  return (
    <g className="fh-edge">
      <path d={feet.left} fill={C.edge} stroke={C.edge} />
      <path d={b.left} fill={C.mid} stroke={C.edge} />
      <path d={b.right} fill={C.shade} stroke={C.edge} />
      <path d={b.top} fill={C.light} stroke={C.edge} />
      <path d={onFront(face, x0 + 0.06, x1 - 0.06, z1 - 0.13, z1 - 0.06)} fill={C.light} stroke="none" />
      {seams.map((z) => (
        <g key={z}>
          <path d={onFront(face, x0, x1, z - 0.025, z + 0.025)} fill={C.shade} stroke="none" />
          <path d={onSide(side, WALL, WALL + d, z - 0.025, z + 0.025)} fill={C.edge} stroke="none" />
        </g>
      ))}
      <path d={onFront(face + 0.002, gx0 - 0.05, gx1 + 0.05, wz0 - 0.05, wz1 + 0.05)} fill={C.edge} stroke="none" />
      {Array.from({ length: segs }, (_, i) => {
        const za = wz0 + gap + i * (segH + gap);
        return (
          <path key={i} d={onFront(face + 0.004, gx0, gx1, za, za + segH)} fill={i < lit ? LIT : C.shade} opacity={i < lit ? 1 : 0.75} stroke="none" />
        );
      })}
      {active && <path d={onFront(face + 0.004, gx0, gx1, wz0 - 0.2, wz0 - 0.12)} fill={LIT} className="fh-pulse" />}
    </g>
  );
}

/** The charging lead coiled on its holster while the car is unplugged. */
function holster(): string {
  const mx = (WALLBOX.x0 + WALLBOX.x1) / 2;
  const y = WALL + WALLBOX.d + 0.03;
  const z = WALLBOX.z0 + 0.2;
  const pts: V3[] = [];
  for (let i = 0; i <= 12; i++) {
    const a = Math.PI * (i / 12);
    pts.push([mx - 0.2 * Math.cos(a), y, z - 0.42 * Math.sin(a)]);
  }
  return line(pts);
}

export function WallboxArt({ plugged, P }: { plugged: boolean; P: ScenePalette }) {
  const { x0, x1, z0, z1, d } = WALLBOX;
  const b = box(x0, x1, WALL, WALL + d, z0, z1);
  const C = ENERGY.ev;
  const face = WALL + d + 0.005;
  const coil = holster();
  return (
    <g className="fh-edge">
      <path d={b.left} fill="#F4F7FB" stroke={C.edge} />
      <path d={b.right} fill="#D9E2EE" stroke={C.edge} />
      <path d={b.top} fill="#FFFFFF" stroke={C.edge} />
      <path d={onFront(face, x0 + 0.07, x1 - 0.07, z1 - 0.3, z1 - 0.1)} fill={C.mid} stroke="none" />
      <path d={onFront(face, x0 + 0.16, x1 - 0.16, z0 + 0.3, z0 + 0.46)} fill={plugged ? C.light : '#9FB0C4'} stroke="none" />
      <path d={onFront(face, x0 + 0.2, x1 - 0.2, z0 + 0.1, z0 + 0.2)} fill={C.shade} stroke="none" />
      {!plugged && (
        <g fill="none" strokeLinecap="round">
          <path d={coil} stroke={P.conduitEdge} strokeWidth={CONDUIT.casing} vectorEffect="non-scaling-stroke" />
          <path d={coil} stroke={P.conduit} strokeWidth={CONDUIT.width} vectorEffect="non-scaling-stroke" />
        </g>
      )}
    </g>
  );
}

/** Brand mark ("Cell"): hexagon outline with an energised core, centred on the hub's front. */
export function HubArt({ island }: { island: boolean }) {
  const { x0, x1, z0, z1, d } = HUB;
  const b = box(x0, x1, WALL, WALL + d, z0, z1);
  const C = ENERGY.hub;
  const face = WALL + d + 0.005;
  const [cx, cy] = iso([(x0 + x1) / 2, face, (z0 + z1) / 2 + 0.12]);
  const r = 11.5;
  const hex = Array.from({ length: 6 }, (_, i) => {
    const a = (Math.PI / 3) * i - Math.PI / 2;
    return `${i === 0 ? 'M' : 'L'}${(cx + r * Math.cos(a)).toFixed(1)} ${(cy + r * Math.sin(a)).toFixed(1)}`;
  }).join('') + 'Z';
  return (
    <g className="fh-edge">
      <path d={b.left} fill={C.mid} stroke={C.edge} />
      <path d={b.right} fill={C.shade} stroke={C.edge} />
      <path d={b.top} fill={C.light} stroke={C.edge} />
      <path d={onFront(face, x0 + 0.08, x1 - 0.08, z1 - 0.1, z1 - 0.05)} fill={C.light} stroke="none" />
      {[0.2, 0.3].map((z) => (
        <path key={z} d={onFront(face, x0 + 0.35, x1 - 0.35, z0 + z, z0 + z + 0.04)} fill={C.shade} stroke="none" />
      ))}
      <path d={hex} fill="none" stroke="#1D1A17" strokeWidth={2.4} strokeLinejoin="round" />
      <circle cx={cx} cy={cy} r={4.4} fill={island ? '#E0474A' : C.led} className="fh-core" />
    </g>
  );
}

function sideCircle(x: number, cy: number, cz: number, r: number, n = 24): string {
  const pts: V3[] = [];
  for (let i = 0; i < n; i++) {
    const a = (2 * Math.PI * i) / n;
    pts.push([x, cy + r * Math.cos(a), cz + r * Math.sin(a)]);
  }
  return poly(pts);
}

export function HeatPumpArt({ P, active }: { P: ScenePalette; active: boolean }) {
  const { x0, x1, y0, y1, z1 } = HEAT_PUMP;
  const base = 0.1;
  const b = box(x0, x1, y0, y1, base, z1);
  const feet = box(x0 + 0.12, x1 - 0.12, y0 + 0.12, y1 - 0.12, 0, base);
  const cy = y0 + 0.72;
  const cz = (base + z1) / 2;
  const fx = x1 + 0.005;
  const slats = [0.35, 0.55, 0.75, 0.95].map((z) => onSide(fx, y1 - 0.62, y1 - 0.14, z, z + 0.05));
  return (
    <g className="fh-edge">
      <path d={feet.right} fill={P.poleShade} stroke={P.unitEdge} className="fh-t" />
      <path d={b.left} fill={P.unitSide} stroke={P.unitEdge} className="fh-t" />
      <path d={b.right} fill={P.unit} stroke={P.unitEdge} className="fh-t" />
      <path d={b.top} fill={P.unit} stroke={P.unitEdge} className="fh-t" />
      <path d={sideCircle(fx, cy, cz, 0.5)} fill={P.grille} stroke={P.unitEdge} className="fh-t" />
      <path d={sideCircle(fx + 0.005, cy, cz, 0.3)} fill={P.unitSide} stroke="none" className="fh-t" />
      <path d={sideCircle(fx + 0.01, cy, cz, 0.1)} fill={P.grille} stroke="none" className="fh-t" />
      {slats.map((d, i) => <path key={i} d={d} fill={P.grille} stroke="none" className="fh-t" />)}
      {active && <path d={sideCircle(fx + 0.012, cy, cz, 0.54)} fill="none" stroke={ENERGY.window.lit} strokeWidth={2} className="fh-pulse" />}
    </g>
  );
}

export function MeterArt({ up }: { up: boolean }) {
  const { x0, x1, y0, y1, z1 } = METER;
  const b = box(x0, x1, y0, y1, 0, z1);
  const C = ENERGY.grid;
  const off = !up;
  const edge = off ? '#77747E' : C.edge;
  const face = y1 + 0.005;
  return (
    <g className="fh-edge">
      <path d={b.left} fill={off ? '#A7A4AE' : C.mid} stroke={edge} />
      <path d={b.right} fill={off ? '#8E8A9A' : C.shade} stroke={edge} />
      <path d={b.top} fill={off ? '#C2BFC8' : C.light} stroke={edge} />
      <path d={onFront(face, x0 + 0.12, x1 - 0.12, 0.15, z1 - 0.12)} fill="none" stroke={edge} />
      <path d={onFront(face + 0.002, x0 + 0.28, x1 - 0.28, z1 - 0.62, z1 - 0.3)} fill={off ? '#5C5966' : '#F4F2FF'} stroke={edge} />
      <path d={onFront(face + 0.004, x0 + 0.36, x0 + 0.62, z1 - 0.52, z1 - 0.4)} fill={off ? '#77747E' : C.mid} stroke="none" />
    </g>
  );
}
