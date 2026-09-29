// Form controls in the Lumen style: segmented radio group, switch and range slider. All keyboard-accessible.
import clsx from 'clsx';
import { LoaderCircle } from 'lucide-react';
import { useId, type CSSProperties, type ReactNode } from 'react';

export interface SegmentOption<T extends string> {
  value: T;
  label: ReactNode;
  hint?: string;
}

export interface SegmentedProps<T extends string> {
  label: string;
  value: T;
  options: readonly SegmentOption<T>[];
  onChange: (v: T) => void;
  pending?: boolean;
  size?: 'sm' | 'md';
  className?: string;
}

export function Segmented<T extends string>({ label, value, options, onChange, pending, size = 'md', className }: SegmentedProps<T>) {
  const move = (dir: 1 | -1): void => {
    const i = options.findIndex((o) => o.value === value);
    const next = options[(i + dir + options.length) % options.length];
    if (next) onChange(next.value);
  };
  return (
    <div
      role="radiogroup"
      aria-label={label}
      aria-busy={pending || undefined}
      className={clsx('lumen-segmented', size === 'sm' && 'lumen-segmented-sm', className)}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
          e.preventDefault();
          move(1);
        } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
          e.preventDefault();
          move(-1);
        }
      }}
    >
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on ? 0 : -1}
            title={o.hint}
            onClick={() => onChange(o.value)}
            className={clsx('lumen-segment', on && 'is-on')}
          >
            {o.label}
            {on && pending && <LoaderCircle size={12} className="ml-1 inline animate-spin" aria-hidden />}
          </button>
        );
      })}
    </div>
  );
}

export interface ToggleProps {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  pending?: boolean;
  description?: ReactNode;
  className?: string;
}

export function Toggle({ label, checked, onChange, pending, description, className }: ToggleProps) {
  const id = useId();
  return (
    <div className={clsx('flex items-start gap-3', className)}>
      <div className="min-w-0 flex-1">
        <label htmlFor={id} className="text-small font-medium">
          {label}
        </label>
        {description && <p className="mt-0.5 text-caption font-normal text-ink-2">{description}</p>}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-busy={pending || undefined}
        onClick={() => onChange(!checked)}
        className={clsx('lumen-switch', checked && 'is-on', pending && 'is-pending')}
      >
        <span className="lumen-switch-knob" />
      </button>
    </div>
  );
}

export interface SliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
  /** Fires when the user releases the thumb (pointer up / key up) — send commands here. */
  onCommit: (v: number) => void;
  format: (v: number) => string;
  pending?: boolean;
  accent?: string;
  className?: string;
  'data-testid'?: string;
}

export function Slider({ label, value, min, max, step = 1, onChange, onCommit, format, pending, accent, className, ...rest }: SliderProps) {
  const id = useId();
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <div className={clsx('flex flex-col gap-1.5', className)}>
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={id} className="text-small font-medium">
          {label}
        </label>
        <span className="num flex items-center gap-1 font-mono text-small">
          {pending && <LoaderCircle size={12} className="animate-spin text-ink-2" aria-label="Saving" />}
          {format(value)}
        </span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-valuetext={format(value)}
        data-testid={rest['data-testid']}
        onChange={(e) => onChange(Number(e.target.value))}
        onPointerUp={(e) => onCommit(Number((e.target as HTMLInputElement).value))}
        onKeyUp={(e) => {
          if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'].includes(e.key)) {
            onCommit(Number((e.target as HTMLInputElement).value));
          }
        }}
        className="lumen-range"
        style={{ '--range-pct': `${pct}%`, '--range-accent': accent ?? 'var(--color-primary)' } as CSSProperties}
      />
    </div>
  );
}
