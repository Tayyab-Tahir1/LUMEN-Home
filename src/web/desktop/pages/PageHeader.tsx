import type { ReactNode } from 'react';

export interface PageHeaderProps {
  title: string;
  /** One plain-language sentence under the title. */
  lede?: ReactNode;
  /** Right-aligned controls (segmented range, strategy…). */
  actions?: ReactNode;
}

export function PageHeader({ title, lede, actions }: PageHeaderProps) {
  return (
    <div className="flex flex-wrap items-end gap-4">
      <div className="min-w-0 flex-1">
        <h1 className="text-h1 font-semibold tracking-[-0.015em]">{title}</h1>
        {lede && <p className="mt-1 max-w-[70ch] text-body text-ink-2">{lede}</p>}
      </div>
      {actions && <div className="flex items-center gap-3">{actions}</div>}
    </div>
  );
}
