import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useThemeColor } from '../../../src/web/mobile/shell/useThemeColor';

function Probe({ color }: { color: string | null }) {
  useThemeColor(color);
  return null;
}

const meta = (): HTMLMetaElement => document.querySelector('meta[name="theme-color"]') as HTMLMetaElement;

beforeEach(() => {
  const el = document.createElement('meta');
  el.name = 'theme-color';
  el.content = '#FAF7F2';
  document.head.appendChild(el);
});

afterEach(() => {
  cleanup();
  meta().remove();
});

describe('useThemeColor', () => {
  it('follows the top background and restores the page value on unmount', () => {
    const { rerender, unmount } = render(<Probe color="#DCEBF2" />);
    expect(meta().content).toBe('#DCEBF2');
    rerender(<Probe color="#0B1220" />);
    expect(meta().content).toBe('#0B1220');
    unmount();
    expect(meta().content).toBe('#FAF7F2');
  });

  it('leaves the page value alone until there is a colour', () => {
    render(<Probe color={null} />);
    expect(meta().content).toBe('#FAF7F2');
  });
});
