// Today card's money comparison. A calendar day is unfair once Lumen moves charging past midnight (H1): the
// household's ledger may hold Lumen's overnight charge but not the "without Lumen" baseline's evening one, or vice
// versa. `snap.last24` (optional until the engine seeds it) is the rolling last-24-hour comparison instead.
import type { Currency, SimSnapshot } from '../../../shared/contract';
import { formatKwh, formatMoney } from '../../../shared/format';

/** Below this the shortfall Lumen avoided rounds to nothing and is not worth a mention. */
const KEPT_ON_EPS_KWH = 0.1;

export interface MoneyCompare {
  label: string;
  value: string;
  note: string;
  /** True when Lumen came out ahead over the last 24 h (drives the accent colour). */
  saved: boolean;
  /** True when the last-24-h cost itself is negative — the house earned money. Always shown in a positive colour, never crit. */
  earned: boolean;
}

function compareNote(savings: number, kept_kWh: number, currency: Currency): string {
  const compare = savings >= 0
    ? `saved ${formatMoney(savings, currency)} vs without Lumen`
    : `${formatMoney(Math.abs(savings), currency)} more than without Lumen`;
  return kept_kWh > KEPT_ON_EPS_KWH ? `${compare} · kept ${formatKwh(kept_kWh)} on that would have gone dark` : compare;
}

/**
 * The rolling last-24-hour money comparison for the Today card, or `null` while the engine has not seeded
 * `last24` yet — the card then falls back to showing today's cost alone, with no vs-baseline claim.
 */
export function last24Compare(snap: Pick<SimSnapshot, 'last24' | 'currency'>): MoneyCompare | null {
  const l = snap.last24;
  if (!l) return null;
  const kept_kWh = l.baselineUnserved_kWh - l.unserved_kWh;
  const earned = l.cost < 0;
  return {
    label: 'Last 24 h',
    value: earned ? `earned ${formatMoney(Math.abs(l.cost), snap.currency)}` : formatMoney(l.cost, snap.currency),
    note: compareNote(l.savings, kept_kWh, snap.currency),
    saved: l.savings >= 0,
    earned,
  };
}
