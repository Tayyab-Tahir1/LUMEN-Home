// Shows the value the user just picked until the home's echo arrives. The server acks a command before the next
// slow-state broadcast, so without this a toggle would flick back for a moment after the ack.
import { useCallback, useRef, useState } from 'react';

/** How long a confirmed choice is held while the settings echo travels back. */
const ECHO_HOLD_MS = 1200;

export interface HeldValue<T> {
  /** The value to render: the held choice while one is in flight, else the live value. */
  shown: T;
  /** Holds `v` on screen and returns a token for `release`. */
  hold: (v: T) => number;
  /** Lets go of the held value: after the echo delay on success, at once on failure (reverting the control). */
  release: (token: number, ok: boolean) => void;
}

export function useHeldValue<T>(live: T): HeldValue<T> {
  const [held, setHeld] = useState<{ v: T; token: number } | null>(null);
  const counter = useRef(0);
  const hold = useCallback((v: T): number => {
    counter.current += 1;
    const token = counter.current;
    setHeld({ v, token });
    return token;
  }, []);
  const release = useCallback((token: number, ok: boolean): void => {
    const drop = (): void => setHeld((h) => (h && h.token === token ? null : h));
    if (ok) window.setTimeout(drop, ECHO_HOLD_MS);
    else drop();
  }, []);
  return { shown: held ? held.v : live, hold, release };
}
