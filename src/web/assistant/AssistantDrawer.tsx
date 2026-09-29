// "Ask Lumen" assistant drawer: message thread, suggested questions, confirmed action proposals, typing
// indicator from `chatBusy`. Keep props `open`/`onClose` — S3 mounts this on desktop, S5 on mobile.
import { Send, Sparkles, X } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { ActionProposal, ChatMessage } from '../../shared/contract';
import { useLive } from '../app/store';
import { sendChat, sendCommand } from '../app/ws';

export interface AssistantDrawerProps {
  open: boolean;
  onClose: () => void;
}

const SUGGESTIONS = [
  'How long can we run on battery tonight?',
  'Why is the battery charging right now?',
  'What will this month cost?',
  'What happens if the power goes out?',
  'When should I charge the car?',
];

function ProposalCard({ proposal }: { proposal: ActionProposal }) {
  const [busy, setBusy] = useState<'accept' | 'reject' | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (proposal.status !== 'pending') {
    return (
      <p className={`mt-2 text-small ${proposal.status === 'accepted' ? 'text-good' : 'text-ink-2'}`}>
        {proposal.status === 'accepted' ? 'Done — ' : 'Not applied — '}
        {proposal.summary}
      </p>
    );
  }

  const resolve = (accept: boolean): void => {
    setBusy(accept ? 'accept' : 'reject');
    setError(null);
    sendCommand({ type: 'resolveProposal', id: proposal.id, accept })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not apply that'))
      .finally(() => setBusy(null));
  };

  return (
    <div className="mt-2 rounded-lg border border-line bg-bg p-3">
      <p className="text-small font-medium text-ink">{proposal.summary}</p>
      <div className="mt-2 flex gap-2">
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => resolve(true)}
          className="rounded-lg bg-primary px-3 py-1.5 text-small text-white transition-colors hover:bg-primary-dark disabled:opacity-60"
        >
          Confirm
        </button>
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => resolve(false)}
          className="rounded-lg border border-line px-3 py-1.5 text-small text-ink-2 transition-colors hover:bg-surface-sunk disabled:opacity-60"
        >
          Not now
        </button>
      </div>
      {error && <p className="mt-1 text-small text-crit">{error}</p>}
    </div>
  );
}

function Bubble({ msg }: { msg: ChatMessage }) {
  const isUser = msg.from === 'user';
  return (
    <li className={isUser ? 'ml-8' : 'mr-8'}>
      <div
        className={
          isUser
            ? 'rounded-2xl rounded-tr-sm bg-primary px-3 py-2 text-white'
            : 'rounded-2xl rounded-tl-sm bg-surface-sunk px-3 py-2 text-ink'
        }
      >
        <p className="text-small">{msg.text}</p>
      </div>
      {msg.proposal && <ProposalCard proposal={msg.proposal} />}
    </li>
  );
}

export function AssistantDrawer({ open, onClose }: AssistantDrawerProps) {
  const chat = useLive((s) => s.slow?.chat ?? []);
  const busy = useLive((s) => s.chatBusy);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<HTMLOListElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [chat.length, busy]);

  if (!open) return null;

  const ask = (q: string): void => {
    setError(null);
    sendChat(q).catch((err: unknown) => setError(err instanceof Error ? err.message : 'Lumen could not answer'));
  };

  const submit = (e: FormEvent): void => {
    e.preventDefault();
    const q = text.trim();
    if (!q) return;
    setText('');
    ask(q);
  };

  return (
    <aside
      role="dialog"
      aria-label="Ask Lumen"
      data-testid="assistant-drawer"
      className="fixed inset-y-0 right-0 z-50 flex w-full max-w-sm flex-col border-l border-line bg-surface text-ink shadow-xl"
    >
      <header className="flex items-center justify-between border-b border-line px-4 py-3">
        <h2 className="flex items-center gap-1.5 text-h3 font-semibold">
          <Sparkles size={16} strokeWidth={1.75} className="text-primary" aria-hidden />
          Ask Lumen
        </h2>
        <button type="button" onClick={onClose} aria-label="Close" className="rounded p-1 hover:bg-surface-sunk">
          <X size={20} strokeWidth={1.75} />
        </button>
      </header>
      <ol ref={listRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-3">
        {chat.length === 0 && !busy && (
          <li className="text-small text-ink-2">Ask about battery runtime, tonight's plan, the bill, or an outage.</li>
        )}
        {chat.map((m) => (
          <Bubble key={m.id} msg={m} />
        ))}
        {busy && (
          <li className="mr-8 flex w-fit items-center gap-1.5 rounded-2xl rounded-tl-sm bg-surface-sunk px-3 py-2 text-ink-2" aria-live="polite">
            <span className="text-small">Lumen is thinking</span>
            <span className="flex gap-0.5">
              <span className="h-1 w-1 animate-bounce rounded-full bg-ink-2 [animation-delay:-0.2s]" />
              <span className="h-1 w-1 animate-bounce rounded-full bg-ink-2 [animation-delay:-0.1s]" />
              <span className="h-1 w-1 animate-bounce rounded-full bg-ink-2" />
            </span>
          </li>
        )}
      </ol>
      {chat.length === 0 && (
        <div className="flex flex-wrap gap-1.5 border-t border-line px-4 py-2">
          {SUGGESTIONS.map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => ask(q)}
              className="rounded-full border border-line px-2.5 py-1 text-caption text-ink-2 transition-colors hover:border-primary hover:text-primary"
            >
              {q}
            </button>
          ))}
        </div>
      )}
      {error && <p className="px-4 text-small text-crit">{error}</p>}
      <form onSubmit={submit} className="flex gap-2 border-t border-line p-3">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="How long can we last without the grid?"
          aria-label="Your question"
          className="min-w-0 flex-1 rounded-lg border border-line px-3 py-2 text-body"
        />
        <button
          type="submit"
          aria-label="Send"
          disabled={text.trim() === ''}
          className="rounded-lg bg-primary px-3 text-white transition-colors hover:bg-primary-dark disabled:opacity-50"
        >
          <Send size={18} strokeWidth={1.75} />
        </button>
      </form>
    </aside>
  );
}
