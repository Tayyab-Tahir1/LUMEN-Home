// Which detail drawer is open. Objects: 'pv' | 'battery' | 'ev' | 'grid' | 'home' | an appliance id.
import { create } from 'zustand';

interface DrawerState {
  objectId: string | null;
  open: (objectId: string) => void;
  close: () => void;
}

export const useDrawer = create<DrawerState>()((set) => ({
  objectId: null,
  open: (objectId) => set({ objectId }),
  close: () => set({ objectId: null }),
}));

export const openDrawer = (objectId: string): void => useDrawer.getState().open(objectId);

export type DrawerKind = 'pv' | 'battery' | 'ev' | 'grid' | 'home';

/** Energy objects open their own drawer; anything else is an appliance and opens Home focused on it. */
export function drawerKindOf(objectId: string): { kind: DrawerKind; focus: string | null } {
  if (objectId === 'pv' || objectId === 'battery' || objectId === 'ev' || objectId === 'grid' || objectId === 'home') {
    return { kind: objectId, focus: null };
  }
  return { kind: 'home', focus: objectId };
}
