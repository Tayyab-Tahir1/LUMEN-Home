import { useEffect, useRef, useState } from 'react';

const prefersReducedMotion = (): boolean =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function'
  && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Smoothly interpolates a number towards `target` (ease-out cubic) so values fed at 4 Hz never jump.
 * With reduced motion the value snaps on the next frame.
 */
export function useTween(target: number, durationMs = 250): number {
  const [value, setValue] = useState(target);
  const current = useRef(target);

  useEffect(() => {
    const from = current.current;
    const instant = prefersReducedMotion() || !Number.isFinite(from) || !Number.isFinite(target) || from === target;
    let raf = 0;
    let start: number | null = null;
    const frame = (t: number): void => {
      start ??= t;
      const k = instant ? 1 : Math.min(1, (t - start) / durationMs);
      const eased = 1 - (1 - k) ** 3;
      const v = k >= 1 ? target : from + (target - from) * eased;
      current.current = v;
      setValue(v);
      if (k < 1) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [target, durationMs]);

  return value;
}
