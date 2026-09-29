// Lumen Home launcher entry point (plain Node, no dependencies). Used by the Start Lumen launchers and `npm start`:
// if another Lumen is already running, just open it; otherwise install components if needed, build if sources
// changed, optionally ask for an OpenAI key, start, open the browser.
// Pure decision logic lives in scripts/launcher/lib.mjs (imported by tests, never by anything with side effects);
// this file is the entry point only — it always runs main() and is never itself imported.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildFingerprint,
  envWithNodeOnPath,
  isBuildStale,
  needsInstall,
  npmCliPath,
  openCommand,
  parseArgs,
  readBuildFingerprint,
  readMasked,
  sha256File,
  shouldUseLastGoodBuild,
  writeBuildFingerprint,
} from './launcher/lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const STAMP_DIR = '.runtime/stamps';
const BUILD_INPUTS = [
  'src', 'package.json', 'package-lock.json', 'config/vite.config.ts', 'config/tsconfig.base.json',
  'scripts/build-server.mjs',
];
const HEALTH_TIMEOUT_MS = 60_000;
const ALREADY_RUNNING_TIMEOUT_MS = 1500;

const say = (msg) => process.stdout.write(`${msg}\n`);

function run(cmd, args, env, shell = false) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { cwd: ROOT, stdio: 'inherit', env, shell });
    child.on('error', () => resolve(1));
    child.on('exit', (code) => resolve(code ?? 1));
  });
}

function npm(args, env) {
  const cli = npmCliPath(process.execPath);
  if (cli) return run(process.execPath, [cli, ...args], env);
  return run('npm', args, env, process.platform === 'win32'); // npm.cmd needs a shell on Windows
}

async function ensureInstalled(env) {
  const lock = path.join(ROOT, 'package-lock.json');
  const stampFile = path.join(ROOT, STAMP_DIR, 'lock.sha');
  const lockHash = sha256File(lock);
  const stampHash = fs.existsSync(stampFile) ? fs.readFileSync(stampFile, 'utf8').trim() : null;
  if (!needsInstall({ hasNodeModules: fs.existsSync(path.join(ROOT, 'node_modules')), lockHash, stampHash })) return;
  say('Lumen Home: installing components. The first run takes a few minutes…');
  // L1: --no-audit/--no-fund silence audit/funding output, but npm's update-notifier ("New major version
  // available") and the install-scripts/allowScripts advisory still print — confusing for a non-technical
  // teammate watching this. npm_config_* env vars suppress those too, without changing the friendly Lumen lines.
  const code = await npm(['ci', '--no-audit', '--no-fund', '--include=dev'], {
    ...env,
    PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD: '1',
    npm_config_update_notifier: 'false',
    npm_config_fund: 'false',
    npm_config_audit: 'false',
    npm_config_loglevel: 'error',
  });
  if (code !== 0) throw new Error('Installing components failed. Check the internet connection and try again.');
  fs.mkdirSync(path.dirname(stampFile), { recursive: true });
  fs.writeFileSync(stampFile, lockHash);
}

async function ensureBuilt(env) {
  const hasDist =
    fs.existsSync(path.join(ROOT, '.build', 'server.mjs')) &&
    fs.existsSync(path.join(ROOT, '.build', 'web', 'index.html'));
  // Fingerprint the sources BEFORE running the build, so a file another worker touches mid-build still looks
  // stale on the next launch, and a build that starts clean is stamped with exactly what it built.
  const fingerprint = buildFingerprint(BUILD_INPUTS.map((p) => path.join(ROOT, p)));
  const storedFingerprint = readBuildFingerprint(ROOT);
  if (!isBuildStale({ hasDist, fingerprint, storedFingerprint })) return;
  say('Lumen Home: preparing the app…');
  const code = await npm(['run', 'build'], env);
  if (code !== 0) {
    if (shouldUseLastGoodBuild({ buildFailed: true, hasDist })) {
      say('Preparing the app failed; starting the last version that worked. Fix the error above, then start Lumen again.');
      return; // leave the stamp alone: the next launch will retry the build
    }
    throw new Error('Preparing the app failed. See the messages above.');
  }
  writeBuildFingerprint(ROOT, fingerprint);
}

