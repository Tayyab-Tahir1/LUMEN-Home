// Reset panel: the one destructive action gets an in-page confirm, never `window.confirm`.
import { useState } from 'react';
import { BTN, CommandButton, Panel } from './consoleUi';

export function ResetPanel() {
  const [confirming, setConfirming] = useState(false);
  return (
    <Panel title="Reset">
      {!confirming ? (
        <button type="button" className={BTN} onClick={() => setConfirming(true)}>
          Reset scenario
        </button>
      ) : (
        <div className="flex flex-wrap items-center gap-2" role="alertdialog" aria-label="Confirm reset">
          <span className="text-warn">Reset the whole scenario? This clears the story and every override.</span>
          <CommandButton
            cmd={{ type: 'reset' }}
            label="Yes, reset"
            className="border-crit text-crit"
            onDone={() => setConfirming(false)}
          />
          <button type="button" className={BTN} onClick={() => setConfirming(false)}>
            Cancel
          </button>
        </div>
      )}
    </Panel>
  );
}
