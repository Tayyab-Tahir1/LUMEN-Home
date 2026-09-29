// Dedicated server logger: plain lines to stdout/stderr, one place to silence output in tests.
export interface Logger {
  info(message: string): void;
  warn(message: string): void;
  error(message: string, err?: unknown): void;
  /** Multi-line block written verbatim (startup banner). */
  block(text: string): void;
}

const errText = (err: unknown): string => (err instanceof Error ? err.message : err === undefined ? '' : String(err));

export const consoleLogger: Logger = {
  info: (m) => process.stdout.write(`${m}\n`),
  warn: (m) => process.stderr.write(`${m}\n`),
  error: (m, err) => process.stderr.write(`${m}${err === undefined ? '' : `: ${errText(err)}`}\n`),
  block: (t) => process.stdout.write(`${t}\n`),
};

export const silentLogger: Logger = {
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
  block: () => undefined,
};
