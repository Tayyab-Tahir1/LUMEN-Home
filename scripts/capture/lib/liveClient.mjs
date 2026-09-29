// Minimal WebSocket client for the Lumen Home wire protocol (src/shared/contract.ts), used by the
// capture scripts to drive the live server into deterministic states before a screenshot / recording,
// or to read numbers straight off the running product. Uses Node's built-in WebSocket (Node 22+) —
// no extra dependency. Role is always 'console' (the only role allowed to send ConsoleCommand types).
const PROTOCOL = 1;

/**
 * @param {string} url e.g. ws://127.0.0.1:8585/ws
 * @param {{ role?: 'console'|'desktop'|'mobile', name?: string }} [opts]
 */
export function connectLive(url, opts = {}) {
  const role = opts.role ?? 'console';
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    let snap = null;
    let slow = null;
    let clientId = null;
    const pending = new Map();
    let seq = 0;
    let settled = false;

    const failAll = (err) => {
      for (const [, p] of pending) p.reject(err);
      pending.clear();
    };

    ws.addEventListener('open', () => {
      ws.send(JSON.stringify({ t: 'hello', v: PROTOCOL, role, name: opts.name ?? 'lumen-s6-ship' }));
    });

    ws.addEventListener('message', (ev) => {
      let m;
      try {
        m = JSON.parse(ev.data);
      } catch {
        return;
      }
      if (m.t === 'welcome') {
        clientId = m.clientId;
        snap = m.snap;
        slow = m.slow;
        if (!settled) {
          settled = true;
          resolve(client);
        }
        return;
      }
      if (m.t === 'snap') {
        snap = m.snap;
        return;
      }
      if (m.t === 'slow') {
        slow = { ...(slow ?? {}), ...m.parts, rev: m.rev };
        return;
      }
      if (m.t === 'ack' && pending.has(m.id)) {
        pending.get(m.id).resolve();
        pending.delete(m.id);
        return;
      }
      if (m.t === 'error' && m.id && pending.has(m.id)) {
        pending.get(m.id).reject(new Error(`${m.code}: ${m.message}`));
        pending.delete(m.id);
      }
    });

    ws.addEventListener('error', () => {
      const err = new Error(`WebSocket error connecting to ${url}`);
      failAll(err);
      if (!settled) {
        settled = true;
        reject(err);
      }
    });
    ws.addEventListener('close', () => failAll(new Error('WebSocket closed')));

    const client = {
      get snap() {
        return snap;
      },
      get slow() {
        return slow;
      },
      get clientId() {
        return clientId;
      },
      /** Sends a ConsoleCommand/UserCommand and resolves on `ack`, rejects on `error`. */
      send(cmd, timeoutMs = 8000) {
        return new Promise((res, rej) => {
          const id = `s6-${++seq}`;
          const timer = setTimeout(() => {
            pending.delete(id);
            rej(new Error(`timeout waiting for ack of ${cmd.type}`));
          }, timeoutMs);
          pending.set(id, {
            resolve: () => {
              clearTimeout(timer);
              res();
            },
            reject: (err) => {
              clearTimeout(timer);
              rej(err);
            },
          });
          ws.send(JSON.stringify({ t: 'cmd', id, cmd }));
        });
      },
      /** Waits for the next N snapshot broadcasts (≈250 ms apart) so recent commands have settled. */
      async settle(ticks = 4, gapMs = 260) {
        await new Promise((r) => setTimeout(r, ticks * gapMs));
      },
      close() {
        ws.close();
      },
    };
  });
}

/**
 * Drives the console through setCity/setDayType/setWeather/jumpTo (ConsoleCommand, src/shared/contract.ts) and
 * waits a few ticks for the resulting state to settle. `localHour` jumps are forward-only per the contract, so
 * callers must sequence scenarios by increasing local hour within the same city/day-type run.
 * @param {ReturnType<typeof connectLive> extends Promise<infer C> ? C : never} client
 * @param {{ city?: string, dayType?: string, weather?: string|null, localHour?: number }} opts
 */
export async function setScenario(client, opts) {
  if (opts.city) await client.send({ type: 'setCity', city: opts.city });
  if (opts.dayType) await client.send({ type: 'setDayType', dayType: opts.dayType });
  await client.send({ type: 'setWeather', weather: opts.weather ?? null });
  if (opts.localHour !== undefined) await client.send({ type: 'jumpTo', localHour: opts.localHour });
  await client.settle(4);
}

/** Starts an outage now with the given cause/duration and waits for it to take effect. */
export async function startOutage(client, { durationH = null, cause = 'storm' } = {}) {
  await client.send({ type: 'startOutage', durationH, at: 'now', cause });
  await client.settle(4);
}

export async function restoreGrid(client) {
  await client.send({ type: 'restoreGrid' });
  await client.settle(4);
}
