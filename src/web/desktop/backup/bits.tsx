// Small presentational pieces shared by the Backup page cards.
import clsx from 'clsx';
import { CircleCheck, CircleX, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import type { ShedLevel, SimSnapshot } from '../../../shared/contract';
import { formatPercent } from '../../../shared/format';
import { Num } from '../../components/ui/Num';
import { commuteFloor } from './car';
import { levelLabel } from './levels';

export type Tone = 'good' | 'warn' | 'crit' | 'info' | 'neutral';

const TONE_COLOR: Record<Tone, string> = {
  good: 'var(--color-good)',
  warn: 'var(--color-warn)',
  crit: 'var(--color-crit)',
  info: 'var(--color-primary-ink)',
  neutral: 'var(--color-ink-2)',
};

/** Status as icon + label: the icon carries the status colour, the text stays in ink. */
export function StatusLine({ icon: Icon, tone, children, className }: { icon: LucideIcon; tone: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={clsx('inline-flex items-center gap-1.5', className)}>
      <Icon size={16} strokeWidth={1.75} aria-hidden style={{ color: TONE_COLOR[tone] }} className="shrink-0" />
      <span>{children}</span>
    </span>
  );
}

/** Reaches / falls short of the goal. */
export function GoalStatus({ reached, text, className }: { reached: boolean; text: string; className?: string }) {
  return (
    <StatusLine icon={reached ? CircleCheck : CircleX} tone={reached ? 'good' : 'warn'} className={className}>
      {text}
    </StatusLine>
  );
}

/** Five pips filled up to the shedding level: how deep Lumen reaches into the house. */
export function LevelPips({ level, className }: { level: ShedLevel; className?: string }) {
  return (
    <span className={clsx('inline-flex items-center gap-[3px]', className)} aria-hidden>
      {[1, 2, 3, 4, 5].map((i) => (
        <span
          key={i}
          className="h-[9px] w-[4px] rounded-[1.5px]"
          style={{ background: i <= level ? 'var(--color-ink)' : 'var(--color-line)' }}
        />
      ))}
    </span>
  );
}

/** Level in plain words with its depth pips. */
export function LevelChip({ level, className }: { level: ShedLevel; className?: string }) {
  return (
    <span className={clsx('lumen-chip gap-2 bg-surface-sunk text-ink', className)}>
      <LevelPips level={level} />
      {levelLabel(level)}
    </span>
  );
}

/** Number with its unit at 80 % instead of 60 %, for table cells and running text where 60 % is too small to read. */
export function SmallNum({ value, className }: { value: string; className?: string }) {
  return <Num value={value} className={className} unitClassName="text-[0.8em]!" />;
}

/** Under the "Never below" slider: what the floor keeps for tomorrow's drive, and — when the commute guard has
 *  lifted the floor above the owner's slider setting — an amber line saying so (INT-C item 3). Shared by the
 *  desktop Backup card, the phone Backup tab (same card) and the EV drawer. */
export function CommuteLine({ snap, cap_kWh, kWhPerKm, className }: { snap: SimSnapshot; cap_kWh: number; kWhPerKm: number; className?: string }) {
  const c = commuteFloor(snap, cap_kWh, kWhPerKm);
  return (
    <div className={className}>
      <p className="text-caption text-ink-2">
        Keeps ≈ <span className="num font-mono text-ink">{c.km}</span> km
        {c.tripKm !== null && (
          <>
            {' '}
            · tomorrow's drive <span className="num font-mono text-ink">{c.tripKm}</span> km
          </>
        )}
      </p>
      {c.guarded && (
        <p className="mt-0.5 text-caption font-medium" style={{ color: 'var(--color-warn)' }}>
          Lumen keeps {formatPercent(c.effectivePct)} for tomorrow's drive
        </p>
      )}
    </div>
  );
}
