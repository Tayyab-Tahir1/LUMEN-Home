// Strategy segmented control (Smart / Self-use / Backup first) and the plain-language line under the header.
import { Route } from 'lucide-react';
import { useState } from 'react';
import type { Strategy } from '../../../shared/contract';
import { Segmented } from '../../components/ui/controls';
import { useCommand } from '../../components/ui/useCommand';
import { STRATEGY_LABEL, STRATEGY_OPTIONS, STRATEGY_TEXT } from './planModes';

export function StrategyPicker({ strategy }: { strategy: Strategy }) {
  const { run, pending } = useCommand();
  const [want, setWant] = useState<Strategy | null>(null);
  if (want !== null && want === strategy && !pending) setWant(null);
  const shown = want ?? strategy;
  const choose = async (next: Strategy): Promise<void> => {
    if (next === shown) return;
    setWant(next);
    const ok = await run({ type: 'setStrategy', strategy: next }, `Strategy: ${STRATEGY_LABEL[next]}`);
    if (!ok) setWant(null);
  };
  return (
    <Segmented
      label="Strategy"
      value={shown}
      options={STRATEGY_OPTIONS}
      onChange={(v) => void choose(v)}
      pending={pending}
    />
  );
}

export function StrategyNote({ strategy }: { strategy: Strategy }) {
  return (
    <p className="flex items-center gap-2.5 text-small text-ink-2" data-testid="plan-strategy-note">
      <Route size={16} strokeWidth={1.75} aria-hidden className="shrink-0 text-ink-2" />
      <span>
        <span className="font-semibold text-ink">{STRATEGY_LABEL[strategy]}.</span> {STRATEGY_TEXT[strategy]}
      </span>
    </p>
  );
}
