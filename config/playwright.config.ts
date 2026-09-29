import { fileURLToPath } from 'node:url';
import { defineConfig, devices } from '@playwright/test';

const PORT = 8090;
// testDir/outputDir/webServer.cwd are resolved by Playwright relative to this config file's own directory
// (config/), so every repo-root-relative path here is spelled with a leading `../`.
const root = fileURLToPath(new URL('..', import.meta.url));

export default defineConfig({
  testDir: '../tests/e2e',
  outputDir: '../.cache/test-results',
  timeout: 30_000,
  expect: { timeout: 5_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'node .build/server.mjs',
    cwd: root,
    url: `http://localhost:${PORT}/healthz`,
    env: { PORT: String(PORT) },
    reuseExistingServer: false,
    timeout: 30_000,
    stdout: 'ignore',
    stderr: 'pipe',
  },
});
