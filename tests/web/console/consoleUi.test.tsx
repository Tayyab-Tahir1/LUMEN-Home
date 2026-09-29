// No jest-dom in this repo — assert on plain DOM properties instead of custom matchers.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CommandButton } from '../../../src/web/console/consoleUi';

const sendCommand = vi.fn();
vi.mock('../../../src/web/app/ws', () => ({ sendCommand: (...args: unknown[]) => sendCommand(...args) }));

afterEach(() => {
  cleanup();
  sendCommand.mockReset();
});

describe('CommandButton', () => {
  it('disables itself while the command is in flight, then re-enables on ack', async () => {
    let resolveSend: () => void = () => {};
    sendCommand.mockReturnValue(new Promise<void>((resolve) => (resolveSend = resolve)));
    render(<CommandButton cmd={{ type: 'restoreGrid' }} label="Restore grid" />);
    const button = screen.getByRole('button', { name: /Restore grid/ }) as HTMLButtonElement;

    fireEvent.click(button);
    expect(button.disabled).toBe(true);
    expect(sendCommand).toHaveBeenCalledWith({ type: 'restoreGrid' });

    resolveSend();
    await waitFor(() => expect(button.disabled).toBe(false));
  });

  it('re-enables and surfaces the server message when the command is rejected', async () => {
    sendCommand.mockReturnValue(Promise.reject(new Error('Only the operator console can do that')));
    render(<CommandButton cmd={{ type: 'restoreGrid' }} label="Restore grid" />);
    const button = screen.getByRole('button', { name: /Restore grid/ }) as HTMLButtonElement;

    fireEvent.click(button);
    await waitFor(() => expect(button.disabled).toBe(false));
    expect(button.getAttribute('title')).toBe('Only the operator console can do that');
  });

  it('calls onDone once the command acks', async () => {
    sendCommand.mockReturnValue(Promise.resolve());
    const onDone = vi.fn();
    render(<CommandButton cmd={{ type: 'reset' }} label="Yes, reset" onDone={onDone} />);
    fireEvent.click(screen.getByRole('button', { name: /Yes, reset/ }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
  });

  it('marks the active variant with aria-pressed', () => {
    render(<CommandButton cmd={{ type: 'setSpeed', speed: 60 }} label="60×" active />);
    expect(screen.getByRole('button', { name: /60×/ }).getAttribute('aria-pressed')).toBe('true');
  });
});
