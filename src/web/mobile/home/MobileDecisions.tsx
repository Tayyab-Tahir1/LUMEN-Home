// "What Lumen did", phone-native: compact rows with an icon, the title and a relative time; tap a row for why.
import clsx from 'clsx';
import { ChevronDown } from 'lucide-react';
import { useState, type ComponentType } from 'react';
import type { Currency, Decision } from '../../../shared/contract';
import { formatMoney } from '../../../shared/format';
import { relativeTime } from '../../desktop/lib/relativeTime';
import { MCard } from '../cards/MCard';
import { IconBolt, IconInfo, IconSparkle, type DuoIconProps } from '../icons';

const SEVERITY: Record<Decision['severity'], { Icon: ComponentType<DuoIconProps>; color: string; label: string }> = {
  info: { Icon: IconInfo, color: 'var(--color-info)', label: 'Note' },
  action: { Icon: IconSparkle, color: 'var(--color-copper)', label: 'Lumen acted' },
  alert: { Icon: IconBolt, color: 'var(--color-crit)', label: 'Alert' },
};

function Row({ d, now, offset, currency }: { d: Decision; now: number; offset: number; currency: Currency }) {
  const [open, setOpen] = useState(false);
  const s = SEVERITY[d.severity];
  const id = `m-why-${d.id}`;
  return (
    <li className="border-t border-line/70 first:border-t-0">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((v) => !v)}
        className="m-decision"
        data-testid="decision"
      >
        <span className="m-icon-tile m-icon-tile-sm" style={{ background: `color-mix(in srgb, ${s.color} 14%, transparent)` }}>
          <s.Icon size={18} color={s.color} title={s.label} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 block text-[15px] leading-snug font-medium">{d.title}</span>
          <span className="mt-0.5 block text-[12.5px] text-ink-2">{relativeTime(d.ts_ms, now, offset)}</span>
        </span>
        {d.impact !== null && d.impact > 0.004 && (
          <span className="num shrink-0 font-mono text-[14px] font-semibold text-[var(--color-copper)]">{formatMoney(d.impact, currency, { signed: true })}</span>
        )}
        <ChevronDown size={16} strokeWidth={2} className={clsx('shrink-0 text-ink-2 transition-transform', open && 'rotate-180')} aria-hidden />
      </button>
      {open && (
        <p id={id} className="pb-3 pl-[52px] text-[13px] leading-relaxed text-ink-2">
          {d.text}
        </p>
      )}
    </li>
  );
}

export interface MobileDecisionsProps {
  decisions: readonly Decision[];
  now: number;
  offset: number;
  currency: Currency;
}

export function MobileDecisions({ decisions, now, offset, currency }: MobileDecisionsProps) {
  return (
    <MCard eyebrow="What Lumen did" icon={<IconSparkle size={22} color="var(--color-copper)" />} accent="var(--color-copper)" data-testid="decision-feed">
      {decisions.length === 0 ? (
        <p className="mt-3 text-[14px] text-ink-2">Nothing to report yet. Lumen explains every action it takes here.</p>
      ) : (
        <ul className="mt-2">
          {decisions.map((d) => (
            <Row key={d.id} d={d} now={now} offset={offset} currency={currency} />
          ))}
        </ul>
      )}
    </MCard>
  );
}
