import { useState } from 'react';

export interface LocalValue<T> {
  value: T;
  /** Show `v` until the server value moves away from what it was when editing started. */
  set: (v: T) => void;
  /** Drop the local edit (e.g. after an error) and show the server value again. */
  clear: () => void;
}

/**
 * Optimistic control value: a local edit wins while the server still reports the value it had when the edit began;
 * as soon as the server value changes (our ack echoed back, or someone else changed it) the server wins.
 */
export function useLocalValue<T>(server: T): LocalValue<T> {
  const [local, setLocal] = useState<{ value: T; base: T } | null>(null);
  const live = local !== null && Object.is(server, local.base);
  return {
    value: live ? local.value : server,
    set: (v) => setLocal({ value: v, base: live ? local.base : server }),
    clear: () => setLocal(null),
  };
}
