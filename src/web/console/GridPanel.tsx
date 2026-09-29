// Grid panel: outage / restore / storm warning / price spike.
import { useState } from 'react';
import { CommandButton, Panel, ToggleButton } from './consoleUi';

const DURATIONS: ReadonlyArray<{ value: 1 | 4 | 12 | 48 | 72 | null; label: string }> = [
  { value: 1, label: '1 h' },
  { value: 4, label: '4 h' },
  { value: 12, label: '12 h' },
  { value: 48, label: '2 d' },
  { value: 72, label: '3 d' },
  { value: null, label: 'Until restored' },
];
const AT_OPTIONS: ReadonlyArray<{ value: 'now' | 'day' | 'night'; label: string }> = [
  { value: 'now', label: 'now' },
  { value: 'day', label: 'at day' },
  { value: 'night', label: 'at night' },
];
const ETA_HOURS = [1, 3, 6] as const;
const STORM_OUTAGE: ReadonlyArray<{ value: 0 | 1 | 4 | 12; label: string }> = [
  { value: 0, label: 'no outage' },
  { value: 1, label: '1 h' },
  { value: 4, label: '4 h' },
  { value: 12, label: '12 h' },
];

export function GridPanel() {
  const [at, setAt] = useState<'now' | 'day' | 'night'>('now');
  const [eta, setEta] = useState<1 | 3 | 6>(1);
  const [stormOutage, setStormOutage] = useState<0 | 1 | 4 | 12>(0);

  return (
    <Panel title="Grid">
      <div className="flex w-full flex-wrap items-center gap-2">
        <span className="text-console-ink-2">Outage</span>
        {AT_OPTIONS.map((o) => (
          <ToggleButton key={o.value} active={at === o.value} onClick={() => setAt(o.value)}>
            {o.label}
          </ToggleButton>
        ))}
        {DURATIONS.map((d) => (
          // E1: the smoke test targets the outage row's "4 h" button specifically (the storm row below has its
          // own "4 h" duration) — CommandButton doesn't forward arbitrary props, so the id goes on a plain wrapper.
          <span key={d.label} data-testid={d.label === '4 h' ? 'outage-4h' : undefined}>
            <CommandButton cmd={{ type: 'startOutage', durationH: d.value, at, cause: 'manual' }} label={d.label} />
          </span>
        ))}
        <span data-testid="restore-grid">
          <CommandButton cmd={{ type: 'restoreGrid' }} label="Restore grid" />
        </span>
      </div>
      <div className="flex w-full flex-wrap items-center gap-2 border-t border-console-line pt-2">
        <span className="text-console-ink-2">Storm warning</span>
        <span className="text-console-ink-3">ETA</span>
        {ETA_HOURS.map((h) => (
          <ToggleButton key={h} active={eta === h} onClick={() => setEta(h)}>
            {h} h
          </ToggleButton>
        ))}
        <span className="text-console-ink-3">then outage</span>
        {STORM_OUTAGE.map((o) => (
          <ToggleButton key={o.value} active={stormOutage === o.value} onClick={() => setStormOutage(o.value)}>
            {o.label}
          </ToggleButton>
        ))}
        <CommandButton cmd={{ type: 'stormWarning', etaH: eta, outageH: stormOutage === 0 ? null : stormOutage }} label="Send storm warning" />
      </div>
      <div className="flex w-full flex-wrap items-center gap-2 border-t border-console-line pt-2">
        <CommandButton cmd={{ type: 'priceSpike', mult: 3, startsInH: 0, durationH: 2 }} label="Price spike ×3 for 2 h" />
      </div>
    </Panel>
  );
}
