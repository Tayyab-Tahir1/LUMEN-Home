import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ServerMessage } from '../../../src/shared/contract';
import { mockSlow, mockSnapshot } from '../../../src/shared/fixtures';
import { initialLiveState, type LiveState } from '../../../src/web/app/store';
import { createLiveClient, useLiveConnection, type SocketLike } from '../../../src/web/app/ws';

class FakeSocket implements SocketLike {
  static all: FakeSocket[] = [];
  readyState = 0;
  sent: Array<Record<string, unknown>> = [];
  onopen: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(public url: string) {
    FakeSocket.all.push(this);
  }
  send(data: string): void {
    this.sent.push(JSON.parse(data) as Record<string, unknown>);
  }
  close(): void {
    this.readyState = 3;
    this.onclose?.();
  }
  open(): void {
    this.readyState = 1;
    this.onopen?.();
  }
  receive(msg: ServerMessage): void {
    this.onmessage?.({ data: JSON.stringify(msg) });
  }
  drop(): void {
    this.readyState = 3;
    this.onclose?.();
  }
}

function memoryStore() {
  let state: LiveState = { ...initialLiveState };
  return {
    getState: () => state,
    setState: (patch: Partial<LiveState>) => {
      state = { ...state, ...patch };
    },
  };
}

let clock = 0;
const setup = () => {
  const store = memoryStore();
  const client = createLiveClient({
    url: () => 'ws://test/ws',
    WebSocketImpl: FakeSocket,
    store,
    now: () => clock,
    resyncAfterMs: 2000,
  });
  return { store, client };
};
const last = (): FakeSocket => FakeSocket.all[FakeSocket.all.length - 1]!;

