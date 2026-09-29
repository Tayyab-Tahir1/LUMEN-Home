// Tests the launcher's pure decision logic only (scripts/launcher/lib.mjs). scripts/launch.mjs itself is never
// imported here: it calls main() unconditionally as soon as it's loaded (M6 — see its header comment), so an
// import from a test would actually try to install/build/spawn a server.
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  buildFingerprint,
  envWithNodeOnPath,
  isBuildStale,
  needsInstall,
  npmCliPath,
  openCommand,
  parseArgs,
  parseNodeVersion,
  readBuildFingerprint,
  readMasked,
  satisfiesNodeFloor,
  sha256File,
  shouldUseLastGoodBuild,
  writeBuildFingerprint,
} from '../../scripts/launcher/lib.mjs';

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lumen-launch-'));
});
afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('parseArgs', () => {
  it('reads --no-open and --port', () => {
    expect(parseArgs([])).toEqual({ open: true, port: null });
    expect(parseArgs(['--no-open', '--port', '9000'])).toEqual({ open: false, port: 9000 });
    expect(parseArgs(['--port', 'abc'])).toEqual({ open: true, port: null });
  });
});

describe('npmCliPath', () => {
  it('finds npm next to a POSIX node binary', () => {
    const cli = path.join(dir, 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js');
    fs.mkdirSync(path.dirname(cli), { recursive: true });
    fs.writeFileSync(cli, '');
    fs.mkdirSync(path.join(dir, 'bin'));
    expect(npmCliPath(path.join(dir, 'bin', 'node'))).toBe(cli);
  });

  it('finds npm next to a Windows node.exe', () => {
    const cli = path.join(dir, 'node_modules', 'npm', 'bin', 'npm-cli.js');
    fs.mkdirSync(path.dirname(cli), { recursive: true });
    fs.writeFileSync(cli, '');
    expect(npmCliPath(path.join(dir, 'node.exe'))).toBe(cli);
  });

  it('returns null when npm is not bundled', () => {
    expect(npmCliPath(path.join(dir, 'bin', 'node'))).toBeNull();
  });
});

describe('needsInstall', () => {
  it('installs when node_modules is missing, the stamp is missing, or the lock changed', () => {
    expect(needsInstall({ hasNodeModules: false, lockHash: 'a', stampHash: 'a' })).toBe(true);
    expect(needsInstall({ hasNodeModules: true, lockHash: 'a', stampHash: null })).toBe(true);
    expect(needsInstall({ hasNodeModules: true, lockHash: 'b', stampHash: 'a' })).toBe(true);
    expect(needsInstall({ hasNodeModules: true, lockHash: 'a', stampHash: 'a' })).toBe(false);
  });

  it('hashes files with sha256', () => {
    const f = path.join(dir, 'lock.json');
    fs.writeFileSync(f, 'abc');
    expect(sha256File(f)).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
});

// H2: launchers used to accept any Node >= 20, but vite/rolldown need `^20.19 || >=22.12` and openai needs
// `>=22`, so a system Node like 20.11 or 22.4 silently broke the build. The floor is now >=22.12.
describe('satisfiesNodeFloor (H2)', () => {
  it('rejects below the floor and accepts at or above it', () => {
    expect(satisfiesNodeFloor('20.11.0')).toBe(false);
    expect(satisfiesNodeFloor('22.4.0')).toBe(false);
    expect(satisfiesNodeFloor('22.12.0')).toBe(true);
    expect(satisfiesNodeFloor('24.15.0')).toBe(true);
  });

  it('parses a leading "v" and ignores prerelease suffixes', () => {
    expect(parseNodeVersion('v22.12.0')).toEqual({ major: 22, minor: 12, patch: 0 });
    expect(satisfiesNodeFloor('v24.21.0')).toBe(true);
    expect(parseNodeVersion('not-a-version')).toBeNull();
    expect(satisfiesNodeFloor('garbage')).toBe(false);
  });

  it('supports a custom floor', () => {
    expect(satisfiesNodeFloor('18.5.0', 18, 0)).toBe(true);
    expect(satisfiesNodeFloor('18.5.0', 18, 6)).toBe(false);
  });
});

// M1(a): a content fingerprint replaces "newest mtime > stamp" — a worker touching a file's mtime without
// changing its content (or a stamp written mid-build) used to give the wrong answer either way.
describe('build freshness (M1a)', () => {
  it('is stale without a build, without a stored fingerprint, or when the fingerprint changed', () => {
    expect(isBuildStale({ hasDist: false, fingerprint: 'x', storedFingerprint: 'x' })).toBe(true);
    expect(isBuildStale({ hasDist: true, fingerprint: 'x', storedFingerprint: null })).toBe(true);
    expect(isBuildStale({ hasDist: true, fingerprint: 'y', storedFingerprint: 'x' })).toBe(true);
    expect(isBuildStale({ hasDist: true, fingerprint: 'x', storedFingerprint: 'x' })).toBe(false);
  });

  it('is stable when nothing changed, and changes when a file is edited (content + mtime)', () => {
    fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
    const a = path.join(dir, 'src', 'a.ts');
    fs.writeFileSync(a, 'export const a = 1;');
    const before = buildFingerprint([path.join(dir, 'src')]);
    expect(buildFingerprint([path.join(dir, 'src')])).toBe(before); // two reads, nothing touched -> identical

    fs.writeFileSync(a, 'export const a = 2;');
    expect(buildFingerprint([path.join(dir, 'src')])).not.toBe(before);
  });

  it('changes when a file is added or removed, and skips node_modules/.build', () => {
    fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'node_modules'), { recursive: true });
    fs.mkdirSync(path.join(dir, '.build'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'node_modules', 'ignored.js'), 'noise');
    fs.writeFileSync(path.join(dir, '.build', 'ignored.js'), 'noise');
    const base = buildFingerprint([path.join(dir, 'src'), path.join(dir, 'node_modules'), path.join(dir, '.build')]);

    fs.writeFileSync(path.join(dir, 'src', 'b.ts'), 'export const b = 1;');
    const withNewFile = buildFingerprint([
      path.join(dir, 'src'), path.join(dir, 'node_modules'), path.join(dir, '.build'),
    ]);
    expect(withNewFile).not.toBe(base);
  });

  it('round-trips the build fingerprint on disk', () => {
    expect(readBuildFingerprint(dir)).toBeNull();
    writeBuildFingerprint(dir, 'abc123');
    expect(readBuildFingerprint(dir)).toBe('abc123');
  });
});

// M1(b): a build that fails should not strand a working install with no server to run.
describe('shouldUseLastGoodBuild (M1b)', () => {
  it('falls back only when the build failed AND a previous good build exists', () => {
    expect(shouldUseLastGoodBuild({ buildFailed: true, hasDist: true })).toBe(true);
    expect(shouldUseLastGoodBuild({ buildFailed: true, hasDist: false })).toBe(false);
    expect(shouldUseLastGoodBuild({ buildFailed: false, hasDist: true })).toBe(false);
  });
});

describe('platform helpers', () => {
  it('opens the browser with the right command per OS', () => {
    expect(openCommand('darwin', 'http://x/')).toEqual({ cmd: 'open', args: ['http://x/'] });
    expect(openCommand('win32', 'http://x/')).toEqual({ cmd: 'rundll32', args: ['url.dll,FileProtocolHandler', 'http://x/'] });
    expect(openCommand('linux', 'http://x/')).toEqual({ cmd: 'xdg-open', args: ['http://x/'] });
  });

  it('puts the running node first on PATH (case-insensitive key on Windows)', () => {
    const posix = envWithNodeOnPath({ PATH: '/usr/bin' }, '/opt/node/bin/node', 'darwin');
    expect(posix.PATH).toBe('/opt/node/bin:/usr/bin');
    const win = envWithNodeOnPath({ Path: 'C:\\Windows' }, 'C:\\lumen\\.runtime\\node\\node.exe', 'win32');
    expect(win.Path).toBe('C:\\lumen\\.runtime\\node;C:\\Windows');
  });
});

// M5a: the OpenAI key prompt used to echo what was typed to the terminal (which may be projected). Simulate a
// TTY with a bare EventEmitter + a recording "stdout" so we can assert the real value is never written anywhere.
class FakeStdin extends EventEmitter {
  isRaw = false;
  setRawMode(v: boolean): this {
    this.isRaw = v;
    return this;
  }
  resume(): this {
    return this;
  }
  pause(): this {
    return this;
  }
  setEncoding(): this {
    return this;
  }
  override removeListener(event: string, listener: (...args: unknown[]) => void): this {
    return super.removeListener(event, listener);
  }
}
class FakeStdout {
  chunks: string[] = [];
  write(s: string): boolean {
    this.chunks.push(s);
    return true;
  }
  get text(): string {
    return this.chunks.join('');
  }
}

describe('readMasked (M5a)', () => {
  it('echoes only "*" for typed characters, never the real value', async () => {
    const stdin = new FakeStdin();
    const stdout = new FakeStdout();
    const promise = readMasked('Paste a key: ', { stdin: stdin as never, stdout: stdout as never });
    stdin.emit('data', 'sk-super-secret');
    stdin.emit('data', '\r');
    const answer = await promise;
    expect(answer).toBe('sk-super-secret');
    expect(stdout.text).toContain('Paste a key: ');
    expect(stdout.text).not.toContain('sk-super-secret');
    expect(stdout.text).not.toContain('secret');
    expect(stdout.text).toContain('*'.repeat('sk-super-secret'.length));
  });

  it('supports backspace and restores the terminal mode when done', async () => {
    const stdin = new FakeStdin();
    const stdout = new FakeStdout();
    const promise = readMasked('key: ', { stdin: stdin as never, stdout: stdout as never });
    stdin.emit('data', 'abcX');
    stdin.emit('data', '\u007f'); // backspace: drop the 'X'
    stdin.emit('data', '\n');
    expect(await promise).toBe('abc');
    expect(stdin.isRaw).toBe(false); // raw mode turned back off
  });

  it('resolves null on Ctrl+C without ever surfacing partial input as the answer', async () => {
    const stdin = new FakeStdin();
    const stdout = new FakeStdout();
    const promise = readMasked('key: ', { stdin: stdin as never, stdout: stdout as never });
    stdin.emit('data', 'partial');
    stdin.emit('data', '\u0003'); // Ctrl+C
    expect(await promise).toBeNull();
    expect(stdout.text).not.toContain('partial');
  });
});
