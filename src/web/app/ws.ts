// The one live connection per tab: hello with a role, feed the store, commands with ack, reconnect with backoff.
import { useEffect } from 'react';
import { PROTOCOL, type ClientMessage, type Command, type Role, type ServerMessage } from '../../shared/contract';
import { backoffDelayMs } from './backoff';
import { reduceServerMessage, useLive, type LiveState } from './store';

export interface SocketLike {
  readyState: number;
  send(data: string): void;
  close(): void;
  onopen: (() => void) | null;
  onclose: (() => void) | null;
  onmessage: ((ev: { data: unknown }) => void) | null;
  onerror: (() => void) | null;
}

type SocketCtor = new (url: string) => SocketLike;

interface StoreLike {
  getState(): LiveState;
  setState(patch: Partial<LiveState>): void;
}

export interface LiveClientOptions {
  url?: () => string;
  WebSocketImpl?: SocketCtor;
  store?: StoreLike;
  now?: () => number;
  commandTimeoutMs?: number;
  chatTimeoutMs?: number;
  /** Ask for a full resync when snapshots stay ahead of the slow state this long. */
  resyncAfterMs?: number;
}

export interface LiveClient {
  connect(role: Role, name?: string): void;
  disconnect(): void;
  /** Resolves on `ack`, rejects with the server's message on `error`, or after a timeout. */
  sendCommand(cmd: Command): Promise<void>;
  sendChat(text: string): Promise<void>;
}

/** Error from a rejected command; `code` mirrors the server error code ('timeout' when unanswered). */
export class LiveCommandError extends Error {
  constructor(message: string, readonly code: string) {
    super(message);
    this.name = 'LiveCommandError';
  }
}

const OPEN = 1;
/** Snapshots arrive at 4 Hz; anything quieter than this for a moment means the socket is dead (sleep/roam
 *  without a FIN — readyState still reports OPEN even though nothing will ever arrive again). */
const STALE_AFTER_MS = 4000;
const WATCHDOG_INTERVAL_MS = 1000;
const PING_INTERVAL_MS = 2000;

