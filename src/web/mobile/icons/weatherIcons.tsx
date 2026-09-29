// Duotone weather icons for the Home title's weather pill: moon, cloud, sun behind cloud, rain, snow.
import { DuoFrame, type DuoIconProps } from './DuoFrame';

const CLOUD = 'M7.2 17.4H16.9A3.9 3.9 0 0 0 17.3 9.6A5.4 5.4 0 0 0 6.8 10.9A3.3 3.3 0 0 0 7.2 17.4Z';
const LOW_CLOUD = 'M7.2 14.6H16.9A3.6 3.6 0 0 0 17.3 7.4A5 5 0 0 0 6.8 8.6A3 3 0 0 0 7.2 14.6Z';

export function IconMoon(props: DuoIconProps) {
  const d = 'M19.2 14.6A7.6 7.6 0 1 1 9.4 4.8A6.2 6.2 0 0 0 19.2 14.6Z';
  return (
    <DuoFrame {...props}>
      {(t) => (
        <>
          <path d={d} {...t.soft} />
          <path d={d} {...t.line} />
          <circle cx={18.4} cy={5.6} r={1.1} fill={t.base} />
        </>
      )}
    </DuoFrame>
  );
}

export function IconCloud(props: DuoIconProps) {
  return (
    <DuoFrame {...props}>
      {(t) => (
        <>
          <path d={CLOUD} {...t.soft} />
          <path d={CLOUD} {...t.line} />
        </>
      )}
    </DuoFrame>
  );
}

/** Sun half behind a cloud; the sun keeps the solar colour, the cloud takes `color`. */
export function IconPartly({ sunColor = 'var(--color-pv)', ...props }: DuoIconProps & { sunColor?: string }) {
  return (
    <DuoFrame {...props}>
      {(t) => (
        <>
          <circle cx={9} cy={8.4} r={3.6} fill={sunColor} />
          <path d="M9 2.4V3.4M3 8.4H4M4.8 4.2L5.5 4.9M13.2 4.2L12.5 4.9" stroke={sunColor} strokeWidth={1.6} strokeLinecap="round" />
          <path d="M8.2 19.4H17.4A3.6 3.6 0 0 0 17.8 12.2A5 5 0 0 0 8.2 13.4A3 3 0 0 0 8.2 19.4Z" fill="var(--color-surface)" />
          <path d="M8.2 19.4H17.4A3.6 3.6 0 0 0 17.8 12.2A5 5 0 0 0 8.2 13.4A3 3 0 0 0 8.2 19.4Z" {...t.soft} />
          <path d="M8.2 19.4H17.4A3.6 3.6 0 0 0 17.8 12.2A5 5 0 0 0 8.2 13.4A3 3 0 0 0 8.2 19.4Z" {...t.line} />
        </>
      )}
    </DuoFrame>
  );
}

export function IconRain(props: DuoIconProps) {
  return (
    <DuoFrame {...props}>
      {(t) => (
        <>
          <path d={LOW_CLOUD} {...t.soft} />
          <path d={LOW_CLOUD} {...t.line} />
          <path d="M8.6 17.4L7.6 20.2M12.4 17.4L11.4 20.2M16.2 17.4L15.2 20.2" stroke={t.base} strokeWidth={1.8} strokeLinecap="round" />
        </>
      )}
    </DuoFrame>
  );
}

export function IconSnow(props: DuoIconProps) {
  return (
    <DuoFrame {...props}>
      {(t) => (
        <>
          <path d={LOW_CLOUD} {...t.soft} />
          <path d={LOW_CLOUD} {...t.line} />
          {[8.2, 12, 15.8].map((x, i) => (
            <circle key={x} cx={x} cy={i === 1 ? 19.6 : 18.2} r={1.2} fill={t.base} />
          ))}
        </>
      )}
    </DuoFrame>
  );
}
