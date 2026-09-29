// WebSocket hub: client registry, 4 Hz snapshot broadcast, throttled slow-state sections, command routing.
import { randomUUID } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocket, WebSocketServer, type RawData } from 'ws';
import {
  CONSOLE_ONLY,
  PROTOCOL,
  type ChatMessage,
  type ClientInfo,
  type Command,
  type Role,
  type ServerMessage,
  type SimSlowState,
  type SimSnapshot,
  type SlowKey,
} from '../shared/contract';
import type { ApplyResult, Simulation } from '../sim/types';
import { createChatService, type ChatHost, type ChatService } from './chat';
import type { Logger } from './log';
import { createStoryRunner, type StoryHost, type StoryRunner } from './story';

export interface HubOptions {
  sim: Simulation;
  version: string;
  log: Logger;
  /** Story runner factory (defaults to ./story). */
  story?: (host: StoryHost) => StoryRunner;
  /** Assistant (defaults to ./chat). */
  chat?: ChatService;
  /** Minimum gap between two sends of the same slow section (default 500 ms = 2 Hz). */
  slowMinIntervalMs?: number;
  /** Minimum gap between two `welcome` sends to the same connection (default 1000 ms = M2). */
  welcomeMinIntervalMs?: number;
  now?: () => number;
}

export interface Hub {
  handleUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer): void;
  /** Start the wall-clock tick loop (default every 250 ms). */
  start(tickMs?: number): void;
  /** Advance the simulation once and broadcast (used by the loop and by tests). */
  tickOnce(dtWall_ms: number): void;
  stop(): Promise<void>;
  clientCount(): number;
  clients(): ClientInfo[];
}

interface Conn {
  ws: WebSocket;
  info: ClientInfo | null;
  alive: boolean;
  /** wall-clock ms of the last `welcome` sent to this connection (M2 throttle). */
  lastWelcomeAt: number;
}

const ROLES = new Set<Role>(['desktop', 'mobile', 'console']);
const MAX_CHAT = 30;
const MAX_CHAT_TEXT = 1000;
/** Above this buffered amount, a `snap` frame is dropped for that connection (it'll get the next one). */
export const MAX_BUFFERED_BYTES = 1 << 20;
/** Above this buffered amount the client isn't draining its socket at all; keep sending would only grow the
 *  leak, so the connection is terminated instead (M2). */
export const MAX_BUFFERED_BYTES_TERMINATE = 4 * MAX_BUFFERED_BYTES;
/** Default minimum gap between two `welcome` sends to the same connection (M2: a looping client can otherwise
 *  make the server re-serialize and re-send the full snapshot + slow state many times a second). */
const WELCOME_MIN_INTERVAL_MS = 1000;
/** Once a tick-stage error has been logged, further occurrences of the SAME stage are suppressed for this long
 *  and reported with a count instead of spamming the log at tick rate (H4). */
const TICK_ERROR_LOG_INTERVAL_MS = 30_000;
const HEARTBEAT_MS = 15_000;
const MAX_TICK_MS = 1000;

type Incoming = { t: string } & Record<string, unknown>;

function parse(raw: RawData): Incoming | null {
  try {
    const m: unknown = JSON.parse(String(raw));
    return typeof m === 'object' && m !== null && typeof (m as { t?: unknown }).t === 'string' ? (m as Incoming) : null;
  } catch {
    return null;
  }
}

const isCommand = (c: unknown): c is Command =>
  typeof c === 'object' && c !== null && typeof (c as { type?: unknown }).type === 'string';

