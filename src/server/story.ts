// Story mode: three scripted scenario sequences the operator console can start with one click.
// Steps run through the same command path as the console (`host.apply`, role 'console'), paced by real
// wall-clock ms (not sim time) so a story takes roughly the same few minutes at any simulation speed.
import type { Command, StoryId, StoryStatus } from '../shared/contract';
import type { ApplyResult } from '../sim/types';

export interface StoryHost {
  /** Runs a command through the same path as the operator console (role 'console'). */
  apply(cmd: Command): ApplyResult;
  /** Broadcasts `{ t: 'story', status }` to every client. */
  publish(status: StoryStatus): void;
}

export interface StoryRunner {
  /** Start a story, or stop the current one with `null`. */
  start(story: StoryId | null): ApplyResult;
  /** Called by the hub every wall tick (≈250 ms). */
  onTick(dtWall_ms: number): void;
  status(): StoryStatus;
  /** Stop (reset, shutdown) and publish the idle status so every connected screen drops the stale caption. */
  stop(): void;
}

export const IDLE_STORY: StoryStatus = { story: null, step: 0, total: 0, caption: '' };

interface Step {
  /** Wall-clock ms from story start at which this step fires. */
  afterWall_ms: number;
  cmd?: Command;
  caption: string;
}

const SEC = 1000;

const TALLINN_WINTER_BLACKOUT: Step[] = [
  { afterWall_ms: 0, cmd: { type: 'setCity', city: 'tallinn' }, caption: 'Tallinn, a winter afternoon.' },
  { afterWall_ms: 1 * SEC, cmd: { type: 'setDayType', dayType: 'winter' }, caption: 'Short days, the panels carrying snow.' },
  { afterWall_ms: 2 * SEC, cmd: { type: 'setWeather', weather: 'snow' }, caption: 'Weather set to snow on panels.' },
  { afterWall_ms: 3 * SEC, cmd: { type: 'setSpeed', speed: 300 }, caption: 'Fast-forwarding the afternoon.' },
  {
    afterWall_ms: 4 * SEC,
    cmd: { type: 'jumpTo', localHour: 15 },
    caption: '15:00 — snow keeps the panels quiet; Lumen already topped the battery up from the cheap night hours instead.',
  },
  {
    afterWall_ms: 10 * SEC,
    cmd: { type: 'stormWarning', etaH: 1, outageH: null },
    caption: 'Storm warning: strong winds in 1 h. Storm Guard is filling the battery and the car.',
  },
  { afterWall_ms: 25 * SEC, caption: 'Storm Guard tops up the battery and the car before the wind hits.' },
  {
    afterWall_ms: 45 * SEC,
    cmd: { type: 'startOutage', durationH: null, at: 'now', cause: 'storm' },
    caption: 'Grid is down. The house switches to island mode.',
  },
  {
    afterWall_ms: 55 * SEC,
    caption: 'Lumen leaves every load on — no shedding needed; the car, already home, carries the house while the battery barely moves.',
  },
  {
    afterWall_ms: 80 * SEC,
    cmd: { type: 'setEv', plugged: true, arriveSoc_pct: 60, v2hEnabled: true, v2hFloor_pct: 30 },
    caption: 'The car’s been carrying the house since it got home this afternoon, comfortably above its 30% V2H floor.',
  },
  { afterWall_ms: 95 * SEC, caption: 'With the car in reserve, the house can outlast the storm by days, not hours.' },
  { afterWall_ms: 130 * SEC, cmd: { type: 'restoreGrid' }, caption: 'Grid restored. Everything comes back online.' },
];

const VALENCIA_SUMMER_ARBITRAGE: Step[] = [
  { afterWall_ms: 0, cmd: { type: 'setCity', city: 'valencia' }, caption: 'Valencia, midsummer.' },
  { afterWall_ms: 1 * SEC, cmd: { type: 'setDayType', dayType: 'summer' }, caption: 'Long, clear, hot days.' },
  { afterWall_ms: 2 * SEC, cmd: { type: 'setWeather', weather: 'clear' }, caption: 'Clear skies, panels at full output.' },
  { afterWall_ms: 3 * SEC, cmd: { type: 'setSpeed', speed: 300 }, caption: 'Fast-forwarding the day.' },
  {
    afterWall_ms: 4 * SEC,
    cmd: { type: 'jumpTo', localHour: 12 },
    caption: '12:00 — peak price on the grid, but the roof is doing the work: solar covers the house and charges the battery from the surplus.',
  },
  {
    afterWall_ms: 10 * SEC,
    cmd: { type: 'setStrategy', strategy: 'smart' },
    caption: "Lumen's optimiser leaves the car charging for the cheap valley hours overnight, well clear of this peak.",
  },
  { afterWall_ms: 30 * SEC, cmd: { type: 'jumpTo', localHour: 18 }, caption: '18:00 — the PVPC peak period begins.' },
  {
    afterWall_ms: 40 * SEC,
    cmd: { type: 'priceSpike', mult: 2, startsInH: 0, durationH: 2 },
    caption: 'Grid price spikes — the battery covers the evening peak instead of importing.',
  },
  { afterWall_ms: 70 * SEC, caption: "Same sun, same battery — smart timing beats the grid's peak price." },
];

