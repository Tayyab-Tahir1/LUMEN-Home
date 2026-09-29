// Tiny in-process WebSocket test client: buffers every server message and lets tests await a matching one.
import WebSocket from 'ws';
import type { ClientMessage, ServerMessage } from '../../src/shared/contract';

export interface TestClient {
  ws: WebSocket;
  messages: ServerMessage[];
  send(msg: ClientMessage | Record<string, unknown>): void;
  next<T extends ServerMessage['t']>(t: T, match?: (m: Extract<ServerMessage, { t: T }>) => boolean,
    timeoutMs?: number): Promise<Extract<ServerMessage, { t: T }>>;
  close(): Promise<void>;
}

export async function connect(url: string): Promise<TestClient> {
  const ws = new WebSocket(url);
  const messages: ServerMessage[] = [];
  const waiters: Array<() => void> = [];
  ws.on('message', (data) => {
    messages.push(JSON.parse(String(data)) as ServerMessage);
    waiters.splice(0).forEach((w) => w());
  });
  await new Promise<void>((resolve, reject) => {
    ws.once('open', () => resolve());
    ws.once('error', reject);
  });
  let cursor = 0;
  return {
    ws,
    messages,
    send: (msg) => ws.send(JSON.stringify(msg)),
    next(t, match, timeoutMs = 2000) {
      type M = Extract<ServerMessage, { t: typeof t }>;
      return new Promise<M>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`timed out waiting for ${t}`)), timeoutMs);
        const scan = (): void => {
          for (; cursor < messages.length; cursor++) {
            const m = messages[cursor]!;
            if (m.t === t && (!match || match(m as M))) {
              cursor++;
              clearTimeout(timer);
              resolve(m as M);
              return;
            }
          }
          waiters.push(scan);
        };
        scan();
      });
    },
    close: () =>
      new Promise<void>((resolve) => {
        if (ws.readyState === WebSocket.CLOSED) return resolve();
        ws.once('close', () => resolve());
        ws.close();
      }),
  };
}
