// Rooftop PV array on the front slope. Glass brightens with sky clearness and output; snow covers it when present.
import { mixHex } from '../../../app/brand/sky';
import { poly } from '../iso';
import { ENERGY } from '../palette';
import { PV, roofPt } from '../scene';
import { PV_PEEKS } from './snowLayout';

export interface PvArtProps {
  cols: number;
  /** 0–1 sky clearness. */
  clearness: number;
  /** 0–1 output relative to the array's peak. */
  output: number;
  snow: boolean;
  dark: boolean;
}

export function PvArt({ cols, clearness, output, snow, dark }: PvArtProps) {
  const C = ENERGY.pv;
  const lift = 0.1;
  const width = (PV.x1 - PV.x0) / cols;
  const rowH = (PV.v1 - PV.v0) / PV.rows;
  const gap = 0.05;
  const vGap = 0.018;
  const cell = snow ? C.snow : mixHex(C.cell, '#6C788C', dark ? 0 : Math.max(0, 0.55 - clearness * 0.55));
  const panels: string[] = [];
  const lines: string[] = [];
  const peeks: string[] = [];
  for (let r = 0; r < PV.rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x0 = PV.x0 + c * width + gap;
      const x1 = PV.x0 + (c + 1) * width - gap;
      const v0 = PV.v0 + r * rowH + vGap;
      const v1 = PV.v0 + (r + 1) * rowH - vGap;
      panels.push(poly([roofPt(x0, v1, lift), roofPt(x1, v1, lift), roofPt(x1, v0, lift), roofPt(x0, v0, lift)]));
      const peek = PV_PEEKS.find(([pr, pc]) => pr === r && pc === c);
      if (snow && peek) {
        const top = v0 + (v1 - v0) * peek[2];
        peeks.push(poly([roofPt(x0 + 0.03, top, lift + 0.004), roofPt(x1 - 0.03, top - 0.012, lift + 0.004), roofPt(x1 - 0.03, v0 + 0.004, lift + 0.004), roofPt(x0 + 0.03, v0 + 0.004, lift + 0.004)]));
      }
      for (let k = 1; k < 3; k++) {
        const v = v0 + ((v1 - v0) * k) / 3;
        lines.push(poly([roofPt(x0 + 0.04, v, lift + 0.005), roofPt(x1 - 0.04, v, lift + 0.005), roofPt(x1 - 0.04, v + 0.004, lift + 0.005), roofPt(x0 + 0.04, v + 0.004, lift + 0.005)]));
      }
    }
  }
  const all = poly([roofPt(PV.x0, PV.v1, lift + 0.01), roofPt(PV.x1, PV.v1, lift + 0.01), roofPt(PV.x1, PV.v0, lift + 0.01), roofPt(PV.x0, PV.v0, lift + 0.01)]);
  const rail = poly([roofPt(PV.x0 - 0.05, PV.v0, 0.02), roofPt(PV.x1 + 0.05, PV.v0, 0.02), roofPt(PV.x1 + 0.05, PV.v0 - 0.03, 0.08), roofPt(PV.x0 - 0.05, PV.v0 - 0.03, 0.08)]);
  const sheen = snow || dark ? 0 : Math.min(0.55, 0.1 + output * 0.45) * (0.4 + 0.6 * clearness);
  return (
    <g>
      <defs>
        <linearGradient id="fh-pv-sheen" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor={C.sheen} stopOpacity={0} />
          <stop offset="0.55" stopColor={C.sheen} stopOpacity={0.9} />
          <stop offset="1" stopColor="#FFFFFF" stopOpacity={0.6} />
        </linearGradient>
      </defs>
      <path d={rail} fill="#4A4540" />
      {panels.map((d, i) => (
        <path key={i} d={d} fill={cell} stroke={C.frame} strokeWidth={1} vectorEffect="non-scaling-stroke" className="fh-t" />
      ))}
      {!snow && lines.map((d, i) => <path key={`l${i}`} d={d} fill={C.cellHi} opacity={0.7} />)}
      {snow && lines.map((d, i) => <path key={`s${i}`} d={d} fill={C.snowShade} opacity={0.9} />)}
      {peeks.map((d, i) => <path key={`p${i}`} d={d} fill={C.cell} opacity={0.85} data-snow-peek />)}
      <path d={all} fill="url(#fh-pv-sheen)" opacity={sheen} style={{ transition: 'opacity 600ms' }} pointerEvents="none" />
    </g>
  );
}
