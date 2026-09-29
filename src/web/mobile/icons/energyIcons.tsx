// Duotone icons for the energy parts: sun, battery (with a live fill level), car, house, pylon, heat pump, bolt.
import { DuoFrame, STROKE, type DuoIconProps } from './DuoFrame';

const RAYS = Array.from({ length: 8 }, (_, i) => {
  const a = (i * Math.PI) / 4;
  const r0 = 8.2;
  const r1 = 10.4;
  return `M${(12 + Math.cos(a) * r0).toFixed(2)} ${(12 + Math.sin(a) * r0).toFixed(2)}L${(12 + Math.cos(a) * r1).toFixed(2)} ${(12 + Math.sin(a) * r1).toFixed(2)}`;
}).join('');

export function IconSun(props: DuoIconProps) {
  return (
    <DuoFrame {...props}>
      {(t) => (
        <>
          <circle cx={12} cy={12} r={6.4} {...t.soft} fillOpacity={t.filled ? 0.45 : 0.28} />
          <circle cx={12} cy={12} r={4.3} fill={t.base} />
          <path d={RAYS} {...t.line} />
        </>
      )}
    </DuoFrame>
  );
}

/** Battery lying on its side; `level` (0–1) fills the cell from the left in the base tone. */
export function IconBattery({ level = 0.6, ...props }: DuoIconProps & { level?: number }) {
  const k = Math.max(0, Math.min(1, level));
  return (
    <DuoFrame {...props}>
      {(t) => (
        <>
          <rect x={2.5} y={7} width={17} height={10} rx={2.6} {...t.soft} />
          <rect x={2.5} y={7} width={17} height={10} rx={2.6} {...t.line} />
          <rect x={20.2} y={10} width={2} height={4} rx={1} fill={t.base} />
          {k > 0.02 && <rect x={4.6} y={9.1} width={12.8 * k} height={5.8} rx={1.2} fill={t.detail} />}
        </>
      )}
    </DuoFrame>
  );
}

export function IconCar(props: DuoIconProps) {
  const body = 'M3.2 16.2V13.5C3.2 12.6 3.8 11.8 4.7 11.5L6.6 10.9L8.5 7.9C8.9 7.3 9.6 6.9 10.3 6.9H14.1C14.8 6.9 15.4 7.2 15.8 7.8L18 10.9L19.3 11.3C20.2 11.6 20.8 12.4 20.8 13.3V16.2Z';
  return (
    <DuoFrame {...props}>
      {(t) => (
        <>
          <path d={body} {...t.soft} />
          <path d={body} {...t.line} />
          <path d="M9.3 10.7L10.4 8.8H13.9L15.2 10.7Z" fill={t.detail} />
          <circle cx={7.6} cy={16.4} r={2.3} fill={t.base} />
          <circle cx={16.4} cy={16.4} r={2.3} fill={t.base} />
          <circle cx={7.6} cy={16.4} r={0.8} fill={props.knock ?? 'var(--color-surface)'} />
          <circle cx={16.4} cy={16.4} r={0.8} fill={props.knock ?? 'var(--color-surface)'} />
        </>
      )}
    </DuoFrame>
  );
}

export function IconHouse(props: DuoIconProps) {
  return (
    <DuoFrame {...props}>
      {(t) => (
        <>
          <path d="M5.5 10.3L12 5L18.5 10.3V19.5H5.5Z" {...t.soft} />
          <path d="M3 11.6L12 4.2L21 11.6" {...t.line} />
          <path d="M5.5 10.2V19.5H18.5V10.2" {...t.line} />
          <rect x={10} y={13.6} width={4} height={5.9} rx={1} fill={t.detail} />
        </>
      )}
    </DuoFrame>
  );
}

export function IconPylon(props: DuoIconProps) {
  return (
    <DuoFrame {...props}>
      {(t) => (
        <>
          <path d="M12 3.2L7.6 20.8H16.4Z" {...t.soft} />
          <path d="M12 3.2L7.6 20.8M12 3.2L16.4 20.8M5.2 7.6H18.8M6.6 11H17.4M9.4 14.6L14.6 20.8M14.6 14.6L9.4 20.8M5.6 20.8H18.4" {...t.line} />
        </>
      )}
    </DuoFrame>
  );
}

export function IconHeatPump(props: DuoIconProps) {
  return (
    <DuoFrame {...props}>
      {(t) => (
        <>
          <rect x={2.8} y={5} width={18.4} height={13.4} rx={2.6} {...t.soft} />
          <rect x={2.8} y={5} width={18.4} height={13.4} rx={2.6} {...t.line} />
          <circle cx={9.2} cy={11.7} r={4} fill="none" stroke={t.detail} strokeWidth={STROKE} />
          <path d="M9.2 11.7L9.2 8.6M9.2 11.7L11.9 13.3M9.2 11.7L6.5 13.3" stroke={t.detail} strokeWidth={1.4} strokeLinecap="round" />
          <path d="M15.6 8.9H18.4M15.6 11.7H18.4M15.6 14.5H18.4" stroke={t.detail} strokeWidth={STROKE} strokeLinecap="round" />
          <path d="M5.5 18.4V20M18.5 18.4V20" {...t.line} />
        </>
      )}
    </DuoFrame>
  );
}

export function IconBolt(props: DuoIconProps) {
  const d = 'M13.4 2.6L5.4 13.4H11.2L10.2 21.4L18.6 10.2H12.8Z';
  return (
    <DuoFrame {...props}>
      {(t) => (
        <>
          <path d={d} {...t.soft} fillOpacity={t.filled ? 1 : 0.32} />
          <path d={d} {...t.line} />
        </>
      )}
    </DuoFrame>
  );
}
