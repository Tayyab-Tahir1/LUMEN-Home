// The hero's notice: opens with the full message when something happens, then folds into a small pill that a click
// (or Enter / Space) opens again. The card sits in a slot that keeps its full size even while folded, so the house
// layout (useHouseTop) always keeps the badges clear of it and nothing moves when it folds.
import clsx from 'clsx';
import { BookOpen, CloudLightning, PlugZap, Sparkles, TrendingUp, Zap, type LucideIcon } from 'lucide-react';
import { createElement, useEffect, useState } from 'react';
import type { Decision, SimSnapshot } from '../../../shared/contract';
import { LumenMark } from '../../app/brand/LumenMark';
import { useLive } from '../../app/store';
import { weatherOf } from '../lib/weatherLabel';
import type { BaseKind, NoticeKind } from './noticeContent';
import { useHeroNotice } from './useHeroNotice';

const PILL: Record<BaseKind, { label: string; Icon: LucideIcon | null }> = {
  island: { label: 'Island mode', Icon: Zap },
  storm: { label: 'Storm Guard', Icon: CloudLightning },
  decision: { label: 'Right now', Icon: Sparkles },
  normal: { label: 'Right now', Icon: null },
};

function eyebrowIcon(kind: NoticeKind, snap: SimSnapshot): LucideIcon | null {
  if (kind === 'weather') return weatherOf(snap).Icon;
  const icons: Partial<Record<NoticeKind, LucideIcon>> = { island: Zap, storm: CloudLightning, decision: Sparkles, restored: PlugZap, price: TrendingUp, story: BookOpen };
  return icons[kind] ?? null;
}

/** `?notice-hold` keeps the notice open (stills for the video); inert otherwise. */
function useHoldFlag(): boolean {
  const [hold] = useState(() => typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('notice-hold'));
  return hold;
}

export function HeroNotice({ snap, decisions }: { snap: SimSnapshot; decisions: readonly Decision[] }) {
  const story = useLive((s) => s.story);
  const n = useHeroNotice(snap, decisions, story, useHoldFlag());
  const { expanded, collapse } = n;
  useEffect(() => {
    if (!expanded) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') collapse();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [expanded, collapse]);

  const island = n.base.kind === 'island';
  const pill = PILL[n.base.kind];
  const Eyebrow = eyebrowIcon(n.shown.kind, snap);
  const onIslandCard = n.shown.kind === 'island';
  return (
    <div className="hero-notice absolute top-4 left-4 z-10" data-testid="hero-notice" data-state={expanded ? 'expanded' : 'collapsed'} data-kind={n.shown.kind}>
      <div className="sr-only" aria-live="polite" data-testid="hero-notice-live">{n.announce}</div>
      <button
        type="button"
        className={clsx('hero-notice-pill text-caption', island && 'hero-notice-pill-island')}
        aria-expanded={expanded}
        aria-label={`${n.shown.eyebrow}: ${n.shown.text}`}
        onClick={n.toggle}
        data-testid="hero-notice-pill"
      >
        {pill.Icon ? createElement(pill.Icon, { size: 17, strokeWidth: 2, 'aria-hidden': true }) : <LumenMark size={18} ink="#1D1A17" state="normal" />}
        <span>{pill.label}</span>
      </button>
      <div className="hero-notice-slot" data-hero-caption>
        <div
          className={clsx('hero-notice-card hero-caption hero-caption-block', onIslandCard && 'hero-caption-island')}
          aria-hidden={!expanded}
          onClick={collapse}
          onMouseEnter={n.pause}
          onMouseLeave={n.resume}
          data-testid="hero-notice-card"
        >
          <div className="max-w-[520px]" data-testid="hero-status">
            <div className={clsx('flex items-center gap-1.5 text-caption', onIslandCard ? 'hero-island-eyebrow font-semibold tracking-[0.06em] uppercase' : 'font-medium')}>
              {Eyebrow && createElement(Eyebrow, { size: 13, strokeWidth: 2, 'aria-hidden': true, className: clsx(!onIslandCard && n.shown.kind !== 'weather' && 'text-[var(--color-copper)]') })}
              {n.shown.eyebrow}
            </div>
            <p className="mt-0.5 text-h3 leading-snug font-semibold">{n.shown.text}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
