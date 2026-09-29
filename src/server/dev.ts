// Development only: Vite in middleware mode on the app's own HTTP server (UI, HMR and /ws on one port).
import type { Server } from 'node:http';
import path from 'node:path';
import type { Middleware } from './http';

export async function createDevMiddleware(
  server: Server,
  root: string,
): Promise<{ middleware: Middleware; close: () => Promise<void> }> {
  const { createServer } = await import('vite');
  const vite = await createServer({
    configFile: path.join(root, 'config', 'vite.config.ts'),
    server: { middlewareMode: true, hmr: { server } },
    appType: 'spa',
  });
  return { middleware: vite.middlewares, close: () => vite.close() };
}
