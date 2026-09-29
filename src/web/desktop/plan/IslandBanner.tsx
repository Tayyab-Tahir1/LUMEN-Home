// Calm outage notice: while the grid is down the optimiser is bypassed and island rules take over.
import { UtilityPole } from 'lucide-react';

export function IslandBanner() {
  return (
    <div
      role="status"
      data-testid="plan-island-banner"
      className="flex items-center gap-3 rounded-2xl border border-line bg-surface px-5 py-3.5 text-body text-ink"
      style={{ boxShadow: 'inset 3px 0 0 var(--color-crit)' }}
    >
      <UtilityPole size={20} strokeWidth={1.75} aria-hidden className="shrink-0 text-crit" />
      <span>
        <span className="font-semibold">The grid is down</span> — Lumen is running the island plan: shedding and backup
        come first.
      </span>
    </div>
  );
}
