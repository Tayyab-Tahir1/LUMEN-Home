import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createRequestHandler } from '../../src/server/http';
import { silentLogger } from '../../src/server/log';

let server: http.Server;
let base: string;
let webDir: string;

beforeAll(async () => {
  webDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lumen-web-'));
  fs.writeFileSync(path.join(webDir, 'index.html'), '<!doctype html><title>Lumen Home</title>');
  fs.mkdirSync(path.join(webDir, 'assets'));
  fs.writeFileSync(path.join(webDir, 'assets', 'app-123.js'), 'export {};');
  const handler = createRequestHandler({
    webDir,
    version: '9.9.9',
    clientCount: () => 3,
    urls: () => ({ port: 8080, primary: null, urls: [] }),
    log: silentLogger,
  });
  server = http.createServer(handler);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  fs.rmSync(webDir, { recursive: true, force: true });
});

describe('http routes', () => {
  it('reports health with version and client count', async () => {
    const res = await fetch(`${base}/healthz`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, version: '9.9.9', clients: 3 });
  });

  it('lists reachable URLs', async () => {
    const res = await fetch(`${base}/api/urls`);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ port: 8080, urls: [] });
  });

  it('keeps POST /api/chat as a 501 placeholder', async () => {
    const res = await fetch(`${base}/api/chat`, { method: 'POST', body: '{}' });
    expect(res.status).toBe(501);
  });

  it.each(['/', '/m', '/m/backup', '/console', '/connect', '/energy', '/bill'])('serves the app shell for %s', async (p) => {
    const res = await fetch(`${base}${p}`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/html');
    expect(await res.text()).toContain('Lumen Home');
  });

  it('serves hashed assets with long-lived caching', async () => {
    const res = await fetch(`${base}/assets/app-123.js`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('javascript');
    expect(res.headers.get('cache-control')).toContain('immutable');
  });

  it('returns 404 for missing files and unknown API routes', async () => {
    expect((await fetch(`${base}/assets/missing.js`)).status).toBe(404);
    expect((await fetch(`${base}/api/nope`)).status).toBe(404);
  });

  it('never serves files outside the web directory', async () => {
    const res = await fetch(`${base}/..%2f..%2fetc%2fpasswd`);
    expect(await res.text()).not.toMatch(/root:/);
    const res2 = await fetch(`${base}/assets/..%2f..%2f..%2fpackage.json`);
    expect(res2.status).toBe(404);
    expect(await res2.text()).not.toContain('"name"');
  });
});
