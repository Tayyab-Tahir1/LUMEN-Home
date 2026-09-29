import clsx from 'clsx';
import { MessageCircle } from 'lucide-react';
import type { SimSlowState, SimSnapshot } from '../../shared/contract';
import { localClock, localDate } from '../../shared/format';
import { LumenMark } from '../app/brand/LumenMark';
import { StateBadge } from '../app/brand/StateBadge';
import type { HomeState } from '../app/homeState';
import type { ConnectionStatus } from '../app/store';
import { WeatherChip } from './WeatherChip';

export interface HeaderProps {
  snap: SimSnapshot;
  slow: SimSlowState;
  state: HomeState;
  connection: ConnectionStatus;
  onAsk: () => void;
}

export function Header({ snap, slow, state, connection, onAsk }: HeaderProps) {
  const island = state === 'island';
  const live = connection === 'open';
  return (
    <header className="flex h-16 shrink-0 items-center gap-5 border-b border-line px-6">
      <div className="flex min-w-0 items-center gap-3">
        <LumenMark size={30} ink="#1D1A17" state={state} title="Lumen Home" />
        <div className="leading-tight">
          <div className="text-[17px] tracking-[-0.01em]">
            <span className="font-semibold">Lumen</span> <span className="font-normal">Home</span>
          </div>
          <div className="truncate text-caption text-ink-2">
            {slow.household.family} · {slow.household.suburb}
          </div>
        </div>
      </div>
      <div className="ml-auto flex items-center gap-4">
        <WeatherChip snap={snap} />
        <div className="flex items-baseline gap-2">
          <span className="text-caption text-ink-2">{localDate(snap.ts_ms, snap.utcOffset_min)}</span>
          <time data-testid="live-clock" className="num font-mono text-[22px] font-medium tracking-tight">
            {localClock(snap.ts_ms, snap.utcOffset_min)}
          </time>
        </div>
        <StateBadge state={state} className={clsx(island && 'lumen-breathe')} />
        <span className="inline-flex items-center gap-1.5 text-caption text-ink-2" data-testid="connection" data-status={connection}>
          <span className={clsx('h-2 w-2 rounded-full', live ? 'bg-good' : 'bg-warn lumen-breathe')} aria-hidden />
          {live ? 'Live' : 'Reconnecting'}
        </span>
        <button type="button" onClick={onAsk} className="lumen-btn lumen-btn-primary" data-testid="ask-lumen">
          <MessageCircle size={17} strokeWidth={1.75} aria-hidden />
          Ask Lumen
        </button>
      </div>
    </header>
  );
}
