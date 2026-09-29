const BASE_DELAY_MS = 500;
const MAX_DELAY_MS = 8_000;

/** Reconnect delay: 0.5 s, 1 s, 2 s, 4 s, 8 s, 8 s … (attempt is 0-indexed). */
export function backoffDelayMs(attempt: number): number {
  return Math.min(BASE_DELAY_MS * 2 ** Math.max(0, attempt), MAX_DELAY_MS);
}
