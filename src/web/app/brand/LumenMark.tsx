import { HOME_STATE_CORE, type HomeState } from '../homeState';

export interface LumenMarkProps {
  size?: number;
  /** Outline colour: light ink on dark surfaces (default), `#1D1A17` on the light customer app. */
  ink?: string;
  /** Home state sets the core colour; never use source colours on the mark. */
  state?: HomeState;
  className?: string;
  title?: string;
}

/** The "Cell" mark: hexagon outline (never filled or rotated) with an energised core. */
export function LumenMark({ size = 24, ink = '#E6EAF0', state = 'normal', className, title = 'Lumen' }: LumenMarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      role="img"
      aria-label={title}
      data-testid="lumen-mark"
      data-state={state}
      className={className}
    >
      <path
        d="M12 2.5 20.2 7.25v9.5L12 21.5 3.8 16.75v-9.5L12 2.5Z"
        fill="none"
        stroke={ink}
        strokeWidth={1.8}
        strokeLinejoin="round"
      />
      <circle cx={12} cy={12} r={3.6} fill={HOME_STATE_CORE[state]} style={{ transition: 'fill 600ms var(--ease-out-expo)' }} />
    </svg>
  );
}