// Lviv's winter queue windows (09:00–13:00 and 19:00–23:00, `cities.ts` winterQueue) are known to the engine a
// day ahead (`refreshQueue`) and start/stop themselves every substep (`step.ts` `scheduled()`) once the city and
// day type are set — the story only needs to put the clock near each window and narrate; issuing its own
// `startOutage` here would be rejected ("the grid is already down") whenever the jump lands inside a window that
// has already auto-started, which is what the queue is for.
const LVIV_SCHEDULED_OUTAGES: Step[] = [
  { afterWall_ms: 0, cmd: { type: 'setCity', city: 'lviv' }, caption: 'Lviv, a winter weekday.' },
  { afterWall_ms: 1 * SEC, cmd: { type: 'setDayType', dayType: 'winter' }, caption: 'Cold, grey, short days.' },
  { afterWall_ms: 2 * SEC, cmd: { type: 'setWeather', weather: 'overcast' }, caption: 'Overcast — the panels are quiet.' },
  { afterWall_ms: 3 * SEC, cmd: { type: 'setSpeed', speed: 300 }, caption: 'Fast-forwarding the morning.' },
  {
    afterWall_ms: 4 * SEC,
    cmd: { type: 'jumpTo', localHour: 8 },
    caption: "08:00 — the grid operator's queue for today: power off 09:00–13:00, announced yesterday.",
  },
  { afterWall_ms: 10 * SEC, caption: 'The battery already holds its 40% backup reserve — the house will ride through the window on it.' },
  { afterWall_ms: 20 * SEC, caption: '09:00 — queue 3.2 begins on schedule. The house rides it out on stored energy.' },
  { afterWall_ms: 70 * SEC, caption: '13:00 — queue 3.2 restored on schedule. Everything comes back online.' },
  {
    afterWall_ms: 90 * SEC,
    cmd: { type: 'jumpTo', localHour: 19 },
    caption: '19:00 — the evening window: queue 3.4, four more hours off.',
  },
  { afterWall_ms: 115 * SEC, caption: 'No arbitrage tonight — the spread never beats the cost of cycling the battery, and Lumen says so.' },
  { afterWall_ms: 150 * SEC, caption: '23:00 — queue 3.4 restored. Grid back for the night.' },
];

const STORIES: Record<StoryId, Step[]> = {
  tallinn_winter_blackout: TALLINN_WINTER_BLACKOUT,
  valencia_summer_arbitrage: VALENCIA_SUMMER_ARBITRAGE,
  lviv_scheduled_outages: LVIV_SCHEDULED_OUTAGES,
};

export function createStoryRunner(host: StoryHost): StoryRunner {
  let active: StoryId | null = null;
  let steps: Step[] = [];
  let elapsed_ms = 0;
  let fired = 0;
  let current: StoryStatus = IDLE_STORY;

  function fireStep(step: Step): void {
    if (step.cmd) host.apply(step.cmd);
    fired += 1;
    current = { story: active, step: fired, total: steps.length, caption: step.caption };
    host.publish(current);
  }

  function reset(): void {
    active = null;
    steps = [];
    elapsed_ms = 0;
    fired = 0;
    current = IDLE_STORY;
  }

  return {
    start(story) {
      if (story === null) {
        reset();
        host.publish(current);
        return { ok: true };
      }
      const script = STORIES[story];
      if (!script) return { ok: false, code: 'invalid', message: 'Unknown story' };
      active = story;
      steps = script;
      elapsed_ms = 0;
      fired = 0;
      const first = steps[0];
      if (first) fireStep(first);
      return { ok: true };
    },
    onTick(dtWall_ms) {
      if (active === null || fired >= steps.length) return;
      elapsed_ms += dtWall_ms;
      for (let next = steps[fired]; next && fired < steps.length && next.afterWall_ms <= elapsed_ms; next = steps[fired]) {
        fireStep(next);
      }
    },
    status: () => current,
    // C1: a bare `reset()` used to leave every connected screen showing the last step it saw (e.g. "Step 8/12")
    // until it reconnected — the hub's reset path calls this and nothing else republished the idle status.
    stop() {
      reset();
      host.publish(current);
    },
  };
}