export function createHub(opts: HubOptions): Hub {
  const { sim, log } = opts;
  const now = opts.now ?? Date.now;
  const slowMin = opts.slowMinIntervalMs ?? 500;
  const welcomeMin = opts.welcomeMinIntervalMs ?? WELCOME_MIN_INTERVAL_MS;
  const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });
  const conns = new Set<Conn>();
  const pending = new Set<SlowKey>();
  const lastSent = new Map<SlowKey, number>();
  const chatInFlight = new Set<string>();
  let chatLog: ChatMessage[] = sim.slowState().chat;
  let tickTimer: NodeJS.Timeout | null = null;
  let beatTimer: NodeJS.Timeout | null = null;

  // H4: a broken tick stage must not spam the log at tick rate (~4 Hz) — log the first occurrence of each
  // failing stage immediately, then at most once per 30 s with a count of how many were suppressed.
  const errorRates = new Map<string, { count: number; loggedAt: number }>();
  const logTickError = (label: string, err: unknown): void => {
    const t = now();
    const rate = errorRates.get(label);
    if (!rate || t - rate.loggedAt >= TICK_ERROR_LOG_INTERVAL_MS) {
      const suppressed = rate?.count ?? 0;
      log.error(suppressed > 0 ? `Tick stage "${label}" failed (${suppressed + 1}x since last log)` : `Tick stage "${label}" failed`, err);
      errorRates.set(label, { count: 0, loggedAt: t });
      return;
    }
    rate.count += 1;
  };

  // M2: past this, the client isn't draining its socket at all — terminate rather than let the buffer grow
  // without bound. Checked before every send (direct or broadcast).
  const dropIfStuck = (conn: Conn): boolean => {
    if (conn.ws.bufferedAmount <= MAX_BUFFERED_BYTES_TERMINATE) return false;
    log.warn(`Terminating connection ${conn.info?.id ?? '(no hello)'}: buffered ${conn.ws.bufferedAmount} bytes unsent`);
    conn.ws.terminate();
    return true;
  };
  const sendTo = (conn: Conn, msg: ServerMessage): void => {
    if (conn.ws.readyState !== WebSocket.OPEN || dropIfStuck(conn)) return;
    conn.ws.send(JSON.stringify(msg));
  };
  const broadcast = (msg: ServerMessage, filter: (c: Conn) => boolean = () => true): void => {
    const data = JSON.stringify(msg);
    for (const c of conns) {
      if (!c.info || !filter(c) || c.ws.readyState !== WebSocket.OPEN) continue;
      if (dropIfStuck(c)) continue;
      if (msg.t === 'snap' && c.ws.bufferedAmount > MAX_BUFFERED_BYTES) continue; // slow link: drop a frame
      c.ws.send(data);
    }
  };
  const fail = (conn: Conn, code: Extract<ServerMessage, { t: 'error' }>['code'], message: string, id?: unknown): void =>
    sendTo(conn, { t: 'error', ...(typeof id === 'string' ? { id } : {}), code, message });

  const clients = (): ClientInfo[] => [...conns].flatMap((c) => (c.info ? [c.info] : []));
  const pushClients = (): void => broadcast({ t: 'clients', clients: clients() }, (c) => c.info?.role === 'console');

  function flushSlow(): void {
    const t = now();
    const due = [...pending].filter((k) => t - (lastSent.get(k) ?? -Infinity) >= slowMin);
    if (due.length === 0) return;
    // H4: fetch everything that can throw BEFORE marking `due` as sent, so a failure here leaves the keys in
    // `pending` for a retry on the next flush instead of silently dropping that section forever.
    let parts: Partial<SimSlowState>;
    let rev: number;
    try {
      const simKeys = due.filter((k) => k !== 'chat');
      parts = simKeys.length > 0 ? { ...sim.slowParts(simKeys) } : {};
      if (due.includes('chat')) parts.chat = chatLog;
      rev = sim.snapshot().slowRev;
    } catch (err) {
      logTickError('sim.slowParts', err);
      return;
    }
    for (const k of due) {
      pending.delete(k);
      lastSent.set(k, t);
    }
    try {
      broadcast({ t: 'slow', rev, parts });
    } catch (err) {
      logTickError('broadcast slow', err);
    }
  }

  const markChat = (): void => {
    pending.add('chat');
    flushSlow();
  };

  const chatHost: ChatHost = {
    context: () => sim.chatContext(),
    history: () => chatLog,
    post: (msg) => {
      chatLog = [...chatLog, msg].slice(-MAX_CHAT);
      markChat();
    },
    update: (id, patch) => {
      chatLog = chatLog.map((m) => (m.id === id ? { ...m, ...patch } : m));
      markChat();
    },
    setBusy: (busy) => broadcast({ t: 'chatBusy', busy }),
    apply: (cmd, role) => sim.apply(cmd, role),
  };
  const chat = opts.chat ?? createChatService();
  const story = (opts.story ?? createStoryRunner)({
    apply: (cmd) => sim.apply(cmd, 'console'),
    publish: (status) => broadcast({ t: 'story', status }),
  });

  function welcome(conn: Conn): void {
    if (!conn.info) return;
    // M2: `hello`/`resync` were unthrottled — a looping client could make the server re-serialize and re-send
    // the full snapshot + slow state many times a second. Drop extras past 1/s per connection.
    const t = now();
    if (t - conn.lastWelcomeAt < welcomeMin) return;
    conn.lastWelcomeAt = t;
    const snap: SimSnapshot = sim.snapshot();
    sendTo(conn, { t: 'welcome', clientId: conn.info.id, snap, slow: { ...sim.slowState(), chat: chatLog } });
    // C1: always include the current story status, idle included — a client that was mid-story and then saw the
    // operator reset must not keep showing the last caption it received until it happens to reload.
    sendTo(conn, { t: 'story', status: story.status() });
  }

  function hello(conn: Conn, m: Incoming): void {
    if (m.v !== PROTOCOL) {
      fail(conn, 'version', 'This screen is out of date. Reload the page to reconnect.');
      conn.ws.close(4001, 'protocol version');
      return;
    }
    if (typeof m.role !== 'string' || !ROLES.has(m.role as Role)) return fail(conn, 'bad_request', 'Unknown role');
    const name = typeof m.name === 'string' && m.name.trim() !== '' ? m.name.trim().slice(0, 40) : undefined;
    conn.info = { id: conn.info?.id ?? randomUUID().slice(0, 8), role: m.role as Role, since_ms: now(), ...(name ? { name } : {}) };
    welcome(conn);
    pushClients();
  }

  function runCommand(conn: Conn, info: ClientInfo, id: unknown, cmd: unknown): void {
    if (typeof id !== 'string' || !isCommand(cmd)) return fail(conn, 'bad_request', 'Malformed command', id);
    if (CONSOLE_ONLY.has(cmd.type) && info.role !== 'console') {
      return fail(conn, 'forbidden', 'Only the operator console can do that', id);
    }
    let res: ApplyResult;
    if (cmd.type === 'story') {
      res = story.start(cmd.story);
    } else if (cmd.type === 'resolveProposal') {
      // H1: bind the resolve to whoever asked, so an audience phone can't confirm the presenter's proposal;
      // the chat service allows the console role to override.
      res = chat.resolveProposal(cmd.id, cmd.accept, info.role, info.id, chatHost);
    } else {
      res = sim.apply(cmd, info.role);
      if (res.ok && cmd.type === 'reset') story.stop();
    }
    if (res.ok) sendTo(conn, { t: 'ack', id });
    else fail(conn, res.code, res.message, id);
  }

  function runChat(conn: Conn, info: ClientInfo, id: unknown, text: unknown): void {
    if (typeof id !== 'string' || typeof text !== 'string' || text.trim() === '') {
      return fail(conn, 'bad_request', 'Malformed question', id);
    }
    if (chatInFlight.has(info.id)) return fail(conn, 'bad_request', 'One question at a time, please', id);
    chatInFlight.add(info.id);
    chat
      .ask({ clientId: info.id, role: info.role, id, text: text.trim().slice(0, MAX_CHAT_TEXT) }, chatHost)
      .then(() => sendTo(conn, { t: 'ack', id }))
      .catch((err: unknown) => {
        log.error('Assistant request failed', err);
        fail(conn, 'llm_unavailable', 'Lumen could not answer right now', id);
      })
      .finally(() => chatInFlight.delete(info.id));
  }

  function handle(conn: Conn, m: Incoming): void {
    if (m.t === 'hello') return hello(conn, m);
    if (m.t === 'ping') return sendTo(conn, { t: 'pong', ts: typeof m.ts === 'number' ? m.ts : now() });
    const info = conn.info;
    if (!info) return fail(conn, 'bad_request', 'Send hello first', m.id);
    switch (m.t) {
      case 'resync': return welcome(conn);
      case 'cmd': return runCommand(conn, info, m.id, m.cmd);
      case 'chat': return runChat(conn, info, m.id, m.text);
      default: return fail(conn, 'bad_request', `Unknown message ${m.t}`, m.id);
    }
  }

  wss.on('connection', (ws: WebSocket) => {
    const conn: Conn = { ws, info: null, alive: true, lastWelcomeAt: -Infinity };
    conns.add(conn);
    ws.on('pong', () => {
      conn.alive = true;
    });
    ws.on('message', (raw) => {
      const m = parse(raw);
      if (!m) return fail(conn, 'bad_request', 'Messages must be JSON with a "t" field');
      try {
        handle(conn, m);
      } catch (err) {
        log.error('Failed to handle client message', err);
        fail(conn, 'bad_request', 'Could not handle that message', m.id);
      }
    });
    ws.on('error', (err) => log.warn(`Client connection error: ${err.message}`));
    ws.on('close', () => {
      conns.delete(conn);
      if (conn.info) {
        chatInFlight.delete(conn.info.id);
        pushClients();
      }
    });
  });

  function tickOnce(dtWall_ms: number): void {
    // H4: each stage gets its own try/catch. Before this, one throw in `story.onTick` skipped `sim.tick` (and
    // therefore the snap broadcast) on EVERY tick — one bad story step froze every screen, not just the story.
    try {
      story.onTick(dtWall_ms);
    } catch (err) {
      logTickError('story.onTick', err);
      story.stop();
      broadcast({ t: 'story', status: story.status() });
    }

    let snap: SimSnapshot | null = null;
    try {
      const result = sim.tick(dtWall_ms);
      snap = result.snap;
      for (const k of result.changed) if (k !== 'chat') pending.add(k);
    } catch (err) {
      logTickError('sim.tick', err);
    }

    try {
      flushSlow();
    } catch (err) {
      logTickError('flushSlow', err);
    }

    if (snap) {
      try {
        broadcast({ t: 'snap', snap });
      } catch (err) {
        logTickError('broadcast snap', err);
      }
    }
  }

  return {
    handleUpgrade(req, socket, head) {
      wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
    },
    start(tickMs = 250) {
      if (tickTimer) return;
      let last = now();
      tickTimer = setInterval(() => {
        const t = now();
        const dt = Math.min(MAX_TICK_MS, Math.max(0, t - last));
        last = t;
        try {
          tickOnce(dt);
        } catch (err) {
          log.error('Simulation tick failed', err);
        }
      }, tickMs);
      beatTimer = setInterval(() => {
        for (const c of conns) {
          if (!c.alive) c.ws.terminate();
          else {
            c.alive = false;
            c.ws.ping();
          }
        }
      }, HEARTBEAT_MS);
    },
    tickOnce,
    stop() {
      if (tickTimer) clearInterval(tickTimer);
      if (beatTimer) clearInterval(beatTimer);
      tickTimer = null;
      beatTimer = null;
      story.stop();
      for (const c of conns) c.ws.terminate();
      return new Promise<void>((resolve) => wss.close(() => resolve()));
    },
    clientCount: () => clients().length,
    clients,
  };
}
