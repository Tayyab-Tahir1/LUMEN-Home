// The phone's card surface: 22 px radius, soft lift, an icon tile beside the eyebrow — the native-app
// counterpart of the desktop's `Card` (which stays untouched for the desktop).
import clsx from 'clsx';
import type { ReactNode } from 'react';

export interface MCardProps {
  eyebrow: ReactNode;
  title?: ReactNode;
  /** A duotone icon, drawn in a tinted tile of `accent`. */
  icon?: ReactNode;
  accent?: string;
  action?: ReactNode;
  children?: ReactNode;
  className?: string;
  'data-testid'?: string;
  'aria-label'?: string;
}

export function MCard({ eyebrow, title, icon, accent = 'var(--color-primary)', action, children, className, ...rest }: MCardProps) {
  return (
    <section className={clsx('m-card', className)} data-testid={rest['data-testid']} aria-label={rest['aria-label']}>
      <header className="flex items-center gap-3">
        {icon && (
          <span className="m-icon-tile" style={{ background: `color-mix(in srgb, ${accent} 14%, transparent)` }}>
            {icon}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <div className="m-eyebrow">{eyebrow}</div>
          {title && <h2 className="m-card-title">{title}</h2>}
        </div>
        {action}
      </header>
      {children}
    </section>
  );
}
