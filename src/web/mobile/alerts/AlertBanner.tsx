// In-app banner for grid down, grid restored and storm watch — colour, icon and label per the brand's semantic
// set (never colour alone).
import { X } from 'lucide-react';
import type { ComponentType } from 'react';
import { IconBolt, IconShield, IconStorm, type DuoIconProps } from '../icons';
import type { OutageAlert } from './alertStore';

const TONE: Record<OutageAlert['tone'], { Icon: ComponentType<DuoIconProps>; color: string }> = {
  crit: { Icon: IconBolt, color: 'var(--color-crit)' },
  good: { Icon: IconShield, color: 'var(--color-good)' },
  warn: { Icon: IconStorm, color: 'var(--color-warn)' },
};

export function AlertBanner({ alert, onDismiss }: { alert: OutageAlert; onDismiss: () => void }) {
  const { Icon, color } = TONE[alert.tone];
  return (
    <div
      role={alert.tone === 'crit' ? 'alert' : 'status'}
      data-testid="mobile-alert"
      data-tone={alert.tone}
      className="mobile-alert mx-4 mt-1 mb-2 text-ink"
      style={{ border: `1px solid ${color}`, background: `color-mix(in srgb, ${color} 14%, var(--color-surface))` }}
    >
      <span className="m-icon-tile m-icon-tile-sm" style={{ background: `color-mix(in srgb, ${color} 18%, transparent)` }}>
        <Icon size={22} color={color} />
      </span>
      <div className="min-w-0 flex-1 pt-0.5">
        <div className="text-[15px] leading-snug font-semibold">{alert.title}</div>
        <div className="mt-0.5 text-[13px] leading-snug text-ink-2">{alert.text}</div>
      </div>
      <button type="button" onClick={onDismiss} aria-label="Dismiss" className="-mr-1 grid h-11 w-11 shrink-0 place-items-center rounded-full text-ink-2">
        <X size={18} strokeWidth={2} />
      </button>
    </div>
  );
}
