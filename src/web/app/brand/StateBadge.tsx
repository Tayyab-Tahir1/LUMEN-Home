import { CloudLightning, PlugZap, ShieldCheck, Zap } from 'lucide-react';
import type { ComponentType } from 'react';
import { HOME_STATE_CORE, HOME_STATE_LABEL, type HomeState } from '../homeState';

const ICON: Record<HomeState, ComponentType<{ size?: number; strokeWidth?: number; 'aria-hidden'?: boolean }>> = {
  normal: PlugZap,
  watch: CloudLightning,
  island: Zap,
  restored: ShieldCheck,
};

export interface StateBadgeProps {
  state: HomeState;
  className?: string;
}

/** "Grid-connected" / "Storm watch" / "Island mode" / "Grid restored" — icon + label, never colour alone. */
export function StateBadge({ state, className }: StateBadgeProps) {
  const Icon = ICON[state];
  return (
    <span
      data-testid="grid-badge"
      data-state={state}
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-caption font-medium ${className ?? ''}`}
      style={{ borderColor: HOME_STATE_CORE[state], background: `color-mix(in srgb, ${HOME_STATE_CORE[state]} 18%, transparent)` }}
    >
      <Icon size={14} strokeWidth={1.75} aria-hidden />
      {HOME_STATE_LABEL[state]}
    </span>
  );
}
