// Compact bar: the Cell mark (core colour = home state) and the live clock on the left, the tab title in the
// middle once the large title has scrolled under it, and the grid state pill on the right.
import clsx from 'clsx';
import type { ReactNode } from 'react';
import type { SimSnapshot } from '../../shared/contract';
import { localClock } from '../../shared/format';
import { LumenMark } from '../app/brand/LumenMark';
import { StateBadge } from '../app/brand/StateBadge';
import type { HomeState } from '../app/homeState';
import { shellSky } from './shell/shellSky';

export interface StatusHeaderProps {
  snap: SimSnapshot;
  state: HomeState;
  title: string;
  compact: boolean;
}

export function StatusHeader({ snap, state, title, compact }: StatusHeaderProps) {
  const island = state === 'island';
  // The mark sits on the real sky (an outage keeps the daylight), so it takes that sky's legible ink.
  const ink = shellSky(snap).ink;
  return (
    <header className={clsx('mobile-status shrink-0', compact && 'is-compact')} data-testid="compact-bar" data-compact={compact}>
      <div className="flex min-w-0 items-center gap-2">
        <LumenMark size={26} ink={compact ? 'var(--color-ink)' : ink} state={state} title="Lumen Home" />
        <time data-testid="live-clock" className="num font-mono text-[15px] font-semibold tracking-tight">
          {localClock(snap.ts_ms, snap.utcOffset_min)}
        </time>
      </div>
      <div className="mobile-status-title" aria-hidden={!compact}>
        {title}
      </div>
      <StateBadge state={state} className={clsx('justify-self-end shrink-0', island && 'lumen-breathe')} />
    </header>
  );
}

/** The tab's large title and a one-line subtitle, at the top of the scrolling page; `aside` sits to the right. */
export function LargeTitle({ title, subtitle, aside }: { title: string; subtitle: string; aside?: ReactNode }) {
  return (
    <div className="m-large-title flex items-end justify-between gap-3" data-testid="large-title">
      <div className="min-w-0">
        <h1>{title}</h1>
        <p className="truncate">{subtitle}</p>
      </div>
      {aside}
    </div>
  );
}
