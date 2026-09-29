// Number/unit split used by <Num>.
const NUMERIC = /[−+-]?[€₴]?\d[\d.,]*/g;

/** Splits a formatted value like "3.4 kW" or "14 h 20 min" into number and unit runs. */
export function splitUnit(formatted: string): Array<{ text: string; unit: boolean }> {
  const out: Array<{ text: string; unit: boolean }> = [];
  let last = 0;
  for (const m of formatted.matchAll(NUMERIC)) {
    const at = m.index ?? 0;
    if (at > last) out.push({ text: formatted.slice(last, at), unit: true });
    out.push({ text: m[0], unit: false });
    last = at + m[0].length;
  }
  if (last < formatted.length) out.push({ text: formatted.slice(last), unit: true });
  return out;
}
