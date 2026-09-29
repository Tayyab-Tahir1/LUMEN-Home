// Sends one command and tracks pending → ack/error, settling back to idle after a short beat.
// Kept out of consoleUi.tsx so that file only exports components (keeps Fast Refresh happy).
import { useCallback, useEffect, useState } from 'react';
import type { Command } from '../../shared/contract';
import { sendCommand } from '../app/ws';

export type CmdState = 'idle' | 'pending' | 'ack' | 'error';

export function useCommandRunner(): { state: CmdState; message: string; run: (cmd: Command) => void } {
  const [state, setState] = useState<CmdState>('idle');
  const [message, setMessage] = useState('');

  const run = useCallback((cmd: Command) => {
    setState('pending');
    setMessage('');
    sendCommand(cmd)
      .then(() => setState('ack'))
      .catch((err: unknown) => {
        setState('error');
        setMessage(err instanceof Error ? err.message : 'Command failed');
      });
  }, []);

  useEffect(() => {
    if (state !== 'ack' && state !== 'error') return;
    const t = setTimeout(() => setState('idle'), state === 'ack' ? 1100 : 3200);
    return () => clearTimeout(t);
  }, [state]);

  return { state, message, run };
}
