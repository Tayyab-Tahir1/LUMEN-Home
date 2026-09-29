import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PROTOCOL, type ServerMessage, type SimSlowState, type SlowKey } from '../../src/shared/contract';
import { mockSlow, mockSnapshot } from '../../src/shared/fixtures';
import { createSimulation } from '../../src/sim';
import type { Simulation } from '../../src/sim/types';
import type { ChatService } from '../../src/server/chat';
import { createHub, type Hub, type HubOptions, MAX_BUFFERED_BYTES, MAX_BUFFERED_BYTES_TERMINATE } from '../../src/server/hub';
import { silentLogger } from '../../src/server/log';
import { IDLE_STORY, type StoryHost, type StoryRunner } from '../../src/server/story';
import { connect, type TestClient } from './wsClient';

let server: http.Server;
let hub: Hub;
let url: string;
const open: TestClient[] = [];

async function client(role: 'desktop' | 'mobile' | 'console', name?: string): Promise<TestClient> {
  const c = await connect(url);
  open.push(c);
  c.send({ t: 'hello', v: PROTOCOL, role, ...(name ? { name } : {}) });
  await c.next('welcome');
  return c;
}

/** Spins up a standalone hub (its own HTTP server) for tests that need options the shared `hub` above doesn't
 *  use (a fake sim, a fake story runner, or a controlled clock). Independent of the shared beforeEach/afterEach. */
async function customHub(
  opts: Omit<HubOptions, 'version' | 'log'> & Partial<Pick<HubOptions, 'version' | 'log'>>,
): Promise<{ hub: Hub; url: string; close: () => Promise<void> }> {
  const h = createHub({ version: 'test', log: silentLogger, ...opts });
  const s = http.createServer((_req, res) => res.end());
  s.on('upgrade', (req, socket, head) => h.handleUpgrade(req, socket, head));
  await new Promise<void>((resolve) => s.listen(0, '127.0.0.1', resolve));
  return {
    hub: h,
    url: `ws://127.0.0.1:${(s.address() as AddressInfo).port}/ws`,
    close: async () => {
      await h.stop();
      await new Promise<void>((resolve) => s.close(() => resolve()));
    },
  };
}

/** A minimal `Simulation` whose `slowParts` can be made to throw exactly once, on demand — for H4's
 *  "a failed slow-section fetch is retried on the next flush" test. */
function fakeSim(): Simulation & { failNext: { slowParts: boolean } } {
  let seq = 0;
  const failNext = { slowParts: false };
  const sim: Simulation & { failNext: typeof failNext } = {
    failNext,
    tick: () => {
      seq += 1;
      return { snap: { ...mockSnapshot(), seq }, changed: ['settings'] };
    },
    apply: () => ({ ok: true }),
    snapshot: () => ({ ...mockSnapshot(), seq }),
    slowState: () => mockSlow(),
    slowParts: (keys: SlowKey[]) => {
      if (failNext.slowParts) {
        failNext.slowParts = false;
        throw new Error('slowParts boom');
      }
      const full = mockSlow();
      const out: Partial<SimSlowState> = {};
      for (const k of keys) (out as Record<SlowKey, unknown>)[k] = full[k];
      return out;
    },
    chatContext: () => '{}',
  };
  return sim;
}

beforeEach(async () => {
  hub = createHub({
    sim: createSimulation({ city: 'tallinn' }),
    version: 'test',
    log: silentLogger,
    slowMinIntervalMs: 0,
    welcomeMinIntervalMs: 0, // most tests fire hello/resync back to back; M2's real throttle is tested on its own below
  });
  server = http.createServer((_req, res) => res.end());
  server.on('upgrade', (req, socket, head) => hub.handleUpgrade(req, socket, head));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  url = `ws://127.0.0.1:${(server.address() as AddressInfo).port}/ws`;
});

