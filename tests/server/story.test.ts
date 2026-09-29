import { beforeEach, describe, expect, it } from 'vitest';
import type { Command, StoryId, StoryStatus } from '../../src/shared/contract';
import { createStoryRunner, IDLE_STORY, type StoryHost } from '../../src/server/story';
import type { ApplyResult } from '../../src/sim/types';

function fakeHost(): StoryHost & { applied: Command[]; published: StoryStatus[] } {
  const applied: Command[] = [];
  const published: StoryStatus[] = [];
  return {
    applied,
    published,
    apply(cmd: Command): ApplyResult {
      applied.push(cmd);
      return { ok: true };
    },
    publish(status: StoryStatus): void {
      published.push(status);
    },
  };
}

describe('createStoryRunner', () => {
  let host: ReturnType<typeof fakeHost>;

  beforeEach(() => {
    host = fakeHost();
  });

  it('rejects an unknown story id', () => {
    const runner = createStoryRunner(host);
    const res = runner.start('not_a_story' as unknown as StoryId);
    expect(res).toMatchObject({ ok: false, code: 'invalid' });
    expect(host.published).toHaveLength(0);
  });

  it('fires the first step immediately on start', () => {
    const runner = createStoryRunner(host);
    const res = runner.start('tallinn_winter_blackout');
    expect(res).toEqual({ ok: true });
    expect(host.applied).toEqual([{ type: 'setCity', city: 'tallinn' }]);
    expect(host.published).toHaveLength(1);
    expect(host.published[0]).toMatchObject({ story: 'tallinn_winter_blackout', step: 1 });
    expect(host.published[0]!.total).toBeGreaterThan(1);
    expect(runner.status()).toEqual(host.published[0]);
  });

  it('paces later steps by accumulated wall-clock ms, not before their time', () => {
    const runner = createStoryRunner(host);
    runner.start('tallinn_winter_blackout');
    host.applied.length = 0;
    host.published.length = 0;

    // Step 2 fires at afterWall_ms = 1000; ticking to 900ms total should not fire it yet.
    runner.onTick(900);
    expect(host.applied).toHaveLength(0);
    expect(host.published).toHaveLength(0);

    // Crossing 1000ms fires step 2 (setDayType winter).
    runner.onTick(200);
    expect(host.applied).toEqual([{ type: 'setDayType', dayType: 'winter' }]);
    expect(host.published).toHaveLength(1);
    expect(host.published[0]).toMatchObject({ step: 2 });
  });

  it('fires multiple due steps within one tick, in order', () => {
    const runner = createStoryRunner(host);
    runner.start('lviv_scheduled_outages');
    host.applied.length = 0;
    host.published.length = 0;

    // Steps 2, 3, 4, 5 (Lviv) fire at 1s/2s/3s/4s — a single big tick should fire all of them in order.
    runner.onTick(5000);
    expect(host.applied.map((c) => c.type)).toEqual(['setDayType', 'setWeather', 'setSpeed', 'jumpTo']);
    expect(host.published.map((s) => s.step)).toEqual([2, 3, 4, 5]);
  });

  it('stops advancing once every step has fired', () => {
    const runner = createStoryRunner(host);
    runner.start('valencia_summer_arbitrage');
    const total = runner.status().total;
    runner.onTick(10 * 60_000); // far beyond the whole script
    const publishedAfterFull = host.published.length;
    expect(runner.status().step).toBe(total);
    runner.onTick(60_000);
    expect(host.published).toHaveLength(publishedAfterFull); // no further steps to fire
  });

  it('start(null) publishes the idle status and resets state', () => {
    const runner = createStoryRunner(host);
    runner.start('tallinn_winter_blackout');
    host.published.length = 0;
    const res = runner.start(null);
    expect(res).toEqual({ ok: true });
    expect(host.published).toEqual([IDLE_STORY]);
    expect(runner.status()).toEqual(IDLE_STORY);
    // A tick after stopping must not fire anything from the old story.
    host.applied.length = 0;
    runner.onTick(999_999);
    expect(host.applied).toHaveLength(0);
  });

  it('stop() publishes the idle status and resets state (C1)', () => {
    const runner = createStoryRunner(host);
    runner.start('lviv_scheduled_outages');
    host.published.length = 0;
    runner.stop();
    // Before the fix, `stop()` reset silently and every connected screen kept showing the last step it had
    // seen (e.g. "Step 8/12") until it happened to reconnect.
    expect(host.published).toEqual([IDLE_STORY]);
    expect(runner.status()).toEqual(IDLE_STORY);
  });

  it('a fresh runner starts idle', () => {
    const runner = createStoryRunner(host);
    expect(runner.status()).toEqual(IDLE_STORY);
  });

  // S2 (engine review): the Lviv story used to issue its own `startOutage`/`restoreGrid` for the queue windows,
  // which the engine rejects once the 09:00 window has already auto-started ("the grid is already down") — the
  // city's winterQueue windows start and stop themselves, so the story must only narrate around them.
  it('lviv_scheduled_outages never issues its own startOutage/restoreGrid — the queue windows are automatic', () => {
    const runner = createStoryRunner(host);
    runner.start('lviv_scheduled_outages');
    runner.onTick(10 * 60_000); // far beyond the whole script
    const types = host.applied.map((c) => c.type);
    expect(types).not.toContain('startOutage');
    expect(types).not.toContain('restoreGrid');
  });

  // S3 (engine review): the old caption claimed the battery was "topped up from the morning sun" while the
  // weather override was snow on the panels (PV ~0) — contradictory. The step must not make that claim.
  it('tallinn_winter_blackout does not claim solar charging while snow is on the panels', () => {
    const runner = createStoryRunner(host);
    runner.start('tallinn_winter_blackout');
    runner.onTick(10 * 60_000);
    const captions = host.published.map((s) => s.caption);
    for (const caption of captions) expect(caption.toLowerCase()).not.toContain('morning sun');
  });

  // S1 (engine review): weekday noon is PVPC period P1 (peak), not the P3 valley — the old caption claimed
  // "cheap PVPC valley price" at 12:00, which the tariff contradicts.
  it('valencia_summer_arbitrage does not claim a cheap valley price at midday', () => {
    const runner = createStoryRunner(host);
    runner.start('valencia_summer_arbitrage');
    runner.onTick(10 * 60_000);
    const captions = host.published.map((s) => s.caption);
    for (const caption of captions) expect(caption.toLowerCase()).not.toContain('valley price');
  });

  // Integration review: the 08:00 step claimed Lumen "already shaped the battery around the window" while the
  // battery only sits at Lviv's ordinary 40 % backup reserve (41 % in practice) — nothing was shaped for this
  // window specifically. The caption must say only what is true: the reserve is already there, and the house
  // rides through the queue window on it.
  it('lviv_scheduled_outages 08:00 step only claims the battery already holds its reserve, not that Lumen shaped it for the window', () => {
    const runner = createStoryRunner(host);
    runner.start('lviv_scheduled_outages');
    runner.onTick(10 * 60_000);
    const captions = host.published.map((s) => s.caption);
    for (const caption of captions) expect(caption.toLowerCase()).not.toContain('shaped the battery');
    expect(captions).toContain('The battery already holds its 40% backup reserve — the house will ride through the window on it.');
  });

  // INT-C: the engine now powers the island from the car first (flows.ts item 4) and holds the battery near its
  // storm-guard charge — a Monday-evening outage never once discharges the battery in a live replay. The old
  // caption claimed Lumen was shedding loads "to stretch the battery", which is no longer what the screens show.
  it('tallinn_winter_blackout does not claim the battery is being stretched — the car covers the load first and the battery barely moves', () => {
    const runner = createStoryRunner(host);
    runner.start('tallinn_winter_blackout');
    runner.onTick(10 * 60_000);
    const captions = host.published.map((s) => s.caption);
    for (const caption of captions) expect(caption.toLowerCase()).not.toContain('stretch the battery');
  });

  // INT-C: the island forecast now follows the car's weekday routine (evsched.ts `islandRoute`), so by the time
  // this step fires the car already returned home on its own schedule and has been on V2H since — the `setEv`
  // command here no longer represents an arrival (`applyEv` only treats `plugged: true` as a new arrival when the
  // car was NOT already plugged). The old caption claimed the EV "plugs in as a second battery", describing an
  // event that does not happen.
  it('tallinn_winter_blackout does not claim the EV "plugs in" mid-outage — it already returned home on its routine before the outage started', () => {
    const runner = createStoryRunner(host);
    runner.start('tallinn_winter_blackout');
    runner.onTick(10 * 60_000);
    const captions = host.published.map((s) => s.caption);
    for (const caption of captions) expect(caption.toLowerCase()).not.toContain('plugs in');
    expect(captions.some((c) => c.toLowerCase().includes('already') && c.toLowerCase().includes('home'))).toBe(true);
  });
});
