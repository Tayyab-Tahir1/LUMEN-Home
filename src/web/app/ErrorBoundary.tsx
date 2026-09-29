// Calm fallback for render errors and stale lazy chunks (a rebuild happened while a tab was still open, so the
// old chunk hash 404s). Wraps each Suspense boundary in the router so a crash in one route doesn't blank the
// whole app.
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { LumenMark } from './brand/LumenMark';

const RELOAD_FLAG = 'lumen:boundary-reload';
const CHUNK_ERROR_RE = /ChunkLoadError|Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed/i;

/** True for errors caused by a stale JS chunk after a rebuild (lazy import 404s, mismatched hashes). */
export function isChunkLoadError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return CHUNK_ERROR_RE.test(message);
}

/** Reloads the page once per session to recover from a stale chunk; never loops if the reload doesn't fix it. */
export function reloadOnce(): boolean {
  try {
    if (sessionStorage.getItem(RELOAD_FLAG)) return false;
    sessionStorage.setItem(RELOAD_FLAG, '1');
  } catch {
    return false; // sessionStorage unavailable (private browsing, etc.) - stay on the fallback panel instead
  }
  location.reload();
  return true;
}

interface ErrorBoundaryProps {
  children: ReactNode;
}
interface ErrorBoundaryState {
  error: Error | null;
}

/** Catches render/lazy-chunk errors in a route subtree and shows a calm branded panel instead of a blank screen. */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  override state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  override componentDidCatch(error: Error, _info: ErrorInfo): void {
    if (isChunkLoadError(error)) reloadOnce();
  }

  override componentDidMount(): void {
    window.addEventListener('vite:preloadError', this.handlePreloadError);
  }

  override componentWillUnmount(): void {
    window.removeEventListener('vite:preloadError', this.handlePreloadError);
  }

  private handlePreloadError = (event: Event): void => {
    event.preventDefault(); // stop Vite's own unhandled-rejection noise; we're already handling it
    this.setState({ error: new Error('vite:preloadError') });
    reloadOnce();
  };

  override render(): ReactNode {
    if (!this.state.error) return this.props.children;
    return (
      <div className="grid min-h-dvh place-items-center bg-bg px-6 text-center" role="alert" data-testid="error-boundary">
        <div className="flex flex-col items-center gap-4">
          <LumenMark size={40} ink="#1D1A17" title="Lumen Home" />
          <p className="text-base text-ink-2">Something went wrong — reloading…</p>
        </div>
      </div>
    );
  }
}
