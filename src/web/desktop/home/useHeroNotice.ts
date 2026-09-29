// The hero notice's open/folded state. Every event opens it; it folds by itself after `openMs` (not while hovered, and
// never with `hold`); a click toggles it and Escape folds it (HeroNotice wires those).
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Decision, SimSnapshot, StoryStatus } from '../../../shared/contract';
import { baseNotice, eventBetween, factsOf, NOTICE_OPEN_MS, sameFacts, type BaseNotice, type Notice } from './noticeContent';

export interface NoticeTimer {
  expanded: boolean;
  toggle: () => void;
  collapse: () => void;
  pause: () => void;
  resume: () => void;
}

export function useNoticeTimer(eventId: number, openMs: number, hold: boolean): NoticeTimer {
  const [expanded, setExpanded] = useState(true);
  const [seen, setSeen] = useState(eventId);
  const opening = seen !== eventId;
  if (opening) {
    setSeen(eventId);
    setExpanded(true);
  }
  // Bumped to restart the countdown (a reopen, or the pointer leaving the card).
  const [arm, setArm] = useState(0);
  const paused = useRef(false);
  useEffect(() => {
    if (!expanded || hold || paused.current) return;
    const t = setTimeout(() => setExpanded(false), openMs);
    return () => clearTimeout(t);
  }, [expanded, hold, openMs, eventId, arm]);
  const toggle = useCallback(() => {
    setExpanded((e) => !e);
    setArm((n) => n + 1);
  }, []);
  const collapse = useCallback(() => setExpanded(false), []);
  const pause = useCallback(() => {
    paused.current = true;
    setArm((n) => n + 1);
  }, []);
  const resume = useCallback(() => {
    paused.current = false;
    setArm((n) => n + 1);
  }, []);
  // In the pass that queues the reopen, report it open already (callers act on this value in the same pass).
  return { expanded: opening || expanded, toggle, collapse, pause, resume };
}

export interface HeroNoticeState extends NoticeTimer {
  /** The message on the card now. */
  shown: Notice;
  /** The home's state, which the folded pill shows. */
  base: BaseNotice;
  /** Announced once per event (aria-live). */
  announce: string;
}

interface EventState {
  id: number;
  notice: Notice;
  openMs: number;
  transient: boolean;
}

export function useHeroNotice(snap: SimSnapshot, decisions: readonly Decision[], story: StoryStatus | null, hold: boolean): HeroNoticeState {
  const base = baseNotice(snap, decisions);
  const facts = factsOf(base, snap, story);
  const [prev, setPrev] = useState(facts);
  const [event, setEvent] = useState<EventState>({ id: 0, notice: base, openMs: NOTICE_OPEN_MS, transient: false });
  // The event whose one-off message is still on the card (cleared once the card folds).
  const [fresh, setFresh] = useState(0);
  if (!sameFacts(prev, facts)) {
    setPrev(facts);
    const e = eventBetween(prev, facts, base, snap, story);
    if (e) {
      setEvent({ id: event.id + 1, ...e });
      setFresh(event.id + 1);
    }
  }
  const timer = useNoticeTimer(event.id, event.openMs, hold);
  if (!timer.expanded && fresh === event.id) setFresh(-1);
  const shown = event.transient && fresh === event.id ? event.notice : base;
  return { ...timer, shown, base, announce: `${event.notice.eyebrow}. ${event.notice.text}` };
}
