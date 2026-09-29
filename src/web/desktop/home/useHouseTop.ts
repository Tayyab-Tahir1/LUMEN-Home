// Keeps the house's badges clear of the hero captions. The badges hang above the house frame, and the headline's
// height depends on its text and the window, so this measures instead of guessing: it pushes the house down until
// no badge sits under a caption, and starts again from the default whenever the hero or a caption changes size.
import { useEffect, useState, type RefObject } from 'react';
import { clearance } from './badgeClearance';

/** The house's default top offset in the hero, px. */
export const HOUSE_TOP = 70;
/** Never give up more than this share of the hero to the captions. */
const MAX_SHARE = 0.42;
/** Settle steps after each change: the house re-fits asynchronously, so each step re-measures. */
const STEPS = 8;
const STEP_MS = 60;

const boxes = (root: Element, selector: string): DOMRect[] => [...root.querySelectorAll(selector)].map((e) => e.getBoundingClientRect());

export function useHouseTop(hero: RefObject<HTMLElement | null>, captionsKey: string): number {
  const [top, setTop] = useState(HOUSE_TOP);
  useEffect(() => {
    const el = hero.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let steps = 0;
    const fit = (): void => {
      const need = clearance(boxes(el, '.fh-badge'), boxes(el, '[data-hero-caption]'));
      const max = Math.round(el.clientHeight * MAX_SHARE);
      if (need > 0.5) setTop((t) => Math.min(max, t + Math.ceil(need)));
      if (++steps < STEPS) timer = setTimeout(fit, STEP_MS);
    };
    // Start again from the default when the hero resizes or a caption gets shorter (the badges may move back up);
    // a taller caption only needs another fit.
    const heights = new Map<Element, number>();
    const settle = (reset: boolean): void => {
      clearTimeout(timer);
      steps = 0;
      if (reset) setTop(HOUSE_TOP);
      timer = setTimeout(fit, STEP_MS);
    };
    const ro = new ResizeObserver((entries) => {
      let reset = false;
      for (const e of entries) {
        const h = e.contentRect.height;
        const before = heights.get(e.target);
        heights.set(e.target, h);
        if (e.target === el || before === undefined || h < before - 0.5) reset = true;
      }
      settle(reset);
    });
    ro.observe(el);
    for (const c of el.querySelectorAll('[data-hero-caption]')) ro.observe(c);
    return () => {
      ro.disconnect();
      clearTimeout(timer);
    };
  }, [hero, captionsKey]);
  return top;
}
