// HTTP routes: health, LAN URL list, chat placeholder, then the web app (Vite in dev, .build/web in production).
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { HealthResponse, UrlsResponse } from '../shared/api';
import type { Logger } from './log';
import { serveStatic } from './static';

export type Middleware = (req: IncomingMessage, res: ServerResponse, next: (err?: unknown) => void) => void;

export interface HttpDeps {
  webDir: string;
  version: string;
  clientCount: () => number;
  urls: () => UrlsResponse;
  log: Logger;
  /** Vite dev middleware; when set it serves the web app instead of `webDir`. */
  dev?: Middleware | null;
}

const SECURITY_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'SAMEORIGIN',
};

const PROD_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self' ws: wss:",
  "object-src 'none'",
  "base-uri 'self'",
].join('; ');

function json(res: ServerResponse, status: number, body: unknown): void {
  const data = JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(data);
}

export function createRequestHandler(deps: HttpDeps): (req: IncomingMessage, res: ServerResponse) => void {
  return (req, res) => {
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.setHeader(k, v);
    let pathname: string;
    try {
      pathname = new URL(req.url ?? '/', 'http://localhost').pathname;
    } catch {
      json(res, 400, { error: 'Bad request' });
      return;
    }
    try {
      if (pathname === '/healthz') {
        const body: HealthResponse = { ok: true, version: deps.version, clients: deps.clientCount() };
        json(res, 200, body);
        return;
      }
      if (pathname === '/api/urls') {
        json(res, 200, deps.urls());
        return;
      }
      if (pathname === '/api/chat') {
        json(res, 501, { error: 'Ask Lumen runs over the live connection' });
        return;
      }
      if (pathname.startsWith('/api/')) {
        json(res, 404, { error: 'Not found' });
        return;
      }
      if (deps.dev) {
        deps.dev(req, res, () => {
          res.writeHead(404).end();
        });
        return;
      }
      res.setHeader('Content-Security-Policy', PROD_CSP);
      serveStatic(deps.webDir, req, res, pathname);
    } catch (err) {
      deps.log.error(`Request failed for ${pathname}`, err);
      if (!res.headersSent) json(res, 500, { error: 'Something went wrong' });
      else res.end();
    }
  };
}
