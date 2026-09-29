// Chart tooltip card and empty placeholder. Styling constants live in ./chartTheme.
import type { ReactNode } from 'react';
import { Swatch } from '../ui/legend';
import type { SwatchShape } from '../ui/legendData';

export interface TooltipRow {
  key: string;
  label: ReactNode;
  value: ReactNode;
  color?: string;
  shape?: SwatchShape;
}

/** Tooltip card body; use inside Recharts `content` or an absolutely positioned div for d3 charts. */
export function TooltipCard({ title, rows, footer }: { title: ReactNode; rows: readonly TooltipRow[]; footer?: ReactNode }) {
  return (
    <div className="min-w-[168px] rounded-xl border border-line bg-surface px-3 py-2 text-caption text-ink shadow-lg">
      <div className="mb-1 font-medium text-ink-2">{title}</div>
      <ul className="space-y-0.5">
        {rows.map((r) => (
          <li key={r.key} className="flex items-center gap-2">
            {r.color && <Swatch color={r.color} shape={r.shape ?? 'square'} />}
            <span className="flex-1">{r.label}</span>
            <span className="num font-mono">{r.value}</span>
          </li>
        ))}
      </ul>
      {footer && <div className="mt-1 border-t border-line pt-1 text-ink-2">{footer}</div>}
    </div>
  );
}

/** Empty chart placeholder that keeps the chart's footprint (no layout jump). */
export function ChartEmpty({ height, children }: { height: number; children: ReactNode }) {
  return (
    <div
      className="grid place-items-center rounded-xl border border-dashed border-line text-small text-ink-2"
      style={{ height }}
    >
      {children}
    </div>
  );
}
