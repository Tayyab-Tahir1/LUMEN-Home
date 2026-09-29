// Single-slot alert banner state, shared the same way ../../components/ui/toast.ts shares toasts: a small
// zustand store that an effect pushes into and the banner component reads from.
import { create } from 'zustand';

export type AlertTone = 'crit' | 'good' | 'warn';

export interface OutageAlert {
  tone: AlertTone;
  title: string;
  text: string;
  /** A grid-down alert stays until the grid returns or the household dismisses it; others auto-dismiss. */
  sticky: boolean;
}

interface AlertState {
  alert: OutageAlert | null;
  show: (a: OutageAlert) => void;
  dismiss: () => void;
}

export const useAlertStore = create<AlertState>()((set) => ({
  alert: null,
  show: (a) => set({ alert: a }),
  dismiss: () => set({ alert: null }),
}));

export const showAlert = (a: OutageAlert): void => useAlertStore.getState().show(a);
export const dismissAlert = (): void => useAlertStore.getState().dismiss();
