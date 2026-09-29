// SVG geometry shared by the Energy and Bill charts: bars with one rounded data-end, label spreading, tooltip x.

export type RoundEnd = 'top' | 'bottom' | 'left' | 'right' | 'none';

const f = (v: number): string => String(Math.round(v * 100) / 100);

/**
 * A bar with a rounded data-end and square corners at the baseline (dataviz mark spec).
 * The radius shrinks to fit thin or short bars; zero or negative sizes give an empty path.
 */
export function barPath(x: number, y: number, w: number, h: number, r: number, end: RoundEnd): string {
  if (!(w > 0) || !(h > 0)) return '';
  const vertical = end === 'top' || end === 'bottom';
  const rr = end === 'none' ? 0 : Math.max(0, Math.min(r, vertical ? w / 2 : h / 2, vertical ? h : w));
  const x1 = x + w;
  const y1 = y + h;
  if (rr === 0) return `M${f(x)},${f(y)}H${f(x1)}V${f(y1)}H${f(x)}Z`;
  const a = `A${f(rr)},${f(rr)} 0 0 1`;
  switch (end) {
    case 'top':
      return `M${f(x)},${f(y1)}V${f(y + rr)}${a} ${f(x + rr)},${f(y)}H${f(x1 - rr)}${a} ${f(x1)},${f(y + rr)}V${f(y1)}Z`;
    case 'bottom':
      return `M${f(x)},${f(y)}H${f(x1)}V${f(y1 - rr)}${a} ${f(x1 - rr)},${f(y1)}H${f(x + rr)}${a} ${f(x)},${f(y1 - rr)}Z`;
    case 'right':
      return `M${f(x)},${f(y)}H${f(x1 - rr)}${a} ${f(x1)},${f(y + rr)}V${f(y1 - rr)}${a} ${f(x1 - rr)},${f(y1)}H${f(x)}Z`;
    default:
      return `M${f(x1)},${f(y)}V${f(y1)}H${f(x + rr)}${a} ${f(x)},${f(y1 - rr)}V${f(y + rr)}${a} ${f(x + rr)},${f(y)}Z`;
  }
}

/**
 * Nudges label centres apart so no two are closer than `gap`, keeping them inside [lo, hi].
 * Input must be sorted ascending; the order is preserved.
 */
export function spreadLabels(centres: readonly number[], gap: number, lo: number, hi: number): number[] {
  const out = [...centres];
  for (let i = 0; i < out.length; i++) {
    const prev = i > 0 ? out[i - 1]! + gap : lo;
    out[i] = Math.max(out[i]!, prev);
  }
  for (let i = out.length - 1; i >= 0; i--) {
    const next = i < out.length - 1 ? out[i + 1]! - gap : hi;
    out[i] = Math.min(out[i]!, next);
  }
  return out;
}

/** Left edge for a floating tooltip beside `anchorX`, flipped to the left side near the right edge. */
export function tooltipLeft(anchorX: number, tipWidth: number, containerWidth: number, offset = 14): number {
  const right = anchorX + offset;
  if (right + tipWidth <= containerWidth) return right;
  return Math.max(0, anchorX - offset - tipWidth);
}
