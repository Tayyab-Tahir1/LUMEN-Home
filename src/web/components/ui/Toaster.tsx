import { CircleCheck, Info, TriangleAlert, X, Zap, type LucideIcon } from 'lucide-react';
import { useEffect } from 'react';
import { useToasts, type Toast, type ToastTone } from './toast';

const TONE: Record<ToastTone, { Icon: LucideIcon; color: string }> = {
  info: { Icon: Info, color: 'var(--color-info)' },
  good: { Icon: CircleCheck, color: 'var(--color-good)' },
  warn: { Icon: TriangleAlert, color: 'var(--color-warn)' },
  crit: { Icon: Zap, color: 'var(--color-crit)' },
};

function ToastItem({ toast }: { toast: Toast }) {
  const dismiss = useToasts((s) => s.dismiss);
  useEffect(() => {
    // Alerts (crit, ttl_ms Infinity) stay until the household dismisses them (M2).
    if (!Number.isFinite(toast.ttl_ms)) return;
    const t = setTimeout(() => dismiss(toast.id), toast.ttl_ms);
    return () => clearTimeout(t);
  }, [toast.id, toast.ttl_ms, dismiss]);
  const { Icon, color } = TONE[toast.tone];
  return (
    <li
      className="lumen-toast lumen-card pointer-events-auto flex w-[340px] items-start gap-3 !rounded-2xl px-4 py-3"
      role={toast.tone === 'crit' ? 'alert' : 'status'}
      data-testid="toast"
      data-tone={toast.tone}
    >
      <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full" style={{ background: `color-mix(in srgb, ${color} 18%, transparent)`, color }}>
        <Icon size={15} strokeWidth={2} aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <div className="text-small font-semibold">{toast.title}</div>
        {toast.text && <div className="mt-0.5 text-caption text-ink-2">{toast.text}</div>}
      </div>
      <button type="button" onClick={() => dismiss(toast.id)} aria-label="Dismiss" className="rounded p-0.5 text-ink-2 hover:text-ink">
        <X size={15} strokeWidth={1.75} />
      </button>
    </li>
  );
}

/** Top-centre under the header (desktop, h-16 = 64 px) — clear of the lower-right cards an outage toast used
 *  to sit over for up to 9 s (M2). At most 2 toasts show (toast.ts), stacked compactly. */
export function Toaster() {
  const toasts = useToasts((s) => s.toasts);
  return (
    <ol
      aria-live="polite"
      className="pointer-events-none fixed top-[76px] left-1/2 z-[60] flex -translate-x-1/2 flex-col items-center gap-1.5"
    >
      {toasts.map((t) => (
        <ToastItem key={t.id} toast={t} />
      ))}
    </ol>
  );
}
