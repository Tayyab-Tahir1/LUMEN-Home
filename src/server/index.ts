// Lumen Home server: one port for the web app, the /ws hub, /healthz and /api/*.
// `--dev` mounts Vite (HMR) on the same server; otherwise .build/web is served.
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import qrcode from 'qrcode-terminal';
import type { UrlsResponse } from '../shared/api';
import { createSimulation } from '../sim';
import { createHub } from './hub';
import { createRequestHandler, type Middleware } from './http';
import { consoleLogger as log, type Logger } from './log';
import { listenWithFallback, rankInterfaces, renderBanner, urlEntries } from './network';

interface Args {
  dev: boolean;
  port: number;
  host: string;
}

function parseArgs(argv: string[]): Args {
  const portFlag = argv.indexOf('--port');
  const fromFlag = portFlag >= 0 ? Number(argv[portFlag + 1]) : NaN;
  const fromEnv = Number(process.env.PORT);
  const port = Number.isInteger(fromFlag) && fromFlag > 0 ? fromFlag : Number.isInteger(fromEnv) && fromEnv > 0 ? fromEnv : 8080;
  return { dev: argv.includes('--dev'), port, host: process.env.HOST ?? '0.0.0.0' };
}

/** Repo root = nearest ancestor with package.json (works from src/server and from .build/). */
function findRoot(start: string): string {
  let dir = start;
  for (let i = 0; i < 5; i++) {
    if (fs.existsSync(path.join(dir, 'package.json'))) return dir;
    dir = path.dirname(dir);
  }
  return process.cwd();
}

function readVersion(root: string): string {
  try {
    return (JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')) as { version?: string }).version ?? '0.0.0';
  } catch {
    return '0.0.0';
  }
}

// M5b: `.command` launchers run a login shell, so a stale `OPENAI_API_KEY` exported there used to beat
// `.env.local` — `process.loadEnvFile` (like dotenv) never overrides a variable already present in the
// environment. `.env.local` is the app's own config file, so OPENAI_* and PORT from it must always win.
const ENV_LOCAL_WINS = /^(OPENAI_|PORT$)/;

/** Applies a parsed `.env.local` to `env`: OPENAI_* and PORT always win over an already-set value; anything
 *  else only fills a gap (parity with the previous `process.loadEnvFile` behaviour). Returns whether the
 *  OpenAI key came from the file, for the startup log — never returns or logs the value itself. */
export function applyEnvLocal(content: string, env: NodeJS.ProcessEnv): { keyFromFile: boolean } {
  const parsed = parseEnv(content);
  let keyFromFile = false;
  for (const [key, value] of Object.entries(parsed)) {
    const wins = ENV_LOCAL_WINS.test(key);
    if (wins || env[key] === undefined) env[key] = value;
    if (key === 'OPENAI_API_KEY' && wins) keyFromFile = true;
  }
  return { keyFromFile };
}

/** Loads `.env.local` (if present) into `env`, then logs once which source enabled Ask Lumen — the key value
 *  itself is never logged. */
function loadEnv(root: string, env: NodeJS.ProcessEnv, logger: Logger): void {
  const file = path.join(root, '.env.local');
  let keyFromFile = false;
  if (fs.existsSync(file)) {
    try {
      keyFromFile = applyEnvLocal(fs.readFileSync(file, 'utf8'), env).keyFromFile;
    } catch (err) {
      logger.warn(`Could not read .env.local (${err instanceof Error ? err.name : 'error'}); Ask Lumen will answer offline.`);
    }
  }
  if (env.OPENAI_API_KEY) logger.info(`Ask Lumen: enabled (${keyFromFile ? '.env.local' : 'environment'})`);
  else logger.info('Ask Lumen: disabled — no key');
}

// H1: an uncaught exception or unhandled rejection anywhere (a WS message handler, a command, Ask Lumen) used
// to crash the whole process — every connected screen with it. Log and keep running; never log env values.
export function installCrashHandlers(logger: Logger): void {
  process.on('uncaughtException', (err) => {
    logger.error('Uncaught exception — Lumen Home kept running', err);
  });
  process.on('unhandledRejection', (reason) => {
    logger.error('Unhandled promise rejection — Lumen Home kept running', reason);
  });
}

/** True when this module is the process's entry point (`node .build/server.mjs`, not merely imported by a test). */
function isMain(): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return fs.realpathSync(entry) === fs.realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

function renderQr(text: string): string {
  let out = '';
  qrcode.generate(text, { small: true }, (q) => {
    out = q;
  });
  return out
    .split('\n')
    .map((line) => `    ${line}`)
    .join('\n');
}

async function main(): Promise<void> {
  installCrashHandlers(log);
  const root = findRoot(path.dirname(fileURLToPath(import.meta.url)));
  // Load .env.local before parseArgs reads process.env.PORT, so a PORT set there is actually honoured.
  loadEnv(root, process.env, log);
  const args = parseArgs(process.argv.slice(2));
  const version = readVersion(root);
  const sim = createSimulation({ city: 'tallinn', dayType: 'average', startLocalHour: 17.5, speed: 60 });
  const hub = createHub({ sim, version, log });
  let port = args.port;
  const urls = (): UrlsResponse => {
    const entries = urlEntries(rankInterfaces(os.networkInterfaces(), process.platform), port);
    return { port, primary: entries[0] ?? null, urls: entries };
  };

  let dev: Middleware | null = null;
  let closeDev: (() => Promise<void>) | null = null;
  // The request handler needs the dev middleware, which needs the server; resolve it lazily per request.
  const server = http.createServer((req, res) => handler(req, res));
  if (args.dev) {
    const { createDevMiddleware } = await import('./dev');
    const vite = await createDevMiddleware(server, root);
    dev = vite.middleware;
    closeDev = vite.close;
  }
  const handler = createRequestHandler({
    webDir: process.env.LUMEN_WEB_DIR ?? path.join(root, '.build', 'web'),
    version,
    clientCount: () => hub.clientCount(),
    urls,
    log,
    dev,
  });
  server.on('upgrade', (req, socket, head) => {
    const pathname = (req.url ?? '').split('?')[0];
    if (pathname === '/ws') hub.handleUpgrade(req, socket, head);
    else if (!args.dev) socket.destroy(); // in dev, Vite's HMR socket handles its own upgrades
  });

  port = await listenWithFallback(server, args.port, 10, args.host);
  if (process.env.LUMEN_PORT_FILE) fs.writeFileSync(process.env.LUMEN_PORT_FILE, String(port));
  hub.start();
  if (port !== args.port) log.info(`Port ${args.port} was busy, using ${port} instead.`);
  log.block(renderBanner({ entries: urls().urls, port, qr: renderQr }));

  let stopping = false;
  const shutdown = (): void => {
    if (stopping) return;
    stopping = true;
    log.info('Stopping Lumen Home…');
    const done = (): never => process.exit(0);
    setTimeout(done, 2000).unref();
    void Promise.allSettled([hub.stop(), closeDev?.()]).then(() => server.close(done));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

// Only run when this file is the process entry point (`node .build/server.mjs`) — importing it (e.g. from a
// test, for the pure helpers above) must never start a real server or install global crash handlers.
if (isMain()) {
  main().catch((err: unknown) => {
    log.error('Lumen Home could not start', err);
    process.exit(1);
  });
}
