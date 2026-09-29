// Pure(ish) helpers for the Lumen Home launcher. Imported by scripts/launch.mjs AND by tests/launcher/**.
// Kept free of process-level side effects (no process.exit, no spawning) so every decision here is unit-testable;
// scripts/launch.mjs owns the actual process/network/spawn plumbing and is never imported by tests.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const STAMP_DIR = '.runtime/stamps';
const SKIP_DIRS = new Set(['node_modules', '.git', '.build', '.runtime', STAMP_DIR]);

/** @param {string[]} argv */
export function parseArgs(argv) {
  const i = argv.indexOf('--port');
  const port = i >= 0 ? Number(argv[i + 1]) : NaN;
  return { open: !argv.includes('--no-open'), port: Number.isInteger(port) && port > 0 ? port : null };
}

/** npm-cli.js bundled with a Node install (POSIX: <prefix>/lib/node_modules, Windows: <prefix>\node_modules). */
export function npmCliPath(execPath) {
  let real = execPath;
  try {
    real = fs.realpathSync(execPath);
  } catch {
    real = execPath;
  }
  const dir = path.dirname(real);
  const candidates = [
    path.join(dir, '..', 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js'),
    path.join(dir, 'node_modules', 'npm', 'bin', 'npm-cli.js'),
  ];
  return candidates.find((c) => fs.existsSync(c)) ?? null;
}

export function sha256File(file) {
  return createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

/** @param {{ hasNodeModules: boolean, lockHash: string, stampHash: string | null }} s */
export function needsInstall({ hasNodeModules, lockHash, stampHash }) {
  return !hasNodeModules || stampHash === null || stampHash !== lockHash;
}

// ---- Node version floor: vite/rolldown need `^20.19 || >=22.12`, openai needs `>=22` -> we require >=22.12. ----

/** Parses "v22.12.0", "22.12.0-nightly", ... ; null when unparseable. */
export function parseNodeVersion(version) {
  const m = /^v?(\d+)\.(\d+)\.(\d+)/.exec(String(version).trim());
  if (!m) return null;
  return { major: Number(m[1]), minor: Number(m[2]), patch: Number(m[3]) };
}

/** True when `version` meets the floor (default >=22.12: the vite/rolldown + openai requirement). */
export function satisfiesNodeFloor(version, floorMajor = 22, floorMinor = 12) {
  const v = parseNodeVersion(version);
  if (!v) return false;
  return v.major > floorMajor || (v.major === floorMajor && v.minor >= floorMinor);
}

// ---- build freshness: a fingerprint of the inputs, not "newest mtime > a single stamp" ----
// The old check compared one "newest mtime across all sources" number against one stamp written AFTER the
// build finished. A file edited by another worker WHILE a slow `npm run build` was running got a stale mtime
// that still looked older than that post-build stamp, so the edit silently never triggered a rebuild. Fixing
// it isn't about content vs. mtime (this fingerprint still includes mtimeMs per file) — it's about *when* the
// snapshot is taken: scripts/launch.mjs now fingerprints the inputs BEFORE calling `npm run build`, and only
// stamps that pre-build snapshot once the build succeeds, so anything touched during or after the build is
// correctly seen as stale on the next launch.

/** sha256 over sorted "path\0size\0mtimeMs" entries for every file under `paths` (skips node_modules/.build/etc). */
export function buildFingerprint(paths) {
  const entries = [];
  const visit = (p) => {
    let st;
    try {
      st = fs.statSync(p);
    } catch {
      return;
    }
    if (st.isDirectory()) {
      if (SKIP_DIRS.has(path.basename(p))) return;
      for (const entry of fs.readdirSync(p)) visit(path.join(p, entry));
    } else {
      entries.push(`${p}\u0000${st.size}\u0000${st.mtimeMs}`);
    }
  };
  [...paths].forEach(visit);
  entries.sort();
  return createHash('sha256').update(entries.join('\n')).digest('hex');
}

/** @param {{ hasDist: boolean, fingerprint: string, storedFingerprint: string | null }} s */
export function isBuildStale({ hasDist, fingerprint, storedFingerprint }) {
  return !hasDist || storedFingerprint === null || fingerprint !== storedFingerprint;
}

/** @param {{ buildFailed: boolean, hasDist: boolean }} s */
export function shouldUseLastGoodBuild({ buildFailed, hasDist }) {
  return buildFailed && hasDist;
}

export function readBuildFingerprint(root) {
  try {
    const fp = fs.readFileSync(path.join(root, STAMP_DIR, 'build.fp'), 'utf8').trim();
    return fp || null;
  } catch {
    return null;
  }
}

export function writeBuildFingerprint(root, fingerprint) {
  fs.mkdirSync(path.join(root, STAMP_DIR), { recursive: true });
  fs.writeFileSync(path.join(root, STAMP_DIR, 'build.fp'), fingerprint);
}

export function openCommand(platform, url) {
  if (platform === 'darwin') return { cmd: 'open', args: [url] };
  if (platform === 'win32') return { cmd: 'rundll32', args: ['url.dll,FileProtocolHandler', url] };
  return { cmd: 'xdg-open', args: [url] };
}

/** Copy of env with the running node's folder first on PATH, so npm scripts and shebangs find it. */
export function envWithNodeOnPath(env, execPath, platform) {
  const p = platform === 'win32' ? path.win32 : path.posix;
  const key = Object.keys(env).find((k) => k.toUpperCase() === 'PATH') ?? 'PATH';
  const current = env[key];
  return { ...env, [key]: current ? `${p.dirname(execPath)}${p.delimiter}${current}` : p.dirname(execPath) };
}

// ---- masked secret prompt: never echoes what was typed, never prints the value ----

const ENTER = new Set(['\r', '\n']);
const BACKSPACE = new Set(['\u0008', '\u007f']);

/**
 * Reads one line from `stdin`, echoing `*` instead of the typed characters; the real value is never written
 * anywhere. Resolves the typed string on Enter, or `null` on Ctrl+C (the caller decides what that means).
 * `stdin`/`stdout` are injectable so this is testable without a real TTY.
 * @param {{ stdin?: NodeJS.ReadStream, stdout?: NodeJS.WriteStream }} [io]
 */
export function readMasked(promptText, io = {}) {
  const stdin = io.stdin ?? process.stdin;
  const stdout = io.stdout ?? process.stdout;
  return new Promise((resolve) => {
    stdout.write(promptText);
    const wasRaw = 'isRaw' in stdin ? stdin.isRaw : false;
    stdin.setRawMode?.(true);
    stdin.resume?.();
    stdin.setEncoding?.('utf8');
    let value = '';
    const finish = (result) => {
      stdin.removeListener('data', onData);
      stdin.setRawMode?.(wasRaw);
      stdin.pause?.();
      resolve(result);
    };
    const onData = (chunk) => {
      for (const ch of String(chunk)) {
        if (ch === '\u0003') {
          stdout.write('\n');
          finish(null); // Ctrl+C
          return;
        }
        if (ENTER.has(ch)) {
          stdout.write('\n');
          finish(value);
          return;
        }
        if (BACKSPACE.has(ch)) {
          if (value.length > 0) {
            value = value.slice(0, -1);
            stdout.write('\b \b');
          }
          continue;
        }
        if (ch >= ' ') {
          value += ch;
          stdout.write('*');
        }
      }
    };
    stdin.on('data', onData);
  });
}
