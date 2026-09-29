// Duotone icons for the app shell: tabs (chart, receipt, shield, sparkle), alerts (storm) and decision notes (info).
import { DuoFrame, type DuoIconProps } from './DuoFrame';

export function IconChart(props: DuoIconProps) {
  return (
    <DuoFrame {...props}>
      {(t) => (
        <>
          <rect x={4} y={12.5} width={4} height={7.5} rx={1.2} {...t.soft} />
          <rect x={10} y={8.5} width={4} height={11.5} rx={1.2} {...t.soft} />
          <rect x={16} y={4.5} width={4} height={15.5} rx={1.2} fill={t.base} />
          <rect x={4} y={12.5} width={4} height={7.5} rx={1.2} {...t.line} />
          <rect x={10} y={8.5} width={4} height={11.5} rx={1.2} {...t.line} />
          <path d="M2.8 20.6H21.2" {...t.line} />
        </>
      )}
    </DuoFrame>
  );
}

export function IconReceipt(props: DuoIconProps) {
  const d = 'M5.8 3.4H18.2V20.6L16.1 19.1L14 20.6L12 19.1L10 20.6L7.9 19.1L5.8 20.6Z';
  return (
    <DuoFrame {...props}>
      {(t) => (
        <>
          <path d={d} {...t.soft} />
          <path d={d} {...t.line} />
          <path d="M9 8H15M9 11.4H15M9 14.8H12.4" stroke={t.detail} strokeWidth={1.8} strokeLinecap="round" />
        </>
      )}
    </DuoFrame>
  );
}

export function IconShield(props: DuoIconProps) {
  const d = 'M12 3.1L19 5.9V11.4C19 15.7 16.1 19.3 12 20.8C7.9 19.3 5 15.7 5 11.4V5.9Z';
  return (
    <DuoFrame {...props}>
      {(t) => (
        <>
          <path d={d} {...t.soft} />
          <path d={d} {...t.line} />
          <path d="M8.9 12L11.2 14.3L15.3 10.1" fill="none" stroke={t.detail} strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
    </DuoFrame>
  );
}

export function IconSparkle(props: DuoIconProps) {
  const big = 'M10.5 3.2C11.1 7.7 12.8 9.4 17.3 10C12.8 10.6 11.1 12.3 10.5 16.8C9.9 12.3 8.2 10.6 3.7 10C8.2 9.4 9.9 7.7 10.5 3.2Z';
  const small = 'M17.6 14.6C17.9 16.4 18.6 17.1 20.4 17.4C18.6 17.7 17.9 18.4 17.6 20.2C17.3 18.4 16.6 17.7 14.8 17.4C16.6 17.1 17.3 16.4 17.6 14.6Z';
  return (
    <DuoFrame {...props}>
      {(t) => (
        <>
          <path d={big} {...t.soft} />
          <path d={big} {...t.line} />
          <path d={small} fill={t.base} />
        </>
      )}
    </DuoFrame>
  );
}

export function IconStorm(props: DuoIconProps) {
  const cloud = 'M7.2 15.6H16.8A3.9 3.9 0 0 0 17.2 7.8A5.4 5.4 0 0 0 6.8 9.1A3.3 3.3 0 0 0 7.2 15.6Z';
  return (
    <DuoFrame {...props}>
      {(t) => (
        <>
          <path d={cloud} {...t.soft} />
          <path d={cloud} {...t.line} />
          <path d="M12.6 12.4L10.6 16.4H13.2L11.6 20.4" fill="none" stroke={t.base} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
    </DuoFrame>
  );
}

export function IconInfo(props: DuoIconProps) {
  return (
    <DuoFrame {...props}>
      {(t) => (
        <>
          <circle cx={12} cy={12} r={8.6} {...t.soft} />
          <circle cx={12} cy={12} r={8.6} {...t.line} />
          <path d="M12 11V16.2" stroke={t.detail} strokeWidth={2} strokeLinecap="round" />
          <circle cx={12} cy={7.9} r={1.2} fill={t.detail} />
        </>
      )}
    </DuoFrame>
  );
}
