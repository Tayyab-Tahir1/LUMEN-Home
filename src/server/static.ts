// Static file serving for the built web app with SPA fallback for client-side routes.
import fs from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import { pipeline } from 'node:stream';

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.mp4': 'video/mp4',
};

function sendFile(res: ServerResponse, file: string, stat: fs.Stats, cache: string, head: boolean): void {
  res.writeHead(200, {
    'Content-Type': MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream',
    'Content-Length': stat.size,
    'Cache-Control': cache,
  });
  if (head) {
    res.end();
    return;
  }
  // `.pipe()` alone leaves the source stream's 'error' unhandled: a file vanishing between stat and open (e.g.
  // another worker's `npm run build` running while this server is up) would throw and take the process down.
  // `pipeline` wires up error handling for us and just tears the connection down instead.
  pipeline(fs.createReadStream(file), res, (err) => {
    if (err && !res.headersSent) {
      res.statusCode = 500;
      res.end();
    }
  });
}

function statFile(file: string): fs.Stats | null {
  try {
    const st = fs.statSync(file);
    return st.isFile() ? st : null;
  } catch {
    return null;
  }
}

/** Serves `webDir`; unknown extension-less paths get index.html so the client router can take over. */
export function serveStatic(webDir: string, req: IncomingMessage, res: ServerResponse, pathname: string): void {
  const head = req.method === 'HEAD';
  if (req.method !== 'GET' && !head) {
    res.writeHead(405, { Allow: 'GET, HEAD' }).end();
    return;
  }
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    res.writeHead(400).end();
    return;
  }
  const root = path.resolve(webDir);
  const file = path.resolve(root, `.${path.posix.normalize(`/${decoded}`)}`);
  if (decoded.includes('\0') || (file !== root && !file.startsWith(root + path.sep))) {
    res.writeHead(404).end();
    return;
  }
  const st = statFile(file);
  if (st) {
    const cache = pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache';
    sendFile(res, file, st, cache, head);
    return;
  }
  if (path.extname(decoded) !== '') {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found');
    return;
  }
  const index = path.join(root, 'index.html');
  const indexStat = statFile(index);
  if (!indexStat) {
    res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8' })
      .end('Lumen Home has not been built yet. Run "npm run build" (or start it with the Start Lumen launcher).');
    return;
  }
  sendFile(res, index, indexStat, 'no-cache', head);
}
