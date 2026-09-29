// "If the grid fails now": three autonomy levels on one honest linear scale, with the goal (solar / grid back) marked.
import clsx from 'clsx';
import { ArrowRight, Check, X } from 'lucide-react';
import { Link } from 'wouter';
import type { SimSnapshot } from '../../../shared/contract';
import { Card } from '../../components/ui/Card';
import { Num } from '../../components/ui/Num';
import { goalMarker } from '../backup/goals';
import { SUN_NOTE, autonomyScale, autonomyText, hoursUntil, sunKeepsGoing } from '../lib/autonomyScale';

interface Level {
  key: string;
  label: string;
  hours: number;
  reaches: boolean;
  fill: string;
  extra?: { from: number; fill: string };
}

const ROW = 'grid grid-cols-[112px_minmax(0,1fr)_64px] items-center gap-x-3';

const UNTIL: Record<SimSnapshot['autonomy']['goal'], string> = { sunrise: 'solar takes over', restore: 'the grid is back', max: '' };

function heroNote(a: SimSnapshot['autonomy']): string {
  if (sunKeepsGoing(a.shed_h, a.reaches[1], a.goal)) return SUN_NOTE;
  if (a.goal === 'max' || a.goal_ms === null) return 'as long as possible';
  return a.reaches[1] ? `lasts until ${UNTIL[a.goal]} ✓` : `runs out before ${UNTIL[a.goal]}`;
}

export function AutonomyCard({ snap, applianceName }: { snap: SimSnapshot; applianceName: (id: string) => string }) {
  const a = snap.autonomy;
  const island = !snap.grid.up;
  const goalH = a.goal === 'max' ? null : hoursUntil(a.goal_ms, snap.ts_ms);
  const scale = autonomyScale([a.asIs_h, a.shed_h, a.shedEv_h], goalH);
  const marker = goalMarker(a.goal, a.goal_ms, a.computed_ms, snap.utcOffset_min);
  const levels: Level[] = [
    { key: 'asis', label: 'As it is', hours: a.asIs_h, reaches: a.reaches[0], fill: 'color-mix(in srgb, var(--color-battery) 45%, transparent)' },
    { key: 'shed', label: 'Smart shedding', hours: a.shed_h, reaches: a.reaches[1], fill: 'var(--color-battery)' },
    {
      key: 'ev', label: '+ car as battery', hours: a.shedEv_h, reaches: a.reaches[2], fill: 'var(--color-battery)',
      extra: { from: a.shed_h, fill: 'var(--color-ev)' },
    },
  ];
  const shed = a.shedIds.map(applianceName);
  const goalPct = goalH !== null ? scale.fraction(goalH) * 100 : null;
  return (
    <Card
      eyebrow={island ? 'Running on backup' : 'If the grid fails now'}
      title={undefined}
      data-testid="autonomy-card"
      action={
        <Link href="/backup" className="inline-flex items-center gap-1 text-caption font-medium text-[var(--color-primary-ink)] hover:underline">
          Backup <ArrowRight size={13} aria-hidden />
        </Link>
      }
    >
      <div className="flex items-end justify-between gap-3">
        <Num value={autonomyText(a.shed_h, a.reaches[1])} className="text-[50px] leading-none font-medium tracking-[-0.03em]" data-testid="autonomy-hero" />
        <span className="mb-1 max-w-[200px] text-right text-caption leading-snug text-ink-2">
          with smart shedding
          <br />
          <span className={a.reaches[1] ? 'text-ink' : undefined}>{heroNote(a)}</span>
        </span>
      </div>
      {marker && goalPct !== null && (
        <div className={clsx(ROW, 'mt-4')} aria-hidden>
          <span />
          <div className="relative h-[18px]">
            <span
              className="absolute -translate-x-1/2 rounded-md bg-ink px-1.5 py-px text-[10.5px] font-medium whitespace-nowrap text-surface"
              style={{ left: `clamp(56px, ${goalPct}%, calc(100% - 56px))` }}
            >
              {marker.name} <span className="num font-mono">{marker.at}</span>
            </span>
          </div>
          <span />
        </div>
      )}
      <ul className={clsx('space-y-2.5', marker ? 'mt-1' : 'mt-4')} aria-label="Autonomy levels">
        {levels.map((l) => {
          const w = scale.fraction(l.hours) * 100;
          const base = l.extra ? scale.fraction(l.extra.from) * 100 : w;
          return (
            <li key={l.key} className={ROW}>
              <div className="flex min-w-0 items-center gap-1.5 text-caption">
                {l.reaches ? <Check size={13} strokeWidth={2.2} className="shrink-0 text-good" aria-label="reaches the goal" /> : <X size={13} strokeWidth={2.2} className="shrink-0 text-ink-2" aria-label="falls short of the goal" />}
                <span className="truncate text-ink-2">{l.label}</span>
              </div>
              <div className="relative h-[22px]">
                <div className="absolute inset-y-[5px] left-0 right-0 rounded-full bg-surface-sunk" />
                <div className="absolute inset-y-[5px] left-0 rounded-full" style={{ width: `${base}%`, background: l.fill, transition: 'width 600ms var(--ease-out-expo)' }} />
                {l.extra && (
                  <div
                    className="absolute inset-y-[5px] rounded-r-full"
                    style={{ left: `calc(${base}% + 2px)`, width: `max(0px, calc(${w - base}% - 2px))`, background: l.extra.fill, transition: 'width 600ms var(--ease-out-expo)' }}
                  />
                )}
                {goalPct !== null && <span className="absolute inset-y-0 w-px bg-ink" style={{ left: `${goalPct}%`, opacity: 0.55 }} aria-hidden />}
              </div>
              <span className="num text-right font-mono text-caption font-medium whitespace-nowrap">{autonomyText(l.hours, l.reaches)}</span>
            </li>
          );
        })}
      </ul>
      <div className={clsx(ROW, 'mt-2 text-[11px] text-ink-2')} aria-hidden>
        <span />
        <div className="relative h-4 font-mono">
          {scale.ticks.map((t, i) => (
            <span
              key={t}
              className="absolute"
              style={{ left: `${scale.fraction(t) * 100}%`, transform: i === 0 ? 'none' : i === scale.ticks.length - 1 ? 'translateX(-100%)' : 'translateX(-50%)' }}
            >
              {t}h
            </span>
          ))}
        </div>
        <span />
      </div>
      {shed.length > 0 && (
        <p className="mt-3 border-t border-line pt-3 text-caption text-ink-2">
          To stretch the battery Lumen would pause <span className="text-ink">{shed.join(', ')}</span>.
        </p>
      )}
    </Card>
  );
}