const defaultUrl = (): string => `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;

export function createLiveClient(opts: LiveClientOptions = {}): LiveClient {
  const store: StoreLike = opts.store ?? useLive;
  const url = opts.url ?? defaultUrl;
  const Impl: SocketCtor = opts.WebSocketImpl ?? (WebSocket as unknown as SocketCtor);
  const now = opts.now ?? Date.now;
  const commandTimeout = opts.commandTimeoutMs ?? 5000;
  const chatTimeout = opts.chatTimeoutMs ?? 25_000;
  const resyncAfter = opts.resyncAfterMs ?? 2000;

  let socket: SocketLike | null = null;
  let ready = false;
  let wanted = false;
  let role: Role = 'desktop';
  let name: string | undefined;
  let attempt = 0;
  let seq = 0;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let gapSince: number | null = null;
  let visibilityHooked = false;
  let lastMessageAt: number | null = null;
  let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  let watchdogTimer: ReturnType<typeof setInterval> | null = null;
  const pending = new Map<string, { resolve: () => void; reject: (e: Error) => void; timer: ReturnType<typeof setTimeout> }>();
  let outbox: Array<{ id: string; data: string }> = [];

  const hello = (): ClientMessage => ({ t: 'hello', v: PROTOCOL, role, ...(name ? { name } : {}) });
  const rawSend = (msg: ClientMessage): void => {
    if (socket && socket.readyState === OPEN) socket.send(JSON.stringify(msg));
  };

  function settle(id: string, err: Error | null): void {
    const p = pending.get(id);
    if (!p) return;
    pending.delete(id);
    clearTimeout(p.timer);
    outbox = outbox.filter((m) => m.id !== id);
    if (err) p.reject(err);
    else p.resolve();
  }

  function checkGap(slowRev: number, t: number): void {
    const slow = store.getState().slow;
    if (!slow || slowRev <= slow.rev) {
      gapSince = null;
      return;
    }
    gapSince ??= t;
    if (t - gapSince >= resyncAfter) {
      gapSince = null;
      rawSend({ t: 'resync' });
    }
  }

  function stopTimers(): void {
    if (heartbeatTimer) clearInterval(heartbeatTimer);
    if (watchdogTimer) clearInterval(watchdogTimer);
    heartbeatTimer = null;
    watchdogTimer = null;
  }

  /** The socket still says OPEN but nothing has arrived in a while: force a close + reconnect. */
  function checkStale(): void {
    if (!socket || socket.readyState !== OPEN || lastMessageAt === null) return;
    if (now() - lastMessageAt <= STALE_AFTER_MS) return;
    const dead = socket;
    socket = null;
    ready = false;
    stopTimers();
    store.setState({ status: 'closed' });
    dead.close();
    scheduleRetry();
  }

  function startTimers(): void {
    stopTimers();
    heartbeatTimer = setInterval(() => rawSend({ t: 'ping', ts: now() }), PING_INTERVAL_MS);
    watchdogTimer = setInterval(checkStale, WATCHDOG_INTERVAL_MS);
  }

  function handle(data: unknown): void {
    let msg: ServerMessage;
    try {
      msg = JSON.parse(String(data)) as ServerMessage;
    } catch {
      return;
    }
    const t = now();
    lastMessageAt = t;
    store.setState(reduceServerMessage(store.getState(), msg, t));
    if (msg.t === 'ack') settle(msg.id, null);
    else if (msg.t === 'error' && msg.id) settle(msg.id, new LiveCommandError(msg.message, msg.code));
    else if (msg.t === 'snap') checkGap(msg.snap.slowRev, t);
    else if (msg.t === 'welcome') gapSince = null;
  }

  function scheduleRetry(): void {
    if (retryTimer || !wanted) return;
    retryTimer = setTimeout(() => {
      retryTimer = null;
      if (wanted && !socket) open();
    }, backoffDelayMs(attempt++));
  }

  function open(): void {
    store.setState({ status: 'connecting' });
    const ws = new Impl(url());
    socket = ws;
    ready = false;
    ws.onopen = () => {
      if (socket !== ws) return;
      attempt = 0;
      lastMessageAt = now();
      startTimers();
      store.setState({ status: 'open', role });
      ws.send(JSON.stringify(hello()));
      ready = true;
      const queued = outbox;
      outbox = [];
      for (const m of queued) ws.send(m.data);
    };
    ws.onmessage = (ev) => {
      if (socket === ws) handle(ev.data);
    };
    ws.onclose = () => {
      if (socket !== ws) return;
      socket = null;
      ready = false;
      stopTimers();
      store.setState({ status: 'closed' });
      scheduleRetry();
    };
    ws.onerror = () => undefined; // a close event always follows
  }

  function hookVisibility(): void {
    if (visibilityHooked || typeof document === 'undefined') return;
    visibilityHooked = true;
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible' || !wanted) return;
      if (socket) {
        // A laptop can sleep/roam for minutes without the socket ever seeing a close event; re-check freshness
        // the moment the tab is looked at again instead of waiting for the next 1 s watchdog tick.
        checkStale();
        return;
      }
      if (retryTimer) clearTimeout(retryTimer);
      retryTimer = null;
      attempt = 0;
      open();
    });
  }

  function request(build: (id: string) => ClientMessage, timeoutMs: number): Promise<void> {
    const id = `${role.charAt(0)}${now().toString(36)}${(seq++).toString(36)}`;
    return new Promise<void>((resolve, reject) => {
      const timer = setTimeout(
        () => settle(id, new LiveCommandError('No answer from Lumen. Check the connection.', 'timeout')),
        timeoutMs,
      );
      pending.set(id, { resolve, reject, timer });
      const data = JSON.stringify(build(id));
      if (socket && ready && socket.readyState === OPEN) socket.send(data);
      else outbox.push({ id, data });
    });
  }

  return {
    connect(r, n) {
      role = r;
      name = n;
      wanted = true;
      hookVisibility();
      if (socket && socket.readyState === OPEN) {
        rawSend(hello());
        store.setState({ role });
      } else if (!socket && !retryTimer) {
        open();
      }
    },
    disconnect() {
      wanted = false;
      if (retryTimer) clearTimeout(retryTimer);
      retryTimer = null;
      stopTimers();
      // Fail everything in flight now; queued commands must never replay under a later role.
      for (const id of [...pending.keys()]) settle(id, new LiveCommandError('Disconnected from Lumen.', 'disconnected'));
      outbox = [];
      const ws = socket;
      socket = null;
      ready = false;
      ws?.close();
      store.setState({ status: 'idle' });
    },
    sendCommand: (cmd) => request((id) => ({ t: 'cmd', id, cmd }), commandTimeout),
    sendChat: (text) => request((id) => ({ t: 'chat', id, text }), chatTimeout),
  };
}

let shared: LiveClient | null = null;
const live = (): LiveClient => (shared ??= createLiveClient());

export const connectLive = (role: Role, name?: string): void => live().connect(role, name);
export const disconnectLive = (): void => live().disconnect();
export const sendCommand = (cmd: Command): Promise<void> => live().sendCommand(cmd);
export const sendChat = (text: string): Promise<void> => live().sendChat(text);

// The tab shares ONE connection (see `live()` above). Several components (e.g. the app shell and the assistant
// drawer) can call useLiveConnection at once; only the last one unmounting should actually disconnect it.
let liveRefCount = 0;

/** Keeps this tab connected with the given role while at least one calling component is mounted. */
export function useLiveConnection(role: Role, name?: string): void {
  useEffect(() => {
    liveRefCount += 1;
    connectLive(role, name);
    return () => {
      liveRefCount = Math.max(0, liveRefCount - 1);
      if (liveRefCount === 0) disconnectLive();
    };
  }, [role, name]);
}
