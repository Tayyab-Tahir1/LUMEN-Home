// Toast queue shared by the desktop app: command acks/errors, new alerts and grid state changes.
import { create } from 'zustand';

export type ToastTone = 'info' | 'good' | 'warn' | 'crit';

export interface Toast {
  id: number;
  tone: ToastTone;
  title: string;
  text?: string;
  /** Wall ms after which it auto-dismisses. */
  ttl_ms: number;
}

interface ToastState {
  toasts: Toast[];
  push: (t: Omit<Toast, 'id' | 'ttl_ms'> & { ttl_ms?: number }) => number;
  dismiss: (id: number) => void;
}

/** M2: at most 2 toasts on screen at once — a top-centre stack is compact, not a growing pile. */
const MAX_VISIBLE = 2;
let nextId = 1;

export const useToasts = create<ToastState>()((set) => ({
  toasts: [],
  push: (t) => {
    const id = nextId++;
    // M2: an alert (crit — outage, grid down) stays until the household dismisses it; everything else
    // (info/good/warn) clears itself after 5 s so the stack does not linger over the page underneath.
    const toast: Toast = { ttl_ms: t.tone === 'crit' ? Infinity : 5000, ...t, id };
    set((s) => ({ toasts: [...s.toasts, toast].slice(-MAX_VISIBLE) }));
    return id;
  },
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) })),
}));

export const pushToast = (t: Omit<Toast, 'id' | 'ttl_ms'> & { ttl_ms?: number }): number => useToasts.getState().push(t);
