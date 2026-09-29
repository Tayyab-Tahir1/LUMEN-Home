// Tests the server entry point's pure helpers only. `src/server/index.ts` guards its `main()` call behind
// `isMain()` (true only when it's the process entry point, e.g. `node .build/server.mjs`), so importing it here
// never starts a real server or installs global crash handlers as a side effect of the import itself.
import { describe, expect, it } from 'vitest';
import { applyEnvLocal, installCrashHandlers } from '../../src/server/index';
import type { Logger } from '../../src/server/log';

function fakeLogger(): Logger & { infos: string[]; warns: string[]; errors: Array<{ message: string; err: unknown }> } {
  const infos: string[] = [];
  const warns: string[] = [];
  const errors: Array<{ message: string; err: unknown }> = [];
  return {
    infos,
    warns,
    errors,
    info: (m) => infos.push(m),
    warn: (m) => warns.push(m),
    error: (m, err) => errors.push({ message: m, err }),
    block: () => undefined,
  };
}

// M5b: `.env.local` used to lose to a stale value already in the environment (`process.loadEnvFile` never
// overrides an existing variable) — a `.command` launcher runs a login shell, so an old exported
// `OPENAI_API_KEY` would silently win over a freshly pasted key in `.env.local`.
describe('applyEnvLocal (M5b)', () => {
  it('lets OPENAI_* and PORT from .env.local win over an already-set (stale) value', () => {
    const env: NodeJS.ProcessEnv = { OPENAI_API_KEY: 'stale-shell-key', OPENAI_MODEL: 'stale-model', PORT: '9999' };
    const { keyFromFile } = applyEnvLocal('OPENAI_API_KEY=fresh-file-key\nOPENAI_MODEL=gpt-6-luna\nPORT=8080\n', env);
    expect(env.OPENAI_API_KEY).toBe('fresh-file-key');
    expect(env.OPENAI_MODEL).toBe('gpt-6-luna');
    expect(env.PORT).toBe('8080');
    expect(keyFromFile).toBe(true);
  });

  it('does not override an unrelated variable already set in the environment', () => {
    const env: NodeJS.ProcessEnv = { HOST: 'shell-host' };
    applyEnvLocal('HOST=file-host\n', env);
    expect(env.HOST).toBe('shell-host');
  });

  it('fills a gap for any variable when nothing was set yet', () => {
    const env: NodeJS.ProcessEnv = {};
    const { keyFromFile } = applyEnvLocal('OPENAI_API_KEY=k\nHOST=h\n', env);
    expect(env).toMatchObject({ OPENAI_API_KEY: 'k', HOST: 'h' });
    expect(keyFromFile).toBe(true);
  });

  it('reports no key from the file when .env.local has none (existing shell value, if any, stands)', () => {
    const env: NodeJS.ProcessEnv = { OPENAI_API_KEY: 'from-shell' };
    const { keyFromFile } = applyEnvLocal('HOST=h\n', env);
    expect(keyFromFile).toBe(false);
    expect(env.OPENAI_API_KEY).toBe('from-shell'); // untouched: OPENAI_* only "wins" when the file sets it
  });
});

// H1: an uncaught exception or unhandled rejection anywhere used to crash the whole process, taking every
// connected screen down with it. installCrashHandlers logs and lets the process keep running.
describe('installCrashHandlers (H1)', () => {
  it('logs uncaught exceptions and unhandled rejections without exiting, and never dumps env values', () => {
    const logger = fakeLogger();
    const beforeUncaught = process.listeners('uncaughtException');
    const beforeRejection = process.listeners('unhandledRejection');
    installCrashHandlers(logger);
    const addedUncaught = process.listeners('uncaughtException').filter((l) => !beforeUncaught.includes(l));
    const addedRejection = process.listeners('unhandledRejection').filter((l) => !beforeRejection.includes(l));
    expect(addedUncaught).toHaveLength(1);
    expect(addedRejection).toHaveLength(1);

    try {
      process.emit('uncaughtException', new Error('boom'), 'uncaughtException');
      process.emit('unhandledRejection', new Error('rejected'), Promise.resolve());

      expect(logger.errors).toHaveLength(2);
      expect(logger.errors[0]?.message).toMatch(/uncaught exception/i);
      expect(logger.errors[0]?.err).toBeInstanceOf(Error);
      expect(logger.errors[1]?.message).toMatch(/unhandled/i);
      // Never asserted to contain any env-like value: the handlers only ever pass the log message + error object.
      expect(logger.errors.every((e) => !e.message.includes('process.env'))).toBe(true);
    } finally {
      for (const l of addedUncaught) process.removeListener('uncaughtException', l as NodeJS.UncaughtExceptionListener);
      for (const l of addedRejection) process.removeListener('unhandledRejection', l as NodeJS.UnhandledRejectionListener);
    }
  });
});
