// Focus that came from keyboard navigation (Tab / Shift+Tab) only. A mouse click also focuses a tabIndex=0 element,
// and a drawer restores focus when it closes — after an Escape keypress Chrome even marks that focus :focus-visible.
// None of those should pop a hover card.

/** How long after a Tab keypress the resulting focus still counts as navigation. */
const TAB_WINDOW_MS = 1_000;
let lastTab = Number.NEGATIVE_INFINITY;

if (typeof document !== 'undefined') {
  document.addEventListener(
    'keydown',
    (e) => {
      lastTab = e.key === 'Tab' ? performance.now() : Number.NEGATIVE_INFINITY;
    },
    true,
  );
  document.addEventListener('pointerdown', () => {
    lastTab = Number.NEGATIVE_INFINITY;
  }, true);
}

function focusVisible(el: Element): boolean {
  try {
    return el.matches(':focus-visible');
  } catch {
    return true;
  }
}

export function isFocusVisible(el: Element): boolean {
  return focusVisible(el) && performance.now() - lastTab <= TAB_WINDOW_MS;
}
