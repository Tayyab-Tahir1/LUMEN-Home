// M3: a lazy chunk 404 after a rebuild, or any render error in a route subtree, used to blank the whole screen.
// No jest-dom in this repo — assert on plain DOM properties instead of custom matchers.
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ErrorBoundary, isChunkLoadError, reloadOnce } from '../../../src/web/app/ErrorBoundary';

function Boom({ message }: { message: string }): never {
  throw new Error(message);
}

// jsdom's window.location.reload is not configurable, so vi.spyOn can't touch it directly; replace the whole
// `location` object for the duration of each test instead.
const originalLocation = window.location;
let reload: ReturnType<typeof vi.fn>;

beforeEach(() => {
  sessionStorage.clear();
  reload = vi.fn();
  Object.defineProperty(window, 'location', {
    value: { ...originalLocation, reload },
    writable: true,
    configurable: true,
  });
  // React logs the caught error to console.error even though the boundary handles it; keep test output clean.
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  cleanup();
  Object.defineProperty(window, 'location', { value: originalLocation, writable: true, configurable: true });
  vi.restoreAllMocks();
});

describe('isChunkLoadError', () => {
  it('recognises the common stale-chunk error shapes', () => {
    expect(isChunkLoadError(new Error('ChunkLoadError: Loading chunk 3 failed'))).toBe(true);
    expect(isChunkLoadError(new Error('Failed to fetch dynamically imported module: /assets/console-abc.js'))).toBe(true);
    expect(isChunkLoadError(new Error('error loading dynamically imported module'))).toBe(true);
    expect(isChunkLoadError(new Error('TypeError: Cannot read properties of undefined'))).toBe(false);
    expect(isChunkLoadError('a plain string, not an Error')).toBe(false);
  });
});

describe('reloadOnce', () => {
  it('reloads the page exactly once per session, then refuses to loop', () => {
    expect(reloadOnce()).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(reloadOnce()).toBe(false); // already flagged this session - no infinite reload loop
    expect(reload).toHaveBeenCalledTimes(1);
  });
});

describe('ErrorBoundary', () => {
  it('renders the calm branded panel instead of a blank screen when a child throws', () => {
    render(
      <ErrorBoundary>
        <Boom message="render exploded" />
      </ErrorBoundary>,
    );
    const panel = screen.getByTestId('error-boundary');
    expect(panel).toBeTruthy();
    expect(panel.textContent).toContain('Something went wrong — reloading…');
    expect(screen.getByRole('img', { name: 'Lumen Home' })).toBeTruthy();
  });

  it('renders children normally when nothing throws', () => {
    render(
      <ErrorBoundary>
        <p>All good</p>
      </ErrorBoundary>,
    );
    expect(screen.getByText('All good')).toBeTruthy();
    expect(screen.queryByTestId('error-boundary')).toBeNull();
  });

  it('auto-reloads once for a stale-chunk error, guarding against a reload loop', () => {
    render(
      <ErrorBoundary>
        <Boom message="Failed to fetch dynamically imported module: /assets/console-abc.js" />
      </ErrorBoundary>,
    );
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('does not reload for an ordinary render error', () => {
    render(
      <ErrorBoundary>
        <Boom message="some unrelated bug" />
      </ErrorBoundary>,
    );
    expect(reload).not.toHaveBeenCalled();
    expect(screen.getByTestId('error-boundary')).toBeTruthy();
  });
});
