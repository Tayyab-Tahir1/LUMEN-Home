import { useCallback, useState, type UIEvent } from 'react';
import { headerCollapse } from './headerCollapse';

/** Tracks the page scroller: `compact` flips once the large title has scrolled under the bar. Re-renders only on
 *  the flip, never per scroll frame. `pageKey` names the current page: a new page starts at the top, expanded. */
export function useCollapsingHeader(pageKey: string): { compact: boolean; onScroll: (e: UIEvent<HTMLElement>) => void } {
  const [scrolled, setScrolled] = useState<{ page: string; compact: boolean }>({ page: pageKey, compact: false });
  const onScroll = useCallback(
    (e: UIEvent<HTMLElement>) => {
      const compact = headerCollapse(e.currentTarget.scrollTop).compact;
      setScrolled((prev) => (prev.page === pageKey && prev.compact === compact ? prev : { page: pageKey, compact }));
    },
    [pageKey],
  );
  return { compact: scrolled.page === pageKey && scrolled.compact, onScroll };
}