async function askForKey() {
  const file = path.join(ROOT, '.env.local');
  if (fs.existsSync(file) || !process.stdin.isTTY) return;
  const answer = await readMasked('Paste an OpenAI key to enable Ask Lumen (optional, press Enter to skip): ');
  if (answer === null) process.exit(130); // Ctrl+C
  const key = answer.trim();
  if (!key) {
    fs.writeFileSync(file, '# Ask Lumen answers offline. Add OPENAI_API_KEY=... here to enable the online assistant.\n', { mode: 0o600 });
    return;
  }
  fs.writeFileSync(file, `OPENAI_API_KEY=${key}\nOPENAI_MODEL=gpt-6-luna\n`, { mode: 0o600 });
  say('Saved. Ask Lumen is enabled.');
}

async function waitForHealth(portFile, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const port = fs.existsSync(portFile) ? Number(fs.readFileSync(portFile, 'utf8')) : NaN;
    if (Number.isInteger(port) && port > 0) {
      try {
        const res = await fetch(`http://127.0.0.1:${port}/healthz`);
        if (res.ok) return port;
      } catch {
        // server still starting
      }
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  return null;
}

/** The port of a Lumen server already answering /healthz, left over from a still-running previous launch. */
async function alreadyRunningPort(portFile) {
  if (!fs.existsSync(portFile)) return null;
  const port = Number(fs.readFileSync(portFile, 'utf8').trim());
  if (!Number.isInteger(port) || port <= 0) return null;
  try {
    const res = await fetch(`http://127.0.0.1:${port}/healthz`, { signal: AbortSignal.timeout(ALREADY_RUNNING_TIMEOUT_MS) });
    if (!res.ok) return null;
    const body = await res.json();
    return body && body.ok ? port : null;
  } catch {
    return null; // nothing listening, or a stale port file from a run that has since exited
  }
}

function openBrowser(url) {
  const { cmd, args } = openCommand(process.platform, url);
  spawn(cmd, args, { stdio: 'ignore', detached: true }).on('error', () => undefined).unref();
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const env = envWithNodeOnPath(process.env, process.execPath, process.platform);
  const portFile = path.join(ROOT, STAMP_DIR, 'server.port');

  const runningPort = await alreadyRunningPort(portFile);
  if (runningPort !== null) {
    const url = `http://localhost:${runningPort}/`;
    say(`Lumen Home is already running: ${url}`);
    if (args.open) openBrowser(url);
    return;
  }

  await ensureInstalled(env);
  await ensureBuilt(env);
  await askForKey();

  fs.mkdirSync(path.dirname(portFile), { recursive: true });
  fs.rmSync(portFile, { force: true });
  const serverEnv = { ...env, LUMEN_PORT_FILE: portFile, ...(args.port ? { PORT: String(args.port) } : {}) };
  const server = spawn(process.execPath, [path.join(ROOT, '.build', 'server.mjs')], { cwd: ROOT, stdio: 'inherit', env: serverEnv });
  const forward = (signal) => {
    if (server.exitCode === null) server.kill(signal);
  };
  process.on('SIGINT', () => forward('SIGINT'));
  process.on('SIGTERM', () => forward('SIGTERM'));
  server.on('exit', (code, signal) => process.exit(code ?? (signal ? 0 : 1)));

  const port = await waitForHealth(portFile, HEALTH_TIMEOUT_MS);
  if (port === null) {
    say('Lumen Home did not start in time. See the messages above.');
    return;
  }
  const url = `http://localhost:${port}/`;
  say(`Lumen Home is ready: ${url}`);
  if (args.open) openBrowser(url);
}

main().catch((err) => {
  process.stderr.write(`\n${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
