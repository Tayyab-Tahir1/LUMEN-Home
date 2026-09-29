// "What Lumen did": every automated decision with what, why (expandable) and what it gains.
import clsx from 'clsx';
import { ChevronDown, Info, Sparkles, TriangleAlert, type LucideIcon } from 'lucide-react';
import { useState } from 'react';
import type { Currency, Decision } from '../../../shared/contract';
import { formatMoney } from '../../../shared/format';
import { Card } from '../../components/ui/Card';
import { relativeTime } from '../lib/relativeTime';

const SEVERITY: Record<Decision['severity'], { Icon: LucideIcon; color: string; label: string }> = {
  info: { Icon: Info, color: 'var(--color-info)', label: 'Note' },
  action: { Icon: Sparkles, color: 'var(--color-copper)', label: 'Lumen acted' },
  alert: { Icon: TriangleAlert, color: 'var(--color-crit)', label: 'Alert' },
};

function Item({ d, now, offset, currency }: { d: Decision; now: number; offset: number; currency: Currency }) {
  const [open, setOpen] = useState(false);
  const s = SEVERITY[d.severity];
  const id = `why-${d.id}`;
  return (
    <li className="border-t border-line first:border-t-0">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-start gap-3 py-2.5 text-left"
        data-testid="decision"
      >
        <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full" style={{ background: `color-mix(in srgb, ${s.color} 16%, transparent)`, color: s.color }}>
          <s.Icon size={13} strokeWidth={2} aria-label={s.label} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-small leading-snug font-medium">{d.title}</span>
          <span className="block text-[11.5px] text-ink-2">{relativeTime(d.ts_ms, now, offset)}</span>
        </span>
        {d.impact !== null && d.impact > 0.004 && (
          <span className="num mt-0.5 font-mono text-small font-medium text-[var(--color-copper)]">{formatMoney(d.impact, currency, { signed: true })}</span>
        )}
        <ChevronDown size={16} strokeWidth={1.75} className={clsx('mt-1 shrink-0 text-ink-2 transition-transform', open && 'rotate-180')} aria-hidden />
      </button>
      {open && (
        <p id={id} className="-mt-1 pb-3 pl-9 text-caption leading-relaxed text-ink-2">
          {d.text}
        </p>
      )}
    </li>
  );
}

export function DecisionFeed({ decisions, now, offset, currency, className }: { decisions: readonly Decision[]; now: number; offset: number; currency: Currency; className?: string }) {
  return (
    <Card eyebrow="What Lumen did" className={clsx('flex min-h-0 flex-col', className)} bodyClassName="lumen-scroll min-h-0 flex-1 overflow-y-auto !pt-1" data-testid="decision-feed">
      {decisions.length === 0 ? (
        <p className="py-4 text-small text-ink-2">Nothing to report yet. Lumen explains every action it takes here.</p>
      ) : (
        <ul>
          {decisions.slice(0, 20).map((d) => (
            <Item key={d.id} d={d} now={now} offset={offset} currency={currency} />
          ))}
        </ul>
      )}
    </Card>
  );
}
