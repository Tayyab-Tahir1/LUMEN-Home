// Home tab's autonomy card: one big number (how long the home keeps running on Lumen's plan) with a ring for the
// share of a day it covers, then the three levels as compact rows. The goal selector lives on the Backup tab.
import clsx from 'clsx';
import type { SimSnapshot } from '../../../shared/contract';
import { carBackupState } from '../../desktop/backup/car';
import { buildScenarios, pickedScenario } from '../../desktop/backup/scenarios';
import { autonomyText } from '../../desktop/lib/autonomyScale';
import { MCard } from '../cards/MCard';
import { IconShield, IconSparkle } from '../icons';

const RING_R = 30;
const RING_STROKE = 8;
const DAY_H = 24;

/** Share of a day the picked level covers, 0–1 (full once the goal is reached at the look-ahead). */
function ringFraction(hours: number, capped: boolean): number {
  return capped ? 1 : Math.max(0, Math.min(1, hours / DAY_H));
}

function Ring({ fraction, island }: { fraction: number; island: boolean }) {
  const c = 2 * Math.PI * RING_R;
  const size = (RING_R + RING_STROKE) * 2;
  const color = island ? 'var(--color-state-island)' : 'var(--color-battery)';
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true" className="shrink-0">
      <circle cx={size / 2} cy={size / 2} r={RING_R} fill="none" stroke="var(--color-surface-sunk)" strokeWidth={RING_STROKE} />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={RING_R}
        fill="none"
        stroke={color}
        strokeWidth={RING_STROKE}
        strokeLinecap="round"
        strokeDasharray={`${c * fraction} ${c}`}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
        style={{ transition: 'stroke-dasharray 600ms var(--ease-out-expo)' }}
        data-testid="autonomy-ring"
      />
      <g transform={`translate(${size / 2 - 13}, ${size / 2 - 13})`}>
        <IconShield size={26} color={color} />
      </g>
    </svg>
  );
}

export function AutonomyCard({ snap }: { snap: SimSnapshot }) {
  const car = carBackupState(snap.ev);
  const scenarios = buildScenarios(snap.autonomy, car, snap.ev.v2hFloor_pct);
  const pickedKey = pickedScenario(car);
  const picked = scenarios.find((s) => s.key === pickedKey) ?? scenarios[0];
  const island = !snap.grid.up;
  if (!picked) return null;
  return (
    <MCard
      eyebrow={island ? 'On backup now' : 'If the grid fails now'}
      title="How long your home keeps running"
      icon={<IconShield size={22} color="var(--color-battery)" />}
      accent="var(--color-battery)"
      data-testid="mobile-autonomy-card"
    >
      <div className="mt-3 flex items-center gap-4">
        <Ring fraction={ringFraction(picked.hours, picked.capped)} island={island} />
        <div className="min-w-0">
          <div className="num font-mono text-[34px] leading-none font-semibold tracking-[-0.03em]" data-testid="autonomy-big-number">
            {autonomyText(picked.hours, picked.reached)}
          </div>
          <div className="mt-1.5 text-[13px] leading-snug text-ink-2">{picked.label} · Lumen's plan</div>
        </div>
      </div>
      <ol className="mt-4 flex flex-col gap-1.5" aria-label="Autonomy levels">
        {scenarios.map((s) => (
          <li
            key={s.key}
            data-testid={`mobile-autonomy-${s.key}`}
            data-picked={s.key === pickedKey || undefined}
            className={clsx('m-row', s.key === pickedKey && 'is-picked')}
          >
            <span className="flex min-w-0 items-center gap-2 text-[14px]">
              {s.key === pickedKey ? <IconSparkle size={16} color="var(--color-copper)" /> : <span className="w-4" aria-hidden />}
              <span className="truncate">{s.label}</span>
            </span>
            <span className="num font-mono text-[15px] font-semibold">{autonomyText(s.hours, s.reached)}</span>
          </li>
        ))}
      </ol>
    </MCard>
  );
}
