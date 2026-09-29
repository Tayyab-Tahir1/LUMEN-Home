// The house figure's right half: heat pump, wallbox, the car on the driveway (or a "Car away" tag), plus the
// shared SVG defs (window glow).
import { GROUND_Y, PARTS } from './houseGeometry';
import type { HousePalette } from './housePalette';

const { heatPump: hp, charger, car } = PARTS;

export function HouseDefs() {
  return (
    <defs>
      <radialGradient id="house-window-glow">
        <stop offset="0%" stopColor="#FFD9A0" stopOpacity="0.55" />
        <stop offset="100%" stopColor="#FFD9A0" stopOpacity="0" />
      </radialGradient>
    </defs>
  );
}

export function HeatPump({ p }: { p: HousePalette }) {
  const cx = hp.x + 12;
  const cy = hp.y + 16;
  return (
    <g aria-hidden="true">
      <ellipse cx={hp.x + hp.w / 2} cy={GROUND_Y + 2} rx={hp.w / 2 + 2} ry={3} fill={p.shadow} />
      <rect x={hp.x + 3} y={GROUND_Y - 4} width={4} height={4} fill={p.heatPumpGrille} />
      <rect x={hp.x + hp.w - 7} y={GROUND_Y - 4} width={4} height={4} fill={p.heatPumpGrille} />
      <rect x={hp.x} y={hp.y} width={hp.w} height={hp.h - 4} rx={4} fill={p.heatPump} />
      <rect x={hp.x} y={hp.y + hp.h - 10} width={hp.w} height={6} rx={2} fill={p.heatPumpGrille} opacity={0.45} />
      <circle cx={cx} cy={cy - 2} r={9} fill={p.heatPumpGrille} opacity={0.35} />
      <circle cx={cx} cy={cy - 2} r={9} fill="none" stroke={p.heatPumpGrille} strokeWidth={1.5} />
      <path d={`M${cx} ${cy - 2} l0 -7 M${cx} ${cy - 2} l6 3.5 M${cx} ${cy - 2} l-6 3.5`} stroke={p.heatPumpGrille} strokeWidth={2} strokeLinecap="round" />
      <path d={`M${hp.x + 26} ${hp.y + 7} h6 M${hp.x + 26} ${hp.y + 12} h6 M${hp.x + 26} ${hp.y + 17} h6`} stroke={p.heatPumpGrille} strokeWidth={1.6} strokeLinecap="round" />
    </g>
  );
}

export interface ChargerProps {
  p: HousePalette;
  /** Light the status strip while the car is plugged in. */
  active: boolean;
}

export function Charger({ p, active }: ChargerProps) {
  return (
    <g aria-hidden="true">
      <rect x={charger.x} y={charger.y} width={charger.w} height={charger.h} rx={3} fill={p.casing} />
      <rect x={charger.x + charger.w - 3} y={charger.y + 2} width={2} height={charger.h - 4} rx={1} fill={p.casingShade} />
      <rect x={charger.x + 2.5} y={charger.y + 5} width={4} height={8} rx={1.5} fill={active ? 'var(--color-ev)' : p.casingShade} />
      <circle cx={charger.x + 5} cy={272} r={2.4} fill={p.carShade} />
    </g>
  );
}

const BODY =
  'M254 290 V277 C254 273 256 271 260 270 L272 266.5 L286 255 C288.5 253 291 252 294 252 H322 C325.5 252 328.5 253.5 330.5 256 L341.5 267 L347 269 C350.5 270.5 352 273 352 277 V290 Z';

export interface CarProps {
  p: HousePalette;
  /** Lit windows at night read as the cabin's reflection of the porch light, not headlights. */
  night: boolean;
}

/** A hatchback in side view, nose right, charge port on the left rear — plugged into the wallbox. */
export function Car({ p, night }: CarProps) {
  const wheel = (cx: number) => (
    <g key={cx}>
      <circle cx={cx} cy={290} r={10} fill={p.tyre} />
      <circle cx={cx} cy={290} r={5} fill={p.rim} />
      <circle cx={cx} cy={290} r={1.8} fill={p.tyre} />
    </g>
  );
  return (
    <g aria-hidden="true" data-testid="house-car">
      <path d={`M${charger.x + 5} 272 C ${charger.x + 8} 286, 252 286, 256 279`} fill="none" stroke={p.carShade} strokeWidth={2.6} strokeLinecap="round" />
      <path d={BODY} fill={p.carBody} />
      <path d="M254 282 H352 V290 H254 Z" fill={p.carShade} />
      <path d="M287 266 L294.5 257 H307 V266 Z M310 257 H321.5 C323.5 257 325 258 326 259.5 L331.5 266 H310 Z" fill={p.carGlass} opacity={night ? 0.7 : 1} />
      <rect x={345} y={271} width={6} height={3.5} rx={1.5} fill="#FFE6B3" />
      <rect x={254.5} y={271} width={4} height={3.5} rx={1.5} fill="var(--color-crit)" opacity={0.85} />
      <rect x={262} y={276} width={6} height={3} rx={1.2} fill="var(--color-ev)" />
      {wheel(274)}
      {wheel(331)}
    </g>
  );
}

/** Empty driveway while the car is out: a quiet dashed bay and a small tag. */
export function CarAway({ p }: { p: HousePalette }) {
  return (
    <g aria-hidden="true" data-testid="house-car-away">
      <rect x={car.x + 4} y={GROUND_Y - 1} width={car.w - 8} height={4} rx={2} fill={p.groundEdge} opacity={0.7} />
      <rect x={262} y={268} width={82} height={28} rx={14} fill={p.casing} opacity={0.92} stroke={p.track} strokeDasharray="4 3" />
      <text x={303} y={286.5} textAnchor="middle" fontSize={12.5} fontWeight={500} fill="#5E5750" fontFamily="var(--font-sans)">
        Car away
      </text>
    </g>
  );
}
