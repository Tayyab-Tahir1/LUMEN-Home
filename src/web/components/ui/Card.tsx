import clsx from 'clsx';
import type { ReactNode } from 'react';

export interface CardProps {
  /** Small uppercase label above the title ("Backup", "Today"). */
  eyebrow?: ReactNode;
  title?: ReactNode;
  /** Right-aligned header slot (link, toggle, chip). */
  action?: ReactNode;
  children?: ReactNode;
  className?: string;
  bodyClassName?: string;
  as?: 'section' | 'article' | 'div';
  'aria-label'?: string;
  'data-testid'?: string;
}

/** The one surface: white card, hairline border, soft lift. Island mode re-skins it through CSS variables. */
export function Card({ eyebrow, title, action, children, className, bodyClassName, as = 'section', ...rest }: CardProps) {
  const Tag = as;
  const hasHeader = eyebrow !== undefined || title !== undefined || action !== undefined;
  return (
    <Tag className={clsx('lumen-card', className)} aria-label={rest['aria-label']} data-testid={rest['data-testid']}>
      {hasHeader && (
        <header className="flex items-start gap-3 px-5 pt-4">
          <div className="min-w-0 flex-1">
            {eyebrow !== undefined && <div className="lumen-eyebrow">{eyebrow}</div>}
            {title !== undefined && <h2 className="mt-0.5 text-h3 font-semibold tracking-[-0.005em]">{title}</h2>}
          </div>
          {action !== undefined && <div className="shrink-0">{action}</div>}
        </header>
      )}
      <div className={clsx(hasHeader ? 'px-5 pt-3 pb-5' : 'p-5', bodyClassName)}>{children}</div>
    </Tag>
  );
}

/** Uppercase section label used outside cards. */
export function Eyebrow({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={clsx('lumen-eyebrow', className)}>{children}</div>;
}
