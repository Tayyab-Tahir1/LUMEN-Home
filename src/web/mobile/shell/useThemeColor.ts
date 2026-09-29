// Keeps <meta name="theme-color"> on the phone app's current top background (the ambient sky's top stop: light
// by day, navy at night and in island mode), so Safari's status-bar area and Android's toolbar match the screen
// and pick a legible text colour for it. The static index.html value comes back on unmount, leaving `/` and
// `/console` untouched.
//
// Status-bar style (index.html) stays "default": in a home-screen app iOS draws its own opaque bar with dark
// text, legible in every state. "black-translucent" would put white text over the light day sky.
import { useEffect } from 'react';

const SELECTOR = 'meta[name="theme-color"]';

export function useThemeColor(color: string | null): void {
  useEffect(() => {
    const meta = document.querySelector<HTMLMetaElement>(SELECTOR);
    if (!meta) return;
    const original = meta.content;
    return () => {
      meta.content = original;
    };
  }, []);

  useEffect(() => {
    const meta = document.querySelector<HTMLMetaElement>(SELECTOR);
    if (meta && color) meta.content = color;
  }, [color]);
}
