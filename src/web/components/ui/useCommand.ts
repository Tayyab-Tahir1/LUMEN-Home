// Sends a user command with pending state, success toast on ack and an error toast (with the server's words) on failure.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Command } from '../../../shared/contract';
import { LiveCommandError, sendCommand } from '../../app/ws';
import { pushToast } from './toast';

export interface CommandRunner {
  pending: boolean;
  /** Resolves true on ack, false on error (an error toast is shown). */
  run: (cmd: Command, success?: string) => Promise<boolean>;
}

const ERROR_TITLE: Record<string, string> = {
  forbidden: 'Not allowed from this screen',
  invalid: 'Lumen could not apply that',
  timeout: 'No answer from your home',
  disconnected: 'Not connected to your home',
};

export function describeCommandError(err: unknown): { title: string; text: string } {
  if (err instanceof LiveCommandError) return { title: ERROR_TITLE[err.code] ?? 'Something went wrong', text: err.message };
  return { title: 'Something went wrong', text: err instanceof Error ? err.message : 'Please try again.' };
}

export function useCommand(): CommandRunner {
  const [inFlight, setInFlight] = useState(0);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const run = useCallback(async (cmd: Command, success?: string): Promise<boolean> => {
    setInFlight((n) => n + 1);
    try {
      await sendCommand(cmd);
      if (success) pushToast({ tone: 'good', title: success });
      return true;
    } catch (err) {
      pushToast({ tone: 'crit', ...describeCommandError(err) });
      return false;
    } finally {
      if (mounted.current) setInFlight((n) => Math.max(0, n - 1));
    }
  }, []);

  return { pending: inFlight > 0, run };
}
