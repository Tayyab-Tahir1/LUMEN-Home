// Tracks an element's content width so SVG charts can draw at true pixel size (crisp marks and text).
import { useCallback, useState, type RefCallback } from 'react';

export function useElementWidth<T extends Element>(): [ref: RefCallback<T>, width: number] {
  const [width, setWidth] = useState(0);
  const ref = useCallback<RefCallback<T>>((el) => {
    if (!el) return undefined;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width ?? 0;
      setWidth((prev) => (Math.abs(prev - w) < 0.5 ? prev : w));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width];
}
