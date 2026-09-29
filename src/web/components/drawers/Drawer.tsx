// Right-side 400 px detail drawer: scrim, Esc to close, focus moves in on open and returns on close.
import { X } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';

export interface DrawerProps {
  title: ReactNode;
  eyebrow?: ReactNode;
  /** Source-coloured accent for the header rule (e.g. var(--color-battery)). */
  accent?: string;
  icon?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  testId?: string;
}

export function Drawer({ title, eyebrow, accent, icon, onClose, children, testId }: DrawerProps) {
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    panel.current?.focus();
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      previous?.focus?.();
    };
  }, [onClose]);

  return (
    <>
      <div className="lumen-scrim fixed inset-0 z-40 bg-[rgb(14_20_32/0.18)]" onClick={onClose} aria-hidden />
      <aside
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={typeof title === 'string' ? title : undefined}
        tabIndex={-1}
        data-testid={testId ?? 'detail-drawer'}
        className="lumen-drawer fixed inset-y-0 right-0 z-50 flex w-[400px] max-w-full flex-col border-l border-line bg-surface text-ink shadow-2xl outline-none"
      >
        <header className="relative flex items-start gap-3 border-b border-line px-5 pt-5 pb-4">
          {accent && <span className="absolute inset-x-0 top-0 h-[3px]" style={{ background: accent }} aria-hidden />}
          {icon && (
            <span
              className="mt-0.5 grid h-10 w-10 shrink-0 place-items-center rounded-xl"
              style={{ background: accent ? `color-mix(in srgb, ${accent} 14%, transparent)` : undefined, color: accent }}
            >
              {icon}
            </span>
          )}
          <div className="min-w-0 flex-1">
            {eyebrow && <div className="lumen-eyebrow">{eyebrow}</div>}
            <h2 className="text-h2 font-semibold tracking-[-0.01em]">{title}</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 text-ink-2 hover:bg-surface-sunk hover:text-ink">
            <X size={20} strokeWidth={1.75} />
          </button>
        </header>
        <div className="lumen-scroll flex-1 overflow-y-auto px-5 py-5">{children}</div>
      </aside>
    </>
  );
}
