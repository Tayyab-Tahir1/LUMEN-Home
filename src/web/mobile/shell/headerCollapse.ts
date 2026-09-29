// Collapsing large-title header: how far the large title has scrolled away, and each tab's title.

/** Scroll distance (px) over which the large title slides under the compact bar. */
export const COLLAPSE_DISTANCE = 44;

export function headerCollapse(scrollTop: number, distance = COLLAPSE_DISTANCE): { compact: boolean; progress: number } {
  const progress = Math.max(0, Math.min(1, scrollTop / distance));
  return { compact: progress >= 1, progress };
}

const TITLES: ReadonlyArray<[prefix: string, title: string]> = [
  ['/energy', 'Energy'],
  ['/bill', 'Bill'],
  ['/backup', 'Backup'],
  ['/ask', 'Ask'],
];

export function titleForPath(path: string): string {
  return TITLES.find(([prefix]) => path.startsWith(prefix))?.[1] ?? 'Home';
}
