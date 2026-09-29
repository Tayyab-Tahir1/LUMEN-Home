import { useEffect, useState, type RefObject } from 'react';

/** Live `prefers-reduced-motion: reduce`. */
export function useReducedMotion(): boolean {
  const query = '(prefers-reduced-motion: reduce)';
  const get = (): boolean => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(query).matches;
  const [reduced, setReduced] = useState(get);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia(query);
    const on = (): void => setReduced(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return reduced;
}

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
  /** True when the container had no height of its own and the box follows the width. */
  byWidth: boolean;
}

/** Largest box of the given aspect ratio that fits the element (object-fit: contain), centred. */
export function useContainBox(ref: RefObject<HTMLElement | null>, ratio: number): Box {
  const [box, setBox] = useState<Box>({ left: 0, top: 0, width: 0, height: 0, byWidth: false });
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    let byWidth: boolean | null = null;
    const measure = (): void => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (w <= 0) return;
      byWidth ??= h < 40;
      if (byWidth) {
        setBox({ left: 0, top: 0, width: w, height: w / ratio, byWidth: true });
        return;
      }
      const width = Math.min(w, h * ratio);
      const height = width / ratio;
      setBox({ left: (w - width) / 2, top: (h - height) / 2, width, height, byWidth: false });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref, ratio]);
  return box;
}
