// Swipe-down-to-dismiss for the phone's bottom sheets. The shared Drawer component is not ours to edit, so this
// listens at the document level: a drag that starts on an open sheet's header (the grabber zone) moves the sheet
// with the finger, fades the backdrop, and on release either dismisses it or springs it back.
import { useEffect } from 'react';
import { sheetDragOffset, shouldDismissSheet } from './sheetGesture';

const SHEET = '.mobile-sheet-scope .lumen-drawer';
const INTERACTIVE = 'button, a, input, select, textarea, [role="button"], [role="radio"], [role="switch"]';
const EXIT_MS = 200;

interface Drag {
  sheet: HTMLElement;
  scrim: HTMLElement | null;
  pointerId: number;
  startY: number;
  lastY: number;
  lastT: number;
  vy: number;
  height: number;
}

function startDrag(e: PointerEvent): Drag | null {
  const target = e.target instanceof Element ? e.target : null;
  const sheet = target?.closest<HTMLElement>(SHEET);
  const header = target?.closest<HTMLElement>(`${SHEET} > header`);
  if (!target || !sheet || !header || target.closest(INTERACTIVE)) return null;
  // Still sliding in: the entrance animation would override the drag's transform.
  if (typeof sheet.getAnimations === 'function' && sheet.getAnimations().length > 0) return null;
  // Keep receiving the gesture even if the pointer leaves the header or the window.
  header.setPointerCapture?.(e.pointerId);
  const prev = sheet.previousElementSibling;
  const scrim = prev instanceof HTMLElement && prev.classList.contains('lumen-scrim') ? prev : null;
  sheet.style.transition = 'none';
  if (scrim) scrim.style.transition = 'none';
  return { sheet, scrim, pointerId: e.pointerId, startY: e.clientY, lastY: e.clientY, lastT: e.timeStamp, vy: 0, height: Math.max(1, sheet.getBoundingClientRect().height) };
}

/** Springs the sheet back, or slides it out and returns true so the caller can close it once it is gone. */
function settle(drag: Drag, dismiss: boolean): boolean {
  const { sheet, scrim } = drag;
  const ease = dismiss ? `${EXIT_MS}ms cubic-bezier(0.4, 0, 1, 1)` : '300ms var(--ease-out-expo)';
  sheet.style.transition = `transform ${ease}`;
  sheet.style.transform = dismiss ? 'translateY(100%)' : '';
  if (scrim) {
    scrim.style.transition = `opacity ${ease}`;
    scrim.style.opacity = dismiss ? '0' : '';
  }
  return dismiss;
}

/** `onDismiss` closes the sheet; `currentSheet` names the open one, so a slide-out that finishes after the user
 *  already opened another sheet never closes the new one. */
export function useSheetSwipe(onDismiss: () => void, currentSheet: () => string | null): void {
  useEffect(() => {
    let drag: Drag | null = null;
    let exitTimer: number | undefined;
    const down = (e: PointerEvent): void => {
      window.clearTimeout(exitTimer);
      drag = startDrag(e);
    };
    const move = (e: PointerEvent): void => {
      if (!drag || e.pointerId !== drag.pointerId) return;
      if (e.pointerType === 'mouse' && e.buttons === 0) {
        up(e);
        return;
      }
      const dt = Math.max(1, e.timeStamp - drag.lastT);
      drag.vy = (e.clientY - drag.lastY) / dt;
      drag.lastY = e.clientY;
      drag.lastT = e.timeStamp;
      const dy = e.clientY - drag.startY;
      drag.sheet.style.transform = `translateY(${sheetDragOffset(dy)}px)`;
      if (drag.scrim) drag.scrim.style.opacity = String(1 - Math.max(0, dy) / drag.height);
    };
    const up = (e: PointerEvent): void => {
      if (!drag || e.pointerId !== drag.pointerId) return;
      const released = drag;
      const dy = e.clientY - drag.startY;
      const dismiss = e.type === 'pointerup' && shouldDismissSheet({ dy, vy: drag.vy, height: drag.height });
      drag = null;
      if (!settle(released, dismiss)) return;
      const open = currentSheet();
      exitTimer = window.setTimeout(() => {
        if (currentSheet() === open) onDismiss();
      }, EXIT_MS - 20);
    };
    document.addEventListener('pointerdown', down);
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', up);
    document.addEventListener('pointercancel', up);
    return () => {
      window.clearTimeout(exitTimer);
      document.removeEventListener('pointerdown', down);
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', up);
      document.removeEventListener('pointercancel', up);
    };
  }, [onDismiss, currentSheet]);
}
