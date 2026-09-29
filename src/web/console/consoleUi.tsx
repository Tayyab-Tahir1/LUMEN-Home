// Shared building blocks for the operator console: buttons/toggles that send one command and show
// pending → ack/error inline, plus the dense panel shell every section uses.
import { AlertTriangle, Check, Loader2 } from 'lucide-react';
import { useEffect, type ReactNode } from 'react';
import type { Command } from '../../shared/contract';
import { useCommandRunner, type CmdState } from './useCommandRunner';

function StatusGlyph({ state }: { state: CmdState }) {
  if (state === 'pending') return <Loader2 size={12} strokeWidth={2} className="animate-spin text-console-ink-3" aria-hidden />;
  if (state === 'ack') return <Check size={12} strokeWidth={2.5} className="text-good" aria-hidden />;
  if (state === 'error') return <AlertTriangle size={12} strokeWidth={2} className="text-crit" aria-hidden />;
  return null;
}

export const BTN =
  'inline-flex items-center gap-1.5 whitespace-nowrap rounded border border-console-line-2 bg-console-panel-2 px-2.5 py-1.5 ' +
  'text-console-ink transition-colors duration-fast hover:border-console-ink-3 hover:bg-console-line ' +
  'disabled:cursor-wait disabled:opacity-60 aria-pressed:border-primary aria-pressed:bg-console-line-2';

export interface CommandButtonProps {
  cmd: Command;
  label: string;
  children?: ReactNode;
  active?: boolean;
  className?: string;
  onDone?: () => void;
}

/** A button that sends one console command and shows pending → ack/error inline (never `window.confirm`). */
export function CommandButton({ cmd, label, children, active, className, onDone }: CommandButtonProps) {
  const { state, message, run } = useCommandRunner();
  useEffect(() => {
    if (state === 'ack') onDone?.();
  }, [state, onDone]);
  return (
    <button
      type="button"
      className={`${BTN} ${className ?? ''}`}
      disabled={state === 'pending'}
      aria-pressed={active}
      aria-busy={state === 'pending'}
      title={state === 'error' ? message : undefined}
      onClick={() => run(cmd)}
    >
      {children ?? label}
      <StatusGlyph state={state} />
    </button>
  );
}

/** A local (non-command) toggle used to pick a variant before a CommandButton sends it — e.g. outage "at". */
export function ToggleButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className={BTN} aria-pressed={active} onClick={onClick}>
      {children}
    </button>
  );
}

export function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-lg border border-console-line bg-console-panel p-3" aria-label={title}>
      <h2 className="mb-2 text-[11px] font-medium uppercase tracking-wide text-console-ink-3">{title}</h2>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </section>
  );
}
