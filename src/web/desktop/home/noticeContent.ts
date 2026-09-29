// What the hero notice says, and which changes count as news. The base notice follows the home's state (island,
// storm, a decision, or the flow sentence); events open it for a moment and may carry a one-off message (grid back,
// a story caption, a price spike, a weather change).
import type { Decision, SimSnapshot, StoryStatus, Weather } from '../../../shared/contract';
import { localClock } from '../../../shared/format';
import { autonomyText, sunKeepsGoing } from '../lib/autonomyScale';
import { stormUnderWay } from '../lib/storm';
import { weatherOf } from '../lib/weatherLabel';
import { nowLine } from './nowLine';

export type BaseKind = 'island' | 'storm' | 'decision' | 'normal';
export type NoticeKind = BaseKind | 'restored' | 'weather' | 'price' | 'story';

export interface Notice {
  kind: NoticeKind;
  eyebrow: string;
  text: string;
  /** Identity of the message: a change of key on the base notice is news. */
  key: string;
}

export interface BaseNotice extends Notice {
  kind: BaseKind;
}

/** How long a notice stays open after an event before it folds into the pill, ms. */
export const NOTICE_OPEN_MS = 6_000;
/** Story captions stay open until the next caption, at most this long, ms. */
export const STORY_OPEN_MS = 8_000;

const GUARD: Record<'idle' | 'precharging' | 'ready', string> = {
  idle: 'Storm Guard is standing by',
  precharging: 'Storm Guard is filling the battery and the car',
  ready: 'Storm Guard: battery and car are ready',
};

/** One line, so the island card is no taller than the normal headline. */
function islandLine(snap: SimSnapshot): string {
  const a = snap.autonomy;
  if (sunKeepsGoing(a.shed_h, a.reaches[1], a.goal)) return 'On battery and solar. The sun keeps everything important on.';
  const lasts = autonomyText(a.shed_h, a.reaches[1]).replaceAll(' ', ' ');
  return `On battery and solar. Everything important is on for ${lasts}.`;
}

/** "Island mode since 12:01 · grid back at 16:01". */
function islandEyebrow(snap: SimSnapshot): string {
  const o = snap.grid.outage;
  const off = snap.utcOffset_min;
  const since = o ? ` since ${localClock(o.start_ms, off)}` : '';
  const eta = o?.restoreEta_ms;
  return `Island mode${since}${eta ? ` · grid back at ${localClock(eta, off)}` : ''}`;
}

export function baseNotice(snap: SimSnapshot, decisions: readonly Decision[]): BaseNotice {
  const off = snap.utcOffset_min;
  if (!snap.grid.up) {
    return { kind: 'island', eyebrow: islandEyebrow(snap), text: islandLine(snap), key: `island:${snap.grid.outage?.start_ms ?? 0}` };
  }
  const storm = snap.grid.storm;
  if (storm) {
    const eyebrow = stormUnderWay(storm.eta_ms, snap.ts_ms) ? 'Storm under way' : `Storm expected at ${localClock(storm.eta_ms, off)}`;
    return { kind: 'storm', eyebrow, text: `${GUARD[storm.guard]}.`, key: `storm:${storm.eta_ms}:${storm.guard}` };
  }
  const line = nowLine(snap, decisions);
  if (line.fromDecision) return { kind: 'decision', eyebrow: 'Right now', text: line.text, key: `decision:${line.text}` };
  return { kind: 'normal', eyebrow: 'Right now', text: line.text, key: 'normal' };
}

/** The facts whose change can be news. */
export interface NoticeFacts {
  baseKey: string;
  island: boolean;
  weather: Weather;
  spike: number | null;
  caption: string;
}

export function factsOf(base: BaseNotice, snap: SimSnapshot, story: StoryStatus | null): NoticeFacts {
  return { baseKey: base.key, island: !snap.grid.up, weather: snap.weather, spike: snap.grid.spike?.start_ms ?? null, caption: story?.caption ?? '' };
}

export const sameFacts = (a: NoticeFacts, b: NoticeFacts): boolean =>
  a.baseKey === b.baseKey && a.island === b.island && a.weather === b.weather && a.spike === b.spike && a.caption === b.caption;

export interface NoticeEvent {
  notice: Notice;
  openMs: number;
  /** A one-off message: shown only for this opening; reopening later shows the live base notice. */
  transient: boolean;
}

/** The news between two fact sets, most important first; null when nothing worth opening for changed. */
export function eventBetween(prev: NoticeFacts, cur: NoticeFacts, base: BaseNotice, snap: SimSnapshot, story: StoryStatus | null): NoticeEvent | null {
  const off = snap.utcOffset_min;
  if (prev.island && !cur.island) {
    return { notice: { kind: 'restored', eyebrow: 'Grid restored', text: 'The grid is back. Everything runs as normal again.', key: `restored:${snap.ts_ms}` }, openMs: NOTICE_OPEN_MS, transient: true };
  }
  if (cur.caption && cur.caption !== prev.caption && story) {
    const eyebrow = story.total > 0 ? `Story · step ${story.step} of ${story.total}` : 'Story';
    return { notice: { kind: 'story', eyebrow, text: cur.caption, key: `story:${story.step}:${cur.caption}` }, openMs: STORY_OPEN_MS, transient: true };
  }
  if (cur.baseKey !== prev.baseKey && base.kind !== 'normal') return { notice: base, openMs: NOTICE_OPEN_MS, transient: false };
  const spike = snap.grid.spike;
  if (spike && cur.spike !== prev.spike) {
    const eyebrow = `Price spike · ×${spike.mult} until ${localClock(spike.end_ms, off)}`;
    return { notice: { kind: 'price', eyebrow, text: base.text, key: `price:${spike.start_ms}` }, openMs: NOTICE_OPEN_MS, transient: true };
  }
  if (cur.weather !== prev.weather) {
    return { notice: { kind: 'weather', eyebrow: `Weather · ${weatherOf(snap).label}`, text: base.text, key: `weather:${cur.weather}:${snap.ts_ms}` }, openMs: NOTICE_OPEN_MS, transient: true };
  }
  return null;
}