beforeEach(() => {
  FakeSocket.all = [];
  clock = 0;
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('live client', () => {
  it('says hello with its role once the socket opens and stores the welcome', () => {
    const { store, client } = setup();
    client.connect('console', 'Operator');
    expect(store.getState().status).toBe('connecting');
    last().open();
    expect(last().sent[0]).toEqual({ t: 'hello', v: 1, role: 'console', name: 'Operator' });
    last().receive({ t: 'welcome', clientId: 'abc', snap: mockSnapshot(), slow: mockSlow() });
    expect(store.getState()).toMatchObject({ status: 'open', clientId: 'abc' });
    expect(store.getState().snap?.city).toBe('tallinn');
  });

  it('resolves a command on ack and rejects it on an error with the same id', async () => {
    const { client } = setup();
    client.connect('console');
    last().open();
    const ok = client.sendCommand({ type: 'restoreGrid' });
    const cmd = last().sent[1] as { t: string; id: string };
    expect(cmd.t).toBe('cmd');
    last().receive({ t: 'ack', id: cmd.id });
    await expect(ok).resolves.toBeUndefined();

    const bad = client.sendCommand({ type: 'setReserve', pct: 400 });
    const id = (last().sent[2] as { id: string }).id;
    last().receive({ t: 'error', id, code: 'invalid', message: 'Invalid setReserve command' });
    await expect(bad).rejects.toThrow('Invalid setReserve command');
  });

  it('queues commands while disconnected and sends them after hello on reconnect', async () => {
    const { client } = setup();
    client.connect('desktop');
    const pending = client.sendCommand({ type: 'setStrategy', strategy: 'self' });
    last().open();
    expect(last().sent.map((m) => m.t)).toEqual(['hello', 'cmd']);
    last().receive({ t: 'ack', id: (last().sent[1] as { id: string }).id });
    await expect(pending).resolves.toBeUndefined();
  });

  it('times out a command that never gets an answer and drops it from the queue', async () => {
    const { client } = setup();
    client.connect('desktop');
    const pending = client.sendCommand({ type: 'boostEv' });
    vi.advanceTimersByTime(5001);
    await expect(pending).rejects.toThrow(/No answer/);
    last().open();
    expect(last().sent.map((m) => m.t)).toEqual(['hello']);
  });

  it('reconnects with exponential backoff after the socket drops', () => {
    const { store, client } = setup();
    client.connect('mobile');
    last().open();
    last().drop();
    expect(store.getState().status).toBe('closed');
    expect(FakeSocket.all).toHaveLength(1);
    vi.advanceTimersByTime(499);
    expect(FakeSocket.all).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(FakeSocket.all).toHaveLength(2);
    last().drop();
    vi.advanceTimersByTime(999);
    expect(FakeSocket.all).toHaveLength(2);
    vi.advanceTimersByTime(1);
    expect(FakeSocket.all).toHaveLength(3);
  });

  it('does not reconnect after an explicit disconnect', () => {
    const { client } = setup();
    client.connect('mobile');
    last().open();
    client.disconnect();
    vi.advanceTimersByTime(20_000);
    expect(FakeSocket.all).toHaveLength(1);
  });

  it('fails pending commands on disconnect and never replays them under a new role', async () => {
    const { client } = setup();
    client.connect('desktop');
    const queued = client.sendCommand({ type: 'setStrategy', strategy: 'self' });
    client.disconnect();
    await expect(queued).rejects.toThrow(/Disconnected/);
    client.connect('console');
    last().open();
    expect(last().sent.map((m) => m.t)).toEqual(['hello']);
    expect(last().sent[0]).toMatchObject({ role: 'console' });
  });

  it('asks for a resync when snapshots stay ahead of the slow state', () => {
    const { client } = setup();
    client.connect('desktop');
    last().open();
    last().receive({ t: 'welcome', clientId: 'x', snap: mockSnapshot(), slow: mockSlow() });
    const ahead = { ...mockSnapshot(), slowRev: 5 };
    last().receive({ t: 'snap', snap: ahead });
    clock = 1500;
    last().receive({ t: 'snap', snap: ahead });
    expect(last().sent.some((m) => m.t === 'resync')).toBe(false);
    clock = 2100;
    last().receive({ t: 'snap', snap: ahead });
    expect(last().sent.some((m) => m.t === 'resync')).toBe(true);
  });

  it('merges slow parts into the stored slow state', () => {
    const { store, client } = setup();
    client.connect('desktop');
    last().open();
    last().receive({ t: 'welcome', clientId: 'x', snap: mockSnapshot(), slow: mockSlow() });
    last().receive({ t: 'slow', rev: 2, parts: { settings: { ...mockSlow().settings, reserve_pct: 45 } } });
    expect(store.getState().slow?.settings.reserve_pct).toBe(45);
    expect(store.getState().slow?.rev).toBe(2);
    expect(store.getState().slow?.months).toHaveLength(12);
  });

  // H3: a phone whose Wi-Fi sleeps/roams never gets a FIN — readyState stays OPEN forever with nothing arriving.
  describe('dead connection watchdog', () => {
    it('pings the server every 2s while connected', () => {
      const { client } = setup();
      client.connect('desktop');
      last().open();
      expect(last().sent.some((m) => m.t === 'ping')).toBe(false);
      vi.advanceTimersByTime(2000);
      expect(last().sent.some((m) => m.t === 'ping')).toBe(true);
    });

    it('closes and reconnects a socket that has gone silent for more than 4s, even though it still reports OPEN', () => {
      const { store, client } = setup();
      client.connect('mobile');
      last().open();
      const first = last();
      expect(FakeSocket.all).toHaveLength(1);

      // No message ever arrives (dead connection); jump the injected clock past the stale threshold, then let
      // just the first 1 s watchdog tick run.
      clock = 4001;
      vi.advanceTimersByTime(1000);

      expect(first.readyState).toBe(3); // force-closed by the watchdog
      expect(store.getState().status).toBe('closed');
      expect(FakeSocket.all).toHaveLength(1); // reconnect scheduled, not fired yet

      vi.advanceTimersByTime(500); // backoff for the first retry attempt
      expect(FakeSocket.all).toHaveLength(2); // a fresh socket was opened
      expect(store.getState().status).toBe('connecting');
    });

    it('does not close a connection that keeps receiving messages', () => {
      const { client } = setup();
      client.connect('desktop');
      last().open();
      const first = last();
      // A message resets the staleness clock, same as a snapshot arriving at 4 Hz would.
      last().receive({ t: 'welcome', clientId: 'x', snap: mockSnapshot(), slow: mockSlow() });
      clock = 3000;
      vi.advanceTimersByTime(3000);
      expect(first.readyState).toBe(1);
      expect(FakeSocket.all).toHaveLength(1);
    });

    it('re-checks a stale connection as soon as the tab becomes visible again, without waiting for the next tick', () => {
      const { client } = setup();
      client.connect('desktop');
      last().open();
      const first = last();
      clock = 5000; // stale, but no watchdog tick has run yet (e.g. the laptop was asleep, timers frozen)
      Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
      expect(first.readyState).toBe(3);
    });
  });
});

describe('useLiveConnection ref counting', () => {
  class RecordingSocket implements SocketLike {
    static instances: RecordingSocket[] = [];
    readyState = 0;
    closed = false;
    onopen: (() => void) | null = null;
    onclose: (() => void) | null = null;
    onmessage: ((ev: { data: unknown }) => void) | null = null;
    onerror: (() => void) | null = null;
    constructor(public url: string) {
      RecordingSocket.instances.push(this);
    }
    send(): void {
      // no-op recorder
    }
    close(): void {
      this.closed = true;
      this.readyState = 3;
      this.onclose?.();
    }
  }

  beforeEach(() => {
    RecordingSocket.instances = [];
    vi.stubGlobal('WebSocket', RecordingSocket);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('keeps the shared tab connection open while any consumer is still mounted (M4)', () => {
    const a = renderHook(() => useLiveConnection('desktop'));
    const b = renderHook(() => useLiveConnection('mobile'));

    expect(RecordingSocket.instances).toHaveLength(1); // one shared socket for the whole tab

    a.unmount();
    expect(RecordingSocket.instances[0]?.closed).toBe(false); // consumer B still needs it

    b.unmount();
    expect(RecordingSocket.instances[0]?.closed).toBe(true); // last consumer gone: disconnect for real
  });
});
