// H1: a file stream that errors after headers are sent must never crash the process (fs.createReadStream(file)
// .pipe(res) leaves the source's 'error' unhandled — Node throws it as an uncaught exception when nothing else
// is listening). We install our own uncaughtException listener so a regression is caught here, not by crashing
// the whole test run: with the bug, this listener fires; with the fix (stream.pipeline), it never does.
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { serveStatic } from '../../src/server/static';

let webDir: string;
let server: http.Server;
let base: string;

beforeEach(async () => {
  webDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lumen-static-'));
  fs.writeFileSync(path.join(webDir, 'index.html'), '<!doctype html><title>Lumen Home</title>');
  fs.writeFileSync(path.join(webDir, 'app.js'), 'export {};');
  server = http.createServer((req, res) => {
    const pathname = new URL(req.url ?? '/', 'http://localhost').pathname;
    serveStatic(webDir, req, res, pathname);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterEach(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  fs.rmSync(webDir, { recursive: true, force: true });
  vi.restoreAllMocks();
});

describe('serveStatic stream errors', () => {
  it('never leaks an unhandled stream error to the process, and the server stays up', async () => {
    const spy = vi.spyOn(fs, 'createReadStream').mockImplementation(() => {
      const stream = new PassThrough();
      process.nextTick(() => stream.emit('error', new Error('boom: file vanished mid-stream')));
      return stream as unknown as fs.ReadStream;
    });

    const uncaught: unknown[] = [];
    const onUncaught = (err: unknown): void => {
      uncaught.push(err);
    };
    process.on('uncaughtException', onUncaught);

    try {
      await fetch(`${base}/app.js`).catch(() => undefined);
      // give the pipeline's error callback (scheduled via process.nextTick above) a turn to run.
      await new Promise((resolve) => setTimeout(resolve, 20));
    } finally {
      process.off('uncaughtException', onUncaught);
    }

    expect(uncaught).toEqual([]);
    spy.mockRestore();

    // the server must still answer normal requests afterwards, no crash, no leaked fd/hang.
    const res2 = await fetch(`${base}/index.html`);
    expect(res2.status).toBe(200);
    expect(await res2.text()).toContain('Lumen Home');
  });
});
