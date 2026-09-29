// Street pole with the service drop to the house meter. Greys out when the grid is down.
import { box, iso, line, type V3 } from '../iso';
import { ENERGY, type ScenePalette } from '../palette';
import { POLE, POLE_TOP } from '../scene';

function sagLine(a: V3, b: V3, drop: number, n = 16): string {
  const pts: V3[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    pts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t - drop * 4 * t * (1 - t)]);
  }
  return line(pts);
}

const PHASES = [-0.95, 0, 0.95];
/** Street wires: thin enough to read as overhead lines, never a hairline (≈ 2 px on the desktop frame). */
const WIRE = 2.6;

export function GridPoleArt({ P, up }: { P: ScenePalette; up: boolean }) {
  const C = ENERGY.grid;
  const w = 0.17;
  const pole = box(POLE.x - w, POLE.x + w, POLE.y - w, POLE.y + w, 0, POLE.h);
  const armZ = POLE.h - 0.55;
  const arm = box(POLE.x - POLE.arm, POLE.x + POLE.arm, POLE.y - 0.09, POLE.y + 0.09, armZ - 0.18, armZ);
  const ins = PHASES.map((dx) => box(POLE.x + dx - 0.085, POLE.x + dx + 0.085, POLE.y - 0.085, POLE.y + 0.085, armZ, armZ + 0.32));
  const wireColor = up ? P.wire : C.off;
  const far: V3 = [POLE.x + 3.6, POLE.y, armZ + 0.1];
  const near: V3 = [POLE.x - 6, POLE.y, armZ + 0.1];
  const [bx, by] = iso([POLE.x, POLE.y, 0]);
  return (
    <g className="fh-edge">
      <ellipse cx={bx + 10} cy={by + 2} rx={16} ry={6} fill={P.shadow} />
      <defs>
        <linearGradient id="fh-wire-fade" gradientUnits="userSpaceOnUse" x1={iso([POLE.x, POLE.y, armZ])[0]} y1={0} x2={iso(far)[0]} y2={0}>
          <stop offset="0" stopColor={wireColor} stopOpacity={0.85} />
          <stop offset="1" stopColor={wireColor} stopOpacity={0} />
        </linearGradient>
      </defs>
      {PHASES.map((dx) => (
        <path key={`f${dx}`} d={sagLine([POLE.x + dx, POLE.y, armZ + 0.26], [far[0] + dx, far[1], far[2]], 0.3)} fill="none" stroke="url(#fh-wire-fade)" strokeWidth={WIRE} strokeLinecap="round" strokeDasharray={up ? undefined : '6 6'} />
      ))}
      {PHASES.map((dx) => (
        <path key={`n${dx}`} d={sagLine([near[0] + dx, near[1], near[2]], [POLE.x + dx, POLE.y, armZ + 0.26], 0.2)} fill="none" stroke={wireColor} strokeWidth={WIRE} strokeLinecap="round" opacity={0.8} strokeDasharray={up ? undefined : '6 6'} />
      ))}
      <path d={pole.left} fill={P.pole} stroke={P.poleShade} className="fh-t" />
      <path d={pole.right} fill={P.poleShade} stroke={P.poleShade} className="fh-t" />
      <path d={pole.top} fill={P.pole} stroke={P.poleShade} className="fh-t" />
      <path d={arm.left} fill={P.pole} stroke={P.poleShade} className="fh-t" />
      <path d={arm.right} fill={P.poleShade} stroke={P.poleShade} className="fh-t" />
      <path d={arm.top} fill={P.pole} stroke={P.poleShade} className="fh-t" />
      {ins.map((b, i) => (
        <g key={i}>
          <path d={b.left} fill={up ? C.mid : C.off} stroke={up ? C.edge : '#6E6A78'} />
          <path d={b.right} fill={up ? C.shade : '#77737F'} stroke={up ? C.edge : '#6E6A78'} />
          <path d={b.top} fill={up ? C.light : '#B5B2BC'} stroke={up ? C.edge : '#6E6A78'} />
        </g>
      ))}
      <circle cx={iso(POLE_TOP)[0]} cy={iso(POLE_TOP)[1]} r={4.5} fill={up ? C.mid : C.off} stroke={up ? C.edge : '#6E6A78'} />
    </g>
  );
}
