// The household's EV on the driveway (hidden while it is away). The charging lead itself is a cable (Cables, front
// layer); the car carries the charge-port flap it plugs into.
import { iso, poly, type V3 } from '../iso';
import { ENERGY, type ScenePalette } from '../palette';
import { CAR, CHARGE_PORT } from '../scene';

function wheel(x: number, cy: number, r: number): string {
  const pts: V3[] = [];
  for (let i = 0; i < 18; i++) {
    const a = (2 * Math.PI * i) / 18;
    pts.push([x, cy + r * Math.cos(a), r + r * Math.sin(a)]);
  }
  return poly(pts);
}

export function CarArt({ P, plugged }: { P: ScenePalette; plugged: boolean }) {
  const C = ENERGY.ev;
  const { x0, x1, y0, y1 } = CAR;
  const zb = 0.33;
  const zt = 1.08;
  const zr = 1.7;
  const cx0 = x0 + 0.15;
  const cx1 = x1 - 0.15;
  const yA = y0 + 0.6;
  const yB = y0 + 1.25;
  const yC = y1 - 1.9;
  const yD = y1 - 1.15;
  const top = poly([[x0, y0, zt], [x1, y0, zt], [x1, y1, zt], [x0, y1, zt]]);
  const side = poly([[x1, y1, zt], [x1, y0, zt], [x1, y0, zb], [x1, y1 - 0.25, zb], [x1, y1, zb + 0.25]]);
  const nose = poly([[x0, y1, zt], [x1, y1, zt], [x1, y1, zb + 0.25], [x0, y1, zb + 0.25]]);
  const chin = poly([[x0, y1, zb + 0.25], [x1, y1, zb + 0.25], [x1, y1 - 0.25, zb], [x0, y1 - 0.25, zb]]);
  const cabinSide = poly([[cx1, yD, zt], [cx1, yC, zr], [cx1, yB, zr], [cx1, yA, zt]]);
  const roof = poly([[cx0, yB, zr], [cx1, yB, zr], [cx1, yC, zr], [cx0, yC, zr]]);
  const windshield = poly([[cx0, yC, zr], [cx1, yC, zr], [cx1, yD, zt], [cx0, yD, zt]]);
  const sideGlass = poly([[cx1 + 0.005, yD - 0.12, zt + 0.06], [cx1 + 0.005, yC - 0.02, zr - 0.07], [cx1 + 0.005, yB + 0.05, zr - 0.07], [cx1 + 0.005, yA + 0.15, zt + 0.06]]);
  const [sx, sy] = iso([(x0 + x1) / 2 + 0.3, (y0 + y1) / 2, 0]);
  const lamp = (a: number, b: number): string => poly([[a, y1 + 0.005, zt - 0.24], [b, y1 + 0.005, zt - 0.24], [b, y1 + 0.005, zt - 0.1], [a, y1 + 0.005, zt - 0.1]]);
  const [px, py] = iso(CHARGE_PORT);
  return (
    <g className="fh-edge">
      <ellipse cx={sx} cy={sy} rx={86} ry={33} fill={P.shadow} />
      <path d={chin} fill={C.edge} stroke={C.edge} />
      <path d={nose} fill={C.mid} stroke={C.edge} />
      <path d={side} fill={C.shade} stroke={C.edge} />
      <path d={top} fill={C.light} stroke={C.edge} />
      <path d={lamp(x0 + 0.13, x0 + 0.56)} fill="#FFF6DE" stroke="none" />
      <path d={lamp(x1 - 0.56, x1 - 0.13)} fill="#FFF6DE" stroke="none" />
      <path d={cabinSide} fill={C.shade} stroke={C.edge} />
      <path d={sideGlass} fill={C.glass} stroke="none" />
      <path d={windshield} fill={C.glassHi} stroke={C.edge} />
      <path d={roof} fill={C.mid} stroke={C.edge} />
      <path d={wheel(x1 + 0.01, y0 + 0.95, 0.4)} fill="#2A2D33" stroke="#1B1D21" />
      <path d={wheel(x1 + 0.02, y0 + 0.95, 0.18)} fill="#8B929C" stroke="none" />
      <path d={wheel(x1 + 0.01, y1 - 1.05, 0.4)} fill="#2A2D33" stroke="#1B1D21" />
      <path d={wheel(x1 + 0.02, y1 - 1.05, 0.18)} fill="#8B929C" stroke="none" />
      <circle cx={px} cy={py} r={plugged ? 5 : 3.5} fill={plugged ? C.light : C.shade} stroke={C.edge} />
    </g>
  );
}

/** Empty bay marker while the car is away. */
export function CarAwayArt() {
  const { x0, x1, y0, y1 } = CAR;
  return (
    <path
      d={poly([[x0, y0, 0.01], [x1, y0, 0.01], [x1, y1, 0.01], [x0, y1, 0.01]])}
      fill="none"
      stroke={ENERGY.ev.mid}
      strokeOpacity={0.7}
      strokeWidth={3}
      strokeDasharray="10 8"
    />
  );
}
