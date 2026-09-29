// Bundles the server (and everything it imports) into one self-contained .build/server.mjs.
// Build-freshness bookkeeping (the launcher's staleness fingerprint) lives entirely in scripts/launch.mjs, which
// wraps the whole `npm run build` (this script plus `vite build`) — not here, so a source edited mid-build is
// still caught. Running `npm run build` directly (CI, or by hand) is safe; it just skips writing that stamp.
import { build } from 'esbuild';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

await build({
  absWorkingDir: root,
  entryPoints: ['src/server/index.ts'],
  outfile: '.build/server.mjs',
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  // vite is only imported by `--dev`; the ws native add-ons are optional speed-ups
  external: ['vite', 'bufferutil', 'utf-8-validate'],
  banner: {
    js: "import { createRequire as __lumenRequire } from 'node:module'; const require = __lumenRequire(import.meta.url);",
  },
  legalComments: 'none',
  logLevel: 'warning',
});