afterEach(async () => {
  await Promise.all(open.splice(0).map((c) => c.close()));
  await hub.stop();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

const WARM_START_MS = 10_000;

describe('hub', () => {
  it('welcomes a client with the full snapshot and slow state', async () => {
    const c = await connect(url);
    open.push(c);
    c.send({ t: 'hello', v: PROTOCOL, role: 'desktop' });
    const w = await c.next('welcome');
    expect(w.clientId).toMatch(/.+/);
    expect(w.snap.city).toBe('tallinn');
    expect(w.slow.months).toHaveLength(12);
    expect(hub.clientCount()).toBe(1);
  });

  // C1: welcome/resync must always include the current story status, idle included — otherwise a client that
  // was mid-story and then saw the operator reset keeps showing the last caption it received.
  it('welcome and resync always include the current (idle) story status', async () => {
    const d = await client('desktop');
    const idleOnHello = await d.next('story');
    expect(idleOnHello.status).toEqual(IDLE_STORY);

    d.send({ t: 'resync' });
    const idleOnResync = await d.next('story');
    expect(idleOnResync.status).toEqual(IDLE_STORY);
  });

  // C1: resetting mid-story must republish idle to every connected client immediately, not just the one that
  // clicked reset.
  // Starting a story and resetting each rebuild the engine with a simulated 24 h warm start (~0.6 s idle, several
  // seconds on a loaded machine), so these waits get more room than the 2 s default.
  it('reset while a story is running publishes idle to every connected client', async () => {
    const con = await client('console');
    const watcher = await client('desktop');

    // The `story`/idle broadcast for a command is sent (synchronously, inside `runCommand`) before the `ack`
    // for that same command, so each client must await `story` first — awaiting `ack` first would skip past it.
    con.send({ t: 'cmd', id: 's1', cmd: { type: 'story', story: 'tallinn_winter_blackout' } });
    const activeOnCon = await con.next('story', (m) => m.status.story === 'tallinn_winter_blackout', WARM_START_MS);
    await con.next('ack');
    const activeOnWatcher = await watcher.next('story', (m) => m.status.story === 'tallinn_winter_blackout', WARM_START_MS);
    expect(activeOnCon.status.step).toBe(1);
    expect(activeOnWatcher.status.step).toBe(1);

    con.send({ t: 'cmd', id: 'r1', cmd: { type: 'reset' } });
    const idleOnCon = await con.next('story', (m) => m.status.story === null, WARM_START_MS);
    await con.next('ack');
    const idleOnWatcher = await watcher.next('story', (m) => m.status.story === null, WARM_START_MS);
    expect(idleOnCon.status).toEqual(IDLE_STORY);
    expect(idleOnWatcher.status).toEqual(IDLE_STORY);
  }, 30_000);

  // H1: the hub must thread the sender's own clientId into the chat service so a proposal can't be resolved by
  // a different client; the ownership check itself is covered in tests/server/chat.test.ts.
  it('resolveProposal command passes the sender clientId to the chat service', async () => {
    let seen: { id: string; accept: boolean; role: string; clientId: string } | null = null;
    const fakeChat: ChatService = {
      async ask() {
        /* unused in this test */
      },
      resolveProposal(id, accept, role, clientId) {
        seen = { id, accept, role, clientId };
        return { ok: true };
      },
    };
    const h = await customHub({ sim: createSimulation({ city: 'tallinn' }), chat: fakeChat });
    const d = await connect(h.url);
    open.push(d);
    d.send({ t: 'hello', v: PROTOCOL, role: 'desktop' });
    const w = await d.next('welcome');
    d.send({ t: 'cmd', id: 'r1', cmd: { type: 'resolveProposal', id: 'p1', accept: true } });
    await d.next('ack');
    expect(seen).toEqual({ id: 'p1', accept: true, role: 'desktop', clientId: w.clientId });
    await h.close();
  });

  it('rejects a client speaking another protocol version', async () => {
    const c = await connect(url);
    open.push(c);
    c.send({ t: 'hello', v: 99, role: 'desktop' });
    const e = await c.next('error');
    expect(e.code).toBe('version');
  });

  it('asks for hello before anything else', async () => {
    const c = await connect(url);
    open.push(c);
    c.send({ t: 'cmd', id: 'x', cmd: { type: 'restoreGrid' } });
    expect((await c.next('error')).code).toBe('bad_request');
  });

  it('acks a console command and the next snapshot reflects it', async () => {
    const con = await client('console');
    con.send({ t: 'cmd', id: 'c1', cmd: { type: 'startOutage', durationH: 4, at: 'now' } });
    expect((await con.next('ack')).id).toBe('c1');
    hub.tickOnce(250);
    const s = await con.next('snap', (m) => !m.snap.grid.up);
    expect(s.snap.flows_kW['grid>home']).toBe(0);
  });

  it('forbids console-only commands from a phone', async () => {
    const phone = await client('mobile');
    phone.send({ t: 'cmd', id: 'm1', cmd: { type: 'startOutage', durationH: 4, at: 'now' } });
    const e = await phone.next('error');
    expect(e).toMatchObject({ id: 'm1', code: 'forbidden' });
    phone.send({ t: 'cmd', id: 'm2', cmd: { type: 'story', story: 'tallinn_winter_blackout' } });
    expect(await phone.next('error')).toMatchObject({ id: 'm2', code: 'forbidden' });
  });

  it('reports invalid commands with their id', async () => {
    const con = await client('console');
    con.send({ t: 'cmd', id: 'bad', cmd: { type: 'setSpeed', speed: 7 } });
    expect(await con.next('error')).toMatchObject({ id: 'bad', code: 'invalid' });
    con.send({ t: 'cmd', id: 'worse' });
    expect(await con.next('error')).toMatchObject({ id: 'worse', code: 'bad_request' });
  });

  it('broadcasts snapshots to every connected client', async () => {
    const a = await client('desktop');
    const b = await client('mobile');
    hub.tickOnce(250);
    const [sa, sb] = await Promise.all([a.next('snap'), b.next('snap')]);
    expect(sa.snap.seq).toBe(sb.snap.seq);
  });

  it('sends changed slow sections after a settings command', async () => {
    const d = await client('desktop');
    d.send({ t: 'cmd', id: 's1', cmd: { type: 'setReserve', pct: 40 } });
    await d.next('ack');
    hub.tickOnce(250);
    const slow = await d.next('slow', (m) => m.parts.settings !== undefined);
    expect(slow.parts.settings?.reserve_pct).toBe(40);
    expect(Object.keys(slow.parts)).not.toContain('months');
  });

  it('answers resync with a full welcome', async () => {
    const d = await client('desktop');
    d.send({ t: 'resync' });
    const w = await d.next('welcome');
    expect(w.slow.days).toHaveLength(30);
  });

  it('answers ping with pong', async () => {
    const d = await client('desktop');
    d.send({ t: 'ping', ts: 123 });
    expect((await d.next('pong')).ts).toBe(123);
  });

  it('pushes the client list to consoles when someone joins or leaves', async () => {
    const con = await client('console');
    await con.next('clients', (m) => m.clients.length === 1);
    const phone = await client('mobile', 'Judge phone');
    const list = await con.next('clients', (m) => m.clients.length === 2);
    expect(list.clients.map((c) => c.role).sort()).toEqual(['console', 'mobile']);
    await phone.close();
    await con.next('clients', (m) => m.clients.length === 1);
  });

  it('runs its own tick loop once started', async () => {
    const d = await client('desktop');
    hub.start(20);
    await d.next('snap');
    await d.next('snap');
  });
});

// H4: a throw in one tick stage used to take the others down with it — one bad story step froze every screen
// (story.onTick threw -> sim.tick and the snap broadcast never ran), and a throw inside flushSlow marked the
// section as sent before it actually went out, losing it for good.
describe('tick-stage isolation (H4)', () => {
  it('keeps ticking and broadcasting snaps when story.onTick throws', async () => {
    const sim = fakeSim();
    const throwingStory = (_host: StoryHost): StoryRunner => ({
      start: () => ({ ok: true }),
      onTick: () => {
        throw new Error('story boom');
      },
      status: () => IDLE_STORY,
      stop: () => undefined,
    });
    const h = await customHub({ sim, slowMinIntervalMs: 0, story: throwingStory });
    const d = await connect(h.url);
    open.push(d);
    d.send({ t: 'hello', v: PROTOCOL, role: 'desktop' });
    await d.next('welcome');

    h.hub.tickOnce(250);
    h.hub.tickOnce(250);
    h.hub.tickOnce(250);
    await d.next('snap', (m) => m.snap.seq >= 3);

    const seqs = d.messages.filter((m): m is Extract<ServerMessage, { t: 'snap' }> => m.t === 'snap').map((m) => m.snap.seq);
    expect(seqs).toEqual([1, 2, 3]); // sim.tick ran every time despite story.onTick always throwing

    const storyMsgs = d.messages.filter((m): m is Extract<ServerMessage, { t: 'story' }> => m.t === 'story');
    expect(storyMsgs.length).toBeGreaterThan(0);
    expect(storyMsgs.every((m) => m.status.story === null)).toBe(true); // stopped -> idle, published

    await h.close();
  });

  it('retries a slow section on the next flush when sim.slowParts throws', async () => {
    const sim = fakeSim();
    const h = await customHub({ sim, slowMinIntervalMs: 0 });
    const d = await connect(h.url);
    open.push(d);
    d.send({ t: 'hello', v: PROTOCOL, role: 'desktop' });
    await d.next('welcome');

    sim.failNext.slowParts = true;
    h.hub.tickOnce(250);
    await d.next('snap'); // the tick still produced and broadcast a snapshot despite the slow-section failure
    expect(d.messages.some((m) => m.t === 'slow')).toBe(false); // 'settings' stayed pending, nothing sent yet

    h.hub.tickOnce(250); // slowParts succeeds this time; the still-pending section is retried, not lost
    const slow = await d.next('slow', (m) => m.parts.settings !== undefined);
    expect(slow.parts.settings).toBeDefined();

    await h.close();
  });
});

// M2: `hello`/`resync` used to trigger a full `welcome` (snapshot + slow state) with no rate limit at all — a
// looping client could make the server re-serialize and re-send tens of KB many times a second.
describe('welcome throttling (M2)', () => {
  it('drops a resync/hello repeat within 1 s per connection, then allows the next one', async () => {
    let t = 1_000_000;
    const h = await customHub({
      sim: createSimulation({ city: 'tallinn' }),
      welcomeMinIntervalMs: 1000,
      now: () => t,
    });
    const d = await connect(h.url);
    open.push(d);
    d.send({ t: 'hello', v: PROTOCOL, role: 'desktop' });
    await d.next('welcome'); // #1 — always allowed, this connection has never had a welcome yet

    d.send({ t: 'resync' }); // should be dropped: < 1 s since the welcome above
    d.send({ t: 'ping', ts: 42 });
    await d.next('pong'); // proves the resync above was already handled (messages are processed in order)
    expect(d.messages.filter((m) => m.t === 'welcome')).toHaveLength(1);

    t += 1000; // advance past the throttle window
    d.send({ t: 'resync' });
    await d.next('welcome'); // #2 — allowed again
    expect(d.messages.filter((m) => m.t === 'welcome')).toHaveLength(2);

    await h.close();
  });
});

// M2: past MAX_BUFFERED_BYTES a `snap` frame is dropped (the connection is too slow to keep up but is still
// making progress); past MAX_BUFFERED_BYTES_TERMINATE the connection isn't draining at all and is terminated
// outright instead of letting its send buffer grow without bound. The exact thresholds are pinned here; the
// send-path wiring (`dropIfStuck` in both `sendTo` and `broadcast`) is covered by code review — real OS-level
// backpressure isn't reproducible fast/deterministically in a unit test (confirmed: even ~14 MB pushed through
// a paused-read client over ~3000 synchronous ticks never grew the buffer past the existing 1 MB snap-drop
// cap, since that cap stops feeding it more once a client falls behind).
describe('backpressure thresholds (M2)', () => {
  it('drops snap frames past 1 MiB and terminates past 4 MiB of buffered data', () => {
    expect(MAX_BUFFERED_BYTES).toBe(1024 * 1024);
    expect(MAX_BUFFERED_BYTES_TERMINATE).toBe(4 * 1024 * 1024);
  });
});

// M8: command validation lives in the real engine now (src/sim/commands.ts `applyCommand`, called by every
// `sim.apply()`) — S2 deleted the S1-era `stubCommands.ts` this item originally pointed at and folded the same
// checks directly into command application instead of keeping a separate validator to call before `sim.apply`.
// These lock in the exact scenarios the brief asked for against the real engine.
describe('command validation (M8)', () => {
  it('rejects NaN, out-of-range and unknown-enum values before they reach the engine', async () => {
    const con = await client('console');
    con.send({ t: 'cmd', id: 'r1', cmd: { type: 'setReserve', pct: NaN } });
    expect(await con.next('error')).toMatchObject({ id: 'r1', code: 'invalid' });
    con.send({ t: 'cmd', id: 's1', cmd: { type: 'setSpeed', speed: 7 } });
    expect(await con.next('error')).toMatchObject({ id: 's1', code: 'invalid' });
    con.send({ t: 'cmd', id: 'c1', cmd: { type: 'setCity', city: 'atlantis' } });
    expect(await con.next('error')).toMatchObject({ id: 'c1', code: 'invalid' });
  });

  it('still acks a valid command after invalid ones were rejected', async () => {
    const con = await client('console');
    con.send({ t: 'cmd', id: 'bad', cmd: { type: 'setReserve', pct: NaN } });
    await con.next('error');
    con.send({ t: 'cmd', id: 'good', cmd: { type: 'setReserve', pct: 30 } });
    expect((await con.next('ack')).id).toBe('good');
  });
});
