import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AlertBanner } from '../../../src/web/mobile/alerts/AlertBanner';

afterEach(cleanup);

describe('Alert banner', () => {
  it('shows the tone, title and text, and dismisses on tap', () => {
    const onDismiss = vi.fn();
    render(
      <AlertBanner
        alert={{ tone: 'crit', title: 'Grid is down', text: 'Running on battery and solar.', sticky: true }}
        onDismiss={onDismiss}
      />,
    );
    const banner = screen.getByTestId('mobile-alert');
    expect(banner.getAttribute('data-tone')).toBe('crit');
    expect(banner.getAttribute('role')).toBe('alert');
    expect(banner.textContent).toContain('Grid is down');
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(onDismiss).toHaveBeenCalledOnce();
  });

  it('uses a status role for non-critical tones', () => {
    render(<AlertBanner alert={{ tone: 'good', title: 'Grid restored', text: 'Back on the grid.', sticky: false }} onDismiss={() => undefined} />);
    expect(screen.getByTestId('mobile-alert').getAttribute('role')).toBe('status');
  });
});
