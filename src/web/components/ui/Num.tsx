import clsx from 'clsx';
import { splitUnit } from './numParts';

export interface NumProps {
  /** Pre-formatted value from shared/format, e.g. formatKw(3.4) → "3.4 kW". */
  value: string;
  className?: string;
  /** Unit runs render at 60 % size in the secondary ink (brand rule). */
  unitClassName?: string;
  'data-testid'?: string;
}

/** Number in Plex Mono with units at 60 % in the secondary ink: **3.4** kW. */
export function Num({ value, className, unitClassName, ...rest }: NumProps) {
  return (
    <span className={clsx('num font-mono', className)} data-testid={rest['data-testid']} aria-label={value}>
      {splitUnit(value).map((p, i) =>
        p.unit ? (
          <span key={i} className={clsx('lumen-unit', unitClassName)} aria-hidden>
            {p.text}
          </span>
        ) : (
          <span key={i} aria-hidden>
            {p.text}
          </span>
        ),
      )}
    </span>
  );
}
