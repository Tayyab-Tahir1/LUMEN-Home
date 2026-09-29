// Connected screens: role, name, how long ago they joined.
import { useEffect, useState } from 'react';
import { formatDuration } from '../../shared/format';
import { useLive } from '../app/store';
import { Panel } from './consoleUi';

const REFRESH_MS = 30_000;

export function ClientsPanel() {
  const clients = useLive((s) => s.clients);
  const [now, setNow] = useState(0);
  useEffect(() => {
    const tick = (): void => setNow(Date.now());
    tick();
    const t = setInterval(tick, REFRESH_MS);
    return () => clearInterval(t);
  }, []);
  return (
    <Panel title={`Connected screens (${clients.length})`}>
      {clients.length === 0 && <span className="text-console-ink-3">None yet</span>}
      <ul className="flex w-full flex-col gap-1 font-mono text-console-ink-2">
        {clients.map((c) => (
          <li key={c.id} className="flex justify-between gap-2">
            <span>
              {c.role}
              {c.name ? ` · ${c.name}` : ''}
            </span>
            <span className="text-console-ink-3">
              {c.id} · {formatDuration((now - c.since_ms) / 3_600_000)}
            </span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
